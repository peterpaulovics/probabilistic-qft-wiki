import {createHash, sign} from "node:crypto";
import {Buffer} from "node:buffer";

const origin = "https://peterpaulovics.github.io";

const repo = "/repos/peterpaulovics/probabilistic-qft-wiki";
const file = repo + "/contents/docs/wiki.md";
const repoID = 1495289844;
const hash = input => createHash("sha256").update(input).digest("hex");
const approvals = repo + "/contents/docs/editors.txt?ref=main";
const minute = 60_000;
const maxBytes = 180_000;
const cors = {
  "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Content-Type",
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

const unavailable = "Editing is unavailable. Please try again later.";
// Only disclose fixed setup stages. Never echo headers, credentials, or upstream bodies.
const issue = stage => "Publishing unavailable. Ask the maintainer to check " + stage + ".";
const denied = "This browser has no current editor approval.";
const conflict = "The page changed while you were editing.";

export default {
  async fetch(req,env) {
    if (req.headers.get("Origin") !== origin) return reply({error:"Forbidden."},403);
    if (req.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
    if (req.method !== "POST" || req.headers.get("Content-Type") !== "application/json")
      return reply({error:"Expected a JSON POST."},400);
    if (!env.ACCESS) return reply({error:issue("the storage binding")},503);
    if (!env.GITHUB_APP_ID || !env.GITHUB_PRIVATE_KEY)
      return reply({error:issue("the Worker's GitHub App secrets")},503);
    try {
      // One shared object for this small wiki. No user-controlled object IDs.
      return await env.ACCESS.get(env.ACCESS.idFromName("catalogue")).fetch(req);
    } catch { return reply({error:issue("the publisher storage connection")},503); }
  }
};

async function readBody(req) {
  check(req.body);
  let length = 0;
  const chunks = [];
  for await (const chunk of req.body) {
    length += chunk.byteLength;
    check(length < 8*maxBytes+8192,413,"Document too large.");
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch {}
  check(body && typeof body === "object" && !Array.isArray(body));
  return body;
}

async function remote(url,options) {
  // This project's compatibility date predates fetch_redirect_error.
  // Never send GitHub credentials on a second hop. Reject redirects here.
  const response = await fetch(url,{...options,redirect:"manual",signal:AbortSignal.timeout(8000)});
  check(response.status < 300 || response.status >= 400,503,issue("the GitHub API address"));
  return response;
}

async function authenticate(envelope,route) {
  const {key,signature,payload} = envelope;
  check(typeof key === "string" && /^04[a-f0-9]{128}$/.test(key) &&
    typeof signature === "string" && /^[a-f0-9]{128}$/.test(signature) &&
    typeof payload === "string",403,denied);
  const bytes = Buffer.from(key,"hex");
  let valid = false;
  try {
    const pub = await crypto.subtle.importKey("raw",bytes,{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
    valid = await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pub,
      Buffer.from(signature,"hex"),Buffer.from(payload,"utf8"));
  } catch {}
  check(valid,403,denied);
  let request;
  try { request = JSON.parse(payload); } catch {}
  check(request && request.site === "probabilistic-qft-wiki" && request.route === route &&
    typeof request.nonce === "string" && /^[a-f0-9]{48}$/.test(request.nonce) &&
    request.data && typeof request.data === "object" && !Array.isArray(request.data));
  check(Number.isSafeInteger(request.time) && Math.abs(request.time - Date.now()) <= 3*minute,
    403,"Request expired. Check your device clock.");
  return {id:"qft-"+hash(bytes),nonce:request.nonce,data:request.data};
}

async function github(path,token,method="GET",data) {
  const r = await remote("https://api.github.com" + path,{
    method,headers:{"Cache-Control":"no-cache",Authorization:"Bearer " + token,Accept:"application/vnd.github+json",
      "User-Agent":"Probabilistic-QFT-Wiki","Content-Type":"application/json"},
    body:data ? JSON.stringify(data) : undefined
  });
  if (method === "PUT" && [409,422].includes(r.status)) throw new Problem(409,conflict);
  if (!r.ok) {
    if (r.status === 401) throw new Problem(503,issue("the GitHub App ID and key"));
    if (path === repo + "/installation" && r.status === 404)
      throw new Problem(503,issue("the GitHub App installation on this repository"));
    if (path.endsWith("/access_tokens") && [403,422].includes(r.status))
      throw new Problem(503,issue("the GitHub App's Contents write permission"));
    if (method === "PUT" && r.status === 403)
      throw new Problem(503,issue("the repository's write permissions and branch rules"));
    throw new Problem(503,issue("the GitHub connection (HTTP " + r.status + ")"));
  }
  return r.json();
}

function jwt(env) {
  const now = Math.floor(Date.now()/1000);
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const body = encode({alg:"RS256",typ:"JWT"}) + "." + encode({iat:now-60,exp:now+480,iss:String(env.GITHUB_APP_ID).trim()});
  return body + "." + sign("RSA-SHA256",Buffer.from(body),env.GITHUB_PRIVATE_KEY.trim().replaceAll("\\n","\n") + "\n").toString("base64url");
}

export class WikiAccess {
  constructor(ctx, env) {
    this.env = env;
    this.storage = ctx.storage;
    this.db = ctx.storage.sql;
    this.db.exec("CREATE TABLE IF NOT EXISTS auth (key TEXT PRIMARY KEY, count INTEGER, expires INTEGER)");
  }
  async alarm() { this.db.exec("DELETE FROM auth WHERE expires <= ?",Date.now()); }
  put(key,lifetime) {
    this.db.exec("INSERT OR REPLACE INTO auth VALUES (?,0,?)",key,Date.now()+lifetime);
  }
  row(key) { return this.db.exec("SELECT * FROM auth WHERE key = ? AND expires > ?",key,Date.now()).toArray()[0]; }
  limit(key,max,interval) {
    if (!this.row(key)) this.put(key,interval);
    const count = this.db.exec("UPDATE auth SET count=count+1 WHERE key=? RETURNING count",key).toArray()[0].count;
    check(count <= max,429,"Too many requests. Please wait a few minutes.");
  }
  async token() {
    if (!this.gh || this.gh.until < Date.now()) {
      let app;
      try { app = jwt(this.env); }
      catch { throw new Problem(503,issue("the GitHub App private key format")); }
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
    let stage = "the publisher storage";
    try {
      const path = new URL(req.url).pathname;
      check(["/read","/save"].includes(path),404,"Unknown endpoint.");
      const ip = req.headers.get("CF-Connecting-IP") || "unknown";
      this.db.exec("DELETE FROM auth WHERE expires <= ?",Date.now());
      if (!await this.storage.getAlarm()) await this.storage.setAlarm(Date.now()+10*minute);
      this.limit("ip:"+hash(ip),80,5*minute);
      stage = "request verification";
      const {id,nonce,data:b} = await authenticate(await readBody(req),path.slice(1));
      const once = id + ":" + nonce;
      check(!this.row(once),403,"Request already used.");
      this.put(once,7*minute);
      if (path === "/save") {
        check(typeof b.text === "string" && b.text.trim() && !b.text.includes("\0"));
        check(Buffer.byteLength(b.text) <= maxBytes,413,"Please keep the wiki under 180 KB.");
        check(typeof b.sha === "string" && /^[a-f0-9]{40}$/.test(b.sha));
        this.limit("writes:"+id,15,5*minute);
      }
      stage = "the GitHub App connection";
      const token = await this.token();
      // Require an explicit, current approval in the maintainer-controlled file.
      // Never use a list from the browser, Pages cache, or a previous session.
      stage = "the editor approval list";
      const list = await github(approvals,token);
      check(list.encoding === "base64" && list.type === "file" && typeof list.content === "string",503,unavailable);
      check(Buffer.from(list.content,"base64").toString("utf8").split(/\r?\n/).some(line=>line.trim()===id),403,denied);
      stage = "the wiki file on GitHub";
      if (path === "/read") {
        const current = await github(file + "?ref=main",token);
        check(current.encoding === "base64" && current.type === "file",503,unavailable);
        return reply({text:Buffer.from(current.content,"base64").toString("utf8"),sha:current.sha});
      }

      // Never accept a repository, path, branch or editor identity from the client.
      const summary = typeof b.summary === "string" ?
        b.summary.replace(/[\p{C}@#]/gu," ").replace(/\s+/g," ").trim().slice(0,100) : "";
      const result = await github(file,token,"PUT",{
        message:"QFT wiki · " + id.slice(0,16) + (summary ? " — " + summary : ""),
        branch:"main",sha:b.sha,content:Buffer.from(b.text,"utf8").toString("base64")
      });
      return reply({sha:result.content.sha});
    } catch (e) {
      return e instanceof Problem ? reply({error:e.message},e.status) : reply({error:issue(stage)},503);
    }
  }
}
