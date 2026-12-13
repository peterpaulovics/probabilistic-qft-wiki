import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {generateKeyPairSync,verify} from "node:crypto";
import worker,{WikiAccess} from "./index.mjs";

const origin="https://peterpaulovics.github.io";
const {privateKey, publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const version="a".repeat(40);
const env={
  ZULIP_BOT_EMAIL:"test",ZULIP_API_KEY:"secret",TURNSTILE_SITE_KEY:"key",
  TURNSTILE_SECRET:"secret",GITHUB_APP_ID:"123",
  GITHUB_PRIVATE_KEY:privateKey.export({type:"pkcs1",format:"pem"})
};

function setup() {
  const db=new DatabaseSync(":memory:");
  const storage={
    sql:{exec(sql,...params){const rows=db.prepare(sql).all(...params);return {toArray:()=>rows};}},
    getAlarm:async()=>null,setAlarm:async()=>{}
  };
  const gate=new WikiAccess({storage},env);
  env.ACCESS={get:()=>gate,idFromName:()=>"wiki"};
  const user={user_id:42,is_bot:false,is_guest:false,is_active:true,is_imported_stub:false,role:400};
  const calls={writes:[],messages:[],user,db,badStatus:false};
  global.fetch=async (url,options)=>{
    const u=new URL(url);
    const path=u.pathname;
    const json=data=>Response.json(data);
    switch (u.host) {
      case "probabilistic-qft.zulipchat.com":
        if(path==="/api/v1/users/42") return calls.badStatus ? new Response("",{status:500}) : json({result:"success",user});
        assert.equal(path,"/api/v1/messages");
        assert.equal(options.body.get("to"),"[42]");
        assert.equal(options.body.get("type"),"direct");
        calls.messages.push(options.body.get("content").match(/\*\*(\d{8})\*\*/)[1]);
        return json({result:"success"});
      case "challenges.cloudflare.com":
        return json({success:!calls.failChallenge,hostname:calls.host||"peterpaulovics.github.io",action:options.body.get("response")});
      case "api.github.com": {
        const base="/repos/peterpaulovics/probabilistic-qft-wiki";
        if(path===base+"/installation"){
          const [a,b,c]=options.headers.Authorization.slice(7).split(".");
          assert.ok(verify("sha256",Buffer.from(a+"."+b),publicKey,Buffer.from(c,"base64url")));
          return json({id:42});
        }
        if(path==="/app/installations/42/access_tokens"){
          assert.deepEqual(JSON.parse(options.body),{repository_ids:[1495289844],permissions:{contents:"write"}});
          return json({token:"installed",expires_at:new Date(Date.now()+3600000).toISOString()});
        }
        assert.equal(path,base+"/contents/docs/wiki.md");
        assert.equal(options.headers.Authorization,"Bearer installed");
        if(options.method==="GET")return json({sha:version,encoding:"base64",type:"file",content:"SGk="});
        assert.equal(options.method,"PUT");
        const edit=JSON.parse(options.body);
        if(edit.sha!==version)return new Response("",{status:409});
        calls.writes.push(edit);
        return json({content:{sha:"b".repeat(40)}});
      }
      default: throw Error("Unexpected destination");
    }
  };
  calls.request=async(path,data={},status=200,headers={})=>{
    const req=new Request("https://wiki.example/"+path,{method:"POST",
      headers:{Origin:origin,"Content-Type":"application/json",Authorization:"Bearer "+calls.session,...headers},
      body:JSON.stringify(data)});
    const response=await worker.fetch(req,env);
    const payload=await response.json();
    assert.equal(response.status,status,JSON.stringify(payload));
    return payload;
  };
  calls.start=()=>calls.request("start",{id:42,proof:"signin"});
  calls.login=async()=>{
    const {challenge}=await calls.start();
    const code=calls.messages.at(-1);
    const {session}=await calls.request("verify",{challenge,code});
    calls.session=session;
    return {challenge,code};
  };
  return calls;
}
const edit={sha:version,text:"# Test π",proof:"publish",summary:"Fix proof",id:9,path:"README.md",branch:"elsewhere"};

test("one-use login, read, write only the catalogue, reject stale revisions, revoke on logout",async()=>{
  const t=setup();
  const proof=await t.login();
  await t.request("verify",proof,403);
  assert.deepEqual(await t.request("read"),{text:"Hi",sha:version});
  await t.request("save",edit);
  await t.request("save",{...edit,sha:"c".repeat(40)},409);
  assert.deepEqual(t.writes,[{message:"QFT wiki · Zulip 42 — Fix proof",branch:"main",sha:version,content:Buffer.from(edit.text).toString("base64")}]);
  await t.request("logout");
  await t.request("save",edit,401);
});
test("no service configuration, unknown origin and anonymous requests fail closed",async()=>{
  const t=setup();
  await t.request("read",{},401);
  await t.request("save",edit,401);
  await t.request("start",{},403,{Origin:"https://bad.example"});
  const result=await worker.fetch(new Request(origin,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"}}),{});
  assert.equal(result.status,503);
  assert.equal(t.writes.length,0);
});
for (const state of [{is_bot:true},{is_active:false},{is_guest:true},{role:600},{is_imported_stub:true},{user_id:99},{is_bot:undefined}]) {
  test("denied on sign-in and on subsequent saves with "+Object.keys(state)[0]+"="+Object.values(state)[0],async()=>{
    const t=setup();
    await t.login();
    Object.assign(t.user,state);
    await t.start();
    assert.equal(t.messages.length,1);
    await t.request("save",edit,401);
    assert.equal(t.writes.length,0);
  });
}
test("wrong, expired and exhausted codes",async()=>{
  const t=setup();
  const {challenge}=await t.start();
  const code=t.messages[0];
  const wrong=code==="12345678"?"87654321":"12345678";
  for(let i=0;i<5;i++)await t.request("verify",{challenge,code:wrong},403);
  await t.request("verify",{challenge,code},403);
  const next=await t.start();
  t.db.exec("UPDATE auth SET expires=0");
  await t.request("verify",{...next,code:t.messages[1]},403);
});
test("bot check is mandatory on sign-in and save, and tied to action and site",async()=>{
  const t=setup();
  t.host="other.example";
  await t.request("start",{proof:"signin",id:42},403);
  t.host="";
  await t.login();
  await t.request("save",{...edit,proof:"signin"},403);
  t.failChallenge=true;
  await t.request("save",edit,403);
  assert.equal(t.writes.length,0);
});
test("failed upstream, expired session and rate limiting",async()=>{
  const t=setup();
  await t.login();
  await t.start();await t.start();
  await t.request("start",{id:42,proof:"signin"},429);
  t.badStatus=true;
  await t.request("save",edit,503);
  t.db.exec("UPDATE auth SET expires=0");
  await t.request("save",edit,401);
  assert.equal(t.writes.length,0);
});
