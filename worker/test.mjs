import {readFileSync} from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {generateKeyPairSync,verify,randomBytes} from "node:crypto";
import worker,{WikiAccess} from "./index.mjs";

const origin="https://peterpaulovics.github.io";
const {privateKey, publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const version="a".repeat(40);
const secret=()=>randomBytes(20).toString("hex");
const defaults={
  GITHUB_APP_ID:"123",
  GITHUB_PRIVATE_KEY:privateKey.export({type:"pkcs1",format:"pem"})
};

async function setup() {
  const db=new DatabaseSync(":memory:");
  const storage={
    sql:{exec(sql,...params){const rows=db.prepare(sql).all(...params);return {toArray:()=>rows};}},
    getAlarm:async()=>null,setAlarm:async()=>{}
  };
  const env={...defaults,WIKI_PASSCODE:secret()};
  const restart=()=>{
    const gate=new WikiAccess({storage},env);
    env.ACCESS={get:()=>gate,idFromName:()=>"wiki"};
  };
  restart();
  const tab=browser();
  const editor=await tab.get();
  const calls={writes:[],db,editor,tab,env,restart,remote:0};
  global.fetch=async (url,options)=>{
    calls.remote++;
    assert.equal(options.redirect,"manual");
    const u=new URL(url);
    const path=u.pathname;
    const json=data=>Response.json(data);
    switch (u.host) {
      case "api.github.com": {
        const base="/repos/peterpaulovics/probabilistic-qft-wiki";
        if(path===base+"/installation"){
          const [a,b,c]=options.headers.Authorization.slice(7).split(".");
          assert.ok(verify("sha256",Buffer.from(a+"."+b),publicKey,Buffer.from(c,"base64url")));
          if (calls.installStatus) return new Response("sensitive details",{status:calls.installStatus});
          return json({id:42});
        }
        if(path==="/app/installations/42/access_tokens"){
          assert.deepEqual(JSON.parse(options.body),{repository_ids:[1495289844],permissions:{contents:"write"}});
          if (calls.tokenStatus) return new Response("sensitive details",{status:calls.tokenStatus});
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
      headers:{Origin:origin,"Content-Type":"application/json",...headers},
      body:JSON.stringify(data)});
    const response=await worker.fetch(req,env);
    const payload=await response.json();
    assert.equal(response.status,status,JSON.stringify(payload));
    return payload;
  };
  calls.send=async(path,data={},status=200)=>calls.request(path,await editor.sign(path,data),status);
  calls.login=(name="Emmy",passcode=env.WIKI_PASSCODE,status=200)=>calls.send("unlock",{name,passcode},status);
  return calls;
}

// Use the actual browser signing code with a memory substitute for IndexedDB.
function browser() {
  const script=readFileSync(new URL("../docs/identity.js",import.meta.url),"utf8");
  const memory=new Map();
  const db={close(){},transaction(){
    const tx={objectStore:()=>({
      get(key){
        const req={result:memory.get(key)};
        queueMicrotask(()=>{req.onsuccess();tx.oncomplete();});
        return req;
      },
      add(value,key){memory.set(key,structuredClone(value));},
      delete(key){memory.delete(key);queueMicrotask(()=>tx.oncomplete());}
    })};
    return tx;
  }};
  const indexedDB={open(){
    const req={result:db};
    queueMicrotask(()=>req.onsuccess());
    return req;
  }};
  return vm.runInNewContext(script+"\nidentity",{crypto,TextEncoder,indexedDB});
}
const edit={sha:version,text:"# Test π",summary:"Fix proof",name:"Spoofed",id:9,path:"docs/config.js",branch:"elsewhere"};

test("one unlock permits repeated edits across restarts without sharing the code with GitHub",async()=>{
  const t=await setup();
  await t.send("read",{},401);
  await t.send("save",edit,401);
  assert.deepEqual(await t.login(),{name:"Emmy"});
  assert.equal(t.remote,0);
  assert.deepEqual(await t.send("read"),{text:"Hi",sha:version,name:"Emmy"});
  await t.send("save",edit);
  t.restart();
  await t.send("save",{...edit,text:"Another change"});
  assert.equal(t.writes.length,2);
  assert.deepEqual(t.writes[0],{message:"QFT wiki · Emmy ("+t.editor.id.slice(0,16)+") — Fix proof",branch:"main",sha:version,content:Buffer.from(edit.text).toString("base64")});
  for (const table of ["editors","auth"]) {
    assert.equal(JSON.stringify(t.db.prepare("SELECT * FROM "+table).all()).includes(t.env.WIKI_PASSCODE),false);
  }
});
test("missing or blank secret blocks enrollment and existing browsers",async()=>{
  const t=await setup();
  const old=t.env.WIKI_PASSCODE;
  await t.login();
  for(const unavailable of [undefined,"","  "]) {
    t.env.WIKI_PASSCODE=unavailable;
    assert.equal((await t.send("read",{},503)).code,"passcode_missing");
    await t.send("save",edit,503);
    await t.login("Emmy",old,503);
    await t.login("Emmy","",503);
  }
  assert.equal(t.remote,0);
});
test("failed attempts are limited per IP even when a new browser key is generated",async()=>{
  const t=await setup();
  for (let i=0;i<5;i++) await t.login("Emmy",secret(),401);
  await t.send("save",edit,401);
  t.restart();
  const other=await browser().get();
  const data={name:"Visitor",passcode:t.env.WIKI_PASSCODE};
  await t.request("unlock",await other.sign("unlock",data),429);
  await t.request("unlock",await other.sign("unlock",data),200,{"CF-Connecting-IP":"192.0.2.6"});
  t.db.exec("UPDATE auth SET expires = 0 WHERE key LIKE 'unlock:%'");
  await t.login();
  assert.equal(t.remote,0);
});
test("changing the code blocks a pending save and revokes remembered browsers",async()=>{
  const t=await setup();
  const old=t.env.WIKI_PASSCODE;
  const second=await browser().get();
  await t.login();
  await t.request("unlock",await second.sign("unlock",{name:"Ada",passcode:old}));
  await t.send("read");
  const pending=await t.editor.sign("save",edit);
  t.env.WIKI_PASSCODE=secret();
  t.restart();
  await t.request("save",pending,401);
  await t.request("read",await second.sign("read",{}),401);
  await t.login("Emmy",old,401);
  assert.equal(t.writes.length,0);
  await t.login();
  await t.send("save",edit);
  t.env.WIKI_PASSCODE=old;
  await t.request("read",await second.sign("read",{}),401);
});
test("names and summaries are public, single-line and cannot set commit trailers",async()=>{
  const t=await setup();
  for(const name of ["   ","@#","x".repeat(61),t.env.WIKI_PASSCODE])await t.login(name,t.env.WIKI_PASSCODE,400);
  const {name}=await t.login("  @Éva\n    Ω ");
  assert.equal(name,"Éva Ω");
  await t.send("save",{...edit,summary:"[skip ci]\n#42 @person"});
  const msg=t.writes[0].message;
  assert.ok(msg.includes("Éva Ω"));
  assert.doesNotMatch(msg,/[\n@#\[\]]/);
  await t.send("save",{...edit,summary:t.env.WIKI_PASSCODE},400);
  await t.send("save",{...edit,text:edit.text+t.env.WIKI_PASSCODE},400);
  assert.equal(t.writes.length,1);
});
test("a signed logout revokes the browser and reusing a signed unlock fails",async()=>{
  const t=await setup();
  const unlock=await t.editor.sign("unlock",{name:"李",passcode:t.env.WIKI_PASSCODE});
  await t.request("unlock",unlock);
  await t.send("read");
  await t.send("logout");
  await t.request("unlock",unlock,403);
  await t.send("save",edit,401);
  assert.equal(t.db.prepare("SELECT * FROM editors").all().length,0);
});
test("no secrets, unexpected origin and unsigned requests fail closed",async()=>{
  const t=await setup();
  await t.request("unlock",{passcode:t.env.WIKI_PASSCODE},403);
  await t.request("read",{},403);
  await t.request("save",edit,403);
  await t.request("save",await t.editor.sign("save",edit),403,{Origin:"https://bad.example"});
  const result=await worker.fetch(new Request(origin,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"}}),{});
  assert.equal(result.status,503);
  assert.equal(t.writes.length,0);
});
test("a copied fingerprint cannot grant another browser access",async()=>{
  const t=await setup();
  await t.login();
  const other=await browser().get();
  const signed=await other.sign("save",edit);
  await t.request("save",{...signed,id:t.editor.id},401);
  await t.request("save",{...signed,key:(await t.editor.sign("read",{})).key},403);
  assert.equal(t.writes.length,0);
});
test("clearing site data requires the code again",async()=>{
  const t=await setup();
  await t.login();
  await t.tab.forget();
  const next=await t.tab.get();
  assert.notEqual(next.id,t.editor.id);
  await t.request("save",await next.sign("save",edit),401);
});
test("changed or replayed signatures cannot publish",async()=>{
  const t=await setup();
  await t.login();
  const signed=await t.editor.sign("save",edit);
  await t.request("save",{...signed,payload:signed.payload.replace("Test","Changed")},403);
  await t.request("save",signed);
  await t.request("save",signed,403);
  await t.request("save",await t.editor.sign("read",edit),400);
  assert.equal(t.writes.length,1);
});
test("stale, invalid and oversized changes cannot overwrite the wiki",async()=>{
  const t=await setup();
  await t.login();
  await t.send("save",{...edit,sha:"c".repeat(40)},409);
  await t.send("save",{...edit,sha:"invalid"},400);
  await t.send("save",{...edit,text:""},400);
  await t.send("save",{...edit,text:"x".repeat(180001)},413);
  assert.equal(t.writes.length,0);
});
test("rate limits apply to approved editors",async()=>{
  const t=await setup();
  await t.login();
  for(let n=0;n<15;n++) await t.send("save",edit);
  await t.send("save",edit,429);
  assert.equal(t.writes.length,15);
});
test("setup failures are distinct without exposing credentials or upstream messages",async()=>{
  for (const [field,status,expected] of [
    ["installStatus",302,/GitHub API address/],
    ["installStatus",401,/App ID and key/],
    ["installStatus",404,/installation/],
    ["tokenStatus",422,/Contents write permission/]
  ]) {
    const t=await setup();
    t[field]=status;
    await t.login();
    const {error}=await t.send("read",{},503);
    assert.match(error,expected);
    assert.doesNotMatch(error,/sensitive details|PRIVATE KEY/);
    assert.equal(t.writes.length,0);
  }
  const t=await setup();
  t.env.GITHUB_PRIVATE_KEY="invalid-example";
  await t.login();
  const {error}=await t.send("read",{},503);
  assert.match(error,/private key format/);
  assert.doesNotMatch(error,/invalid-example/);
  t.env.GITHUB_PRIVATE_KEY="";
  assert.match((await t.send("read",{},503)).error,/secrets/);
});
