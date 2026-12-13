import {createHash, randomBytes, randomInt, sign} from "node:crypto";
import {Buffer} from "node:buffer";

const origin = "https://peterpaulovics.github.io";
const site = origin + "/probabilistic-qft-wiki/";
const org = "https://probabilistic-qft.zulipchat.com";
const repo = "/repos/peterpaulovics/probabilistic-qft-wiki";
const file = repo + "/contents/docs/wiki.md";
const repoID = 1495289844;
const hash = input => createHash("sha256").update(input).digest("hex");
const random = () => randomBytes(32).toString("hex");
const minute = 60_000;
const maxBytes = 180_000;
const cors = {
  "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods":"POST, OPTIONS", "Cache-Control":"no-store", "Vary":"Origin",
  "X-Content-Type-Options":"nosniff"
};
const reply = (data,status=200) => Response.json(data,{headers:cors,status});
class Problem extends Error {
  constructor(status,message) { super(message); this.status = status; }
}
function check(condition, status=400, message="Invalid request.") {
  if (!condition) throw new Problem(status,message);
}
const expired = "Sign in with Zulip again.";
const unavailable = "Editing is unavailable. Please try again later.";
const denied = "Only active human members of Probabilistic QFT can edit.";
const conflict = "The page changed while you were editing.";

export default {
  async fetch(req,env) {
    if (req.headers.get("Origin") !== origin) return reply({error:"Forbidden."},403);
    if (req.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
    if (req.method !== "POST" || req.headers.get("Content-Type") !== "application/json")
      return reply({error:"Expected a JSON POST."},400);
    if (!["ZULIP_BOT_EMAIL","ZULIP_API_KEY","GITHUB_APP_ID","GITHUB_PRIVATE_KEY",
      "TURNSTILE_SITE_KEY","TURNSTILE_SECRET","ACCESS"].every(k => env[k]))
      return reply({error:unavailable},503);
    try {
      // One shared object for this small wiki. No user-controlled object IDs.
      return await env.ACCESS.get(env.ACCESS.idFromName("catalogue")).fetch(req);
    } catch { return reply({error:unavailable},503); }
  }
};

async function readBody(req) {
  check(req.body);
  let length = 0;
  const chunks = [];
  for await (const chunk of req.body) {
    length += chunk.byteLength;
    check(length < 6*maxBytes+8192,413,"Document too large.");
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch {}
  check(body && typeof body === "object" && !Array.isArray(body));
  return body;
}

async function remote(url,options) {
  return fetch(url,{...options,redirect:"error",signal:AbortSignal.timeout(8000)});
}

async function human(env,proof,action,ip) {
  check(typeof proof === "string" && proof.length > 0 && proof.length <= 2048);
  const r = await remote("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
    method:"POST",body:new URLSearchParams({response:proof,secret:env.TURNSTILE_SECRET,remoteip:ip})
  });
  check(r.ok,503,unavailable);
  const result = await r.json();
  check(result.success === true && result.action === action && result.hostname === new URL(origin).hostname,
    403,"The bot check failed. Please try again.");
}

async function zulip(env,path,body) {
  const auth = Buffer.from(env.ZULIP_BOT_EMAIL + ":" + env.ZULIP_API_KEY).toString("base64");
  const r = await remote(org + "/api/v1/" + path,{
    method:body ? "POST" : "GET", headers:{Authorization:"Basic " + auth}, body
  });
  if (!body && [400,404].includes(r.status)) return null;
  check(r.ok,503,unavailable);
  const result = await r.json();
  check(result.result === "success",503,unavailable);
  return result;
}

async function member(env,id) {
  const u = (await zulip(env,"users/" + id))?.user;
  return u?.user_id === id && u.is_active === true && u.is_bot === false &&
    u.is_guest === false && u.is_imported_stub === false && [100,200,300,400].includes(u.role);
}

async function github(path,token,method="GET",data) {
  const r = await remote("https://api.github.com" + path,{
    method,headers:{Authorization:"Bearer " + token,Accept:"application/vnd.github+json",
      "User-Agent":"Probabilistic-QFT-Wiki","Content-Type":"application/json"},
    body:data ? JSON.stringify(data) : undefined
  });
  if (method === "PUT" && [409,422].includes(r.status)) throw new Problem(409,conflict);
  check(r.ok,503,unavailable);
  return r.json();
}

function jwt(env) {
  const now = Math.floor(Date.now()/1000);
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const body = encode({alg:"RS256",typ:"JWT"}) + "." + encode({iat:now-60,exp:now+480,iss:env.GITHUB_APP_ID});
  return body + "." + sign("RSA-SHA256",Buffer.from(body),env.GITHUB_PRIVATE_KEY.replaceAll("\\n","\n")).toString("base64url");
}

export class WikiAccess {
  constructor(ctx, env) {
    this.env = env;
    this.storage = ctx.storage;
    this.db = ctx.storage.sql;
    this.db.exec("CREATE TABLE IF NOT EXISTS auth (key TEXT PRIMARY KEY, uid INTEGER, secret TEXT, count INTEGER, expires INTEGER)");
  }
  async alarm() { this.db.exec("DELETE FROM auth WHERE expires <= ?",Date.now()); }
  put(key,uid,secret,lifetime) {
    this.db.exec("INSERT OR REPLACE INTO auth VALUES (?,?,?,0,?)",key,uid,secret,Date.now()+lifetime);
  }
  row(key) { return this.db.exec("SELECT * FROM auth WHERE key = ? AND expires > ?",key,Date.now()).toArray()[0]; }
  drop(key) { this.db.exec("DELETE FROM auth WHERE key = ?",key); }
  limit(key,max,interval) {
    if (!this.row(key)) this.put(key,0,"",interval);
    const count = this.db.exec("UPDATE auth SET count=count+1 WHERE key=? RETURNING count",key).toArray()[0].count;
    check(count <= max,429,"Too many requests. Please wait a few minutes.");
  }
  async token() {
    if (!this.gh || this.gh.until < Date.now()) {
      const app = jwt(this.env);
      const installation = await github(repo + "/installation",app);
      check(Number.isSafeInteger(installation.id),503,unavailable);
      const data = await github("/app/installations/" + installation.id + "/access_tokens",app,"POST",
        {repository_ids:[repoID],permissions:{contents:"write"}});
      check(data.token,503,unavailable);
      this.gh = {value:data.token,until:Date.parse(data.expires_at)-minute};
    }
    return this.gh.value;
  }
  async fetch(req) {
    try {
      const env = this.env;
      const path = new URL(req.url).pathname;
      if (path === "/config") return reply({sitekey:env.TURNSTILE_SITE_KEY});
      const ip = req.headers.get("CF-Connecting-IP") || "unknown";
      const b = await readBody(req);
      const ipKey = hash(ip);
      const db = this.db;
      db.exec("DELETE FROM auth WHERE expires <= ?",Date.now());
      if (!await this.storage.getAlarm()) await this.storage.setAlarm(Date.now()+61*minute);
      this.limit("ip:"+ipKey,80,5*minute);

      if (path === "/start") {
        const id = b.id;
        check(Number.isSafeInteger(id) && id > 0);
        this.limit("start:"+ipKey,8,5*minute);
        await human(env,b.proof,"signin",ip);
        this.limit("dm:"+id,3,10*minute);
        this.limit("total",60,5*minute);
        const challenge = random();
        // Non-members receive the same response but no code or database entry.
        if (await member(env,id)) {
          const code = String(randomInt(100000000)).padStart(8,"0");
          const content = "Your sign-in code for " + site + " is **" + code +
            "**. It expires in five minutes. Never share it. Ignore this message if you did not request access.";
          await zulip(env,"messages",new URLSearchParams({type:"direct",to:JSON.stringify([id]),content}));
          this.put("otp:"+hash(challenge),id,hash(challenge+code),5*minute);
        }
        return reply({challenge});
      }

      if (path === "/verify") {
        check(typeof b.challenge === "string" && /^[a-f0-9]{64}$/.test(b.challenge) &&
          typeof b.code === "string" && /^\d{8}$/.test(b.code));
        const key = "otp:"+hash(b.challenge);
        const entry = this.row(key);
        const invalid = "Invalid or expired code. Check your user ID and Zulip membership.";
        check(entry,403,invalid);
        // Synchronous SQL consumes the challenge before any other request can use it.
        db.exec("UPDATE auth SET count=count+1 WHERE key=?",key);
        if (entry.count >= 4) this.drop(key);
        check(hash(b.challenge+b.code) === entry.secret,403,invalid);
        this.drop(key);
        check(await member(env,entry.uid),403,denied);
        const session = random();
        this.put("session:"+hash(session),entry.uid,"",60*minute);
        return reply({session});
      }

      const bearer = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("Authorization") || "");
      check(bearer,401,expired);
      const key = "session:"+hash(bearer[1]);
      const entry = this.row(key);
      check(entry,401,expired);
      if (path === "/logout") { this.drop(key); return reply({ok:true}); }
      check(["/read","/save"].includes(path),404,"Unknown endpoint.");
      if (path === "/save") {
        check(typeof b.text === "string" && b.text.trim() && !b.text.includes("\0"));
        check(Buffer.byteLength(b.text) <= maxBytes,413,"Please keep the wiki under 180 KB.");
        check(typeof b.sha === "string" && /^[a-f0-9]{40}$/.test(b.sha));
        this.limit("writes:"+entry.uid,15,5*minute);
        await human(env,b.proof,"publish",ip);
      }
      const token = await this.token();
      if (!await member(env,entry.uid)) {
        this.drop(key);
        throw new Problem(401,denied);
      }
      check(this.row(key),401,expired);
      if (path === "/read") {
        const current = await github(file + "?ref=main",token);
        check(current.encoding === "base64" && current.type === "file",503,unavailable);
        return reply({text:Buffer.from(current.content,"base64").toString("utf8"),sha:current.sha});
      }

      // Never accept a repository, path, branch or editor identity from the client.
      const summary = typeof b.summary === "string" ?
        b.summary.replace(/[\p{C}@#]/gu," ").replace(/\s+/g," ").trim().slice(0,100) : "";
      const result = await github(file,token,"PUT",{
        message:"QFT wiki · Zulip " + entry.uid + (summary ? " — " + summary : ""),
        branch:"main",sha:b.sha,content:Buffer.from(b.text,"utf8").toString("base64")
      });
      return reply({sha:result.content.sha});
    } catch (e) {
      return e instanceof Problem ? reply({error:e.message},e.status) : reply({error:unavailable},503);
    }
  }
}
