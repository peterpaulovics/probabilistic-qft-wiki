import {readFileSync} from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {generateKeyPairSync,verify} from "node:crypto";
import worker,{WikiAccess} from "./index.mjs";

const origin="https://peterpaulovics.github.io";
const {privateKey, publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const version="a".repeat(40);
const env={
  GITHUB_APP_ID:"123",
  GITHUB_PRIVATE_KEY:privateKey.export({type:"pkcs1",format:"pem"})
};

async function setup() {
  const db=new DatabaseSync(":memory:");
  const storage={
    sql:{exec(sql,...params){const rows=db.prepare(sql).all(...params);return {toArray:()=>rows};}},
    getAlarm:async()=>null,setAlarm:async()=>{}
  };
  const gate=new WikiAccess({storage},env);
  env.ACCESS={get:()=>gate,idFromName:()=>"wiki"};
  const tab=browser();
  const editor=await tab.get();
  const calls={writes:[],db,editor,tab,allowed:[editor.id]};
  global.fetch=async (url,options)=>{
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
        if(path===base+"/contents/docs/editors.txt"){
          assert.equal(u.search,"?ref=main");
          assert.equal(options.method,"GET");
          if (calls.fail) return new Response("",{status:500});
          return json({type:"file",encoding:"base64",content:Buffer.from(calls.allowed.join("\n")).toString("base64")});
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
const edit={sha:version,text:"# Test π",summary:"Fix proof",id:9,path:"docs/editors.txt",branch:"elsewhere"};

test("approved key can open and publish repeatedly without Zulip calls",async()=>{
  const t=await setup();
  assert.deepEqual(await t.send("read"),{text:"Hi",sha:version});
  await t.send("save",edit);
  await t.send("save",{...edit,text:"Another change"});
  assert.equal(t.writes.length,2);
  assert.deepEqual(t.writes[0],{message:"QFT wiki · "+t.editor.id.slice(0,16)+" — Fix proof",branch:"main",sha:version,content:Buffer.from(edit.text).toString("base64")});
});
test("no secrets, unexpected origin and unsigned requests fail closed",async()=>{
  const t=await setup();
  await t.request("read",{},403);
  await t.request("save",edit,403);
  await t.request("save",await t.editor.sign("save",edit),403,{Origin:"https://bad.example"});
  const result=await worker.fetch(new Request(origin,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"}}),{});
  assert.equal(result.status,503);
  assert.equal(t.writes.length,0);
});
test("a copied fingerprint cannot grant another browser access",async()=>{
  const t=await setup();
  const other=await browser().get();
  const signed=await other.sign("save",edit);
  await t.request("save",{...signed,id:t.editor.id},403);
  await t.request("save",{...signed,key:(await t.editor.sign("read",{})).key},403);
  assert.equal(t.writes.length,0);
});
test("revocation takes effect between opening and publishing",async()=>{
  const t=await setup();
  await t.send("read");
  t.allowed=["# "+t.editor.id,t.editor.id+"extra"];
  await t.send("save",edit,403);
  await t.send("read",{},403);
  assert.equal(t.writes.length,0);
});
test("deleting the browser key requires new approval",async()=>{
  const t=await setup();
  await t.tab.forget();
  const next=await t.tab.get();
  assert.notEqual(next.id,t.editor.id);
  await t.request("save",await next.sign("save",edit),403);
});
test("changed or replayed signatures cannot publish",async()=>{
  const t=await setup();
  const signed=await t.editor.sign("save",edit);
  await t.request("save",{...signed,payload:signed.payload.replace("Test","Changed")},403);
  await t.request("save",signed);
  await t.request("save",signed,403);
  await t.request("save",await t.editor.sign("read",edit),400);
  assert.equal(t.writes.length,1);
});
test("rejected when the approvals file is unavailable",async()=>{
  const t=await setup();
  t.fail=true;
  await t.send("save",edit,503);
  assert.equal(t.writes.length,0);
});
test("stale, invalid and oversized changes cannot overwrite the wiki",async()=>{
  const t=await setup();
  await t.send("save",{...edit,sha:"c".repeat(40)},409);
  await t.send("save",{...edit,sha:"invalid"},400);
  await t.send("save",{...edit,text:""},400);
  await t.send("save",{...edit,text:"x".repeat(180001)},413);
  assert.equal(t.writes.length,0);
});
test("rate limits apply to approved editors",async()=>{
  const t=await setup();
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
    const {error}=await t.send("read",{},503);
    assert.match(error,expected);
    assert.doesNotMatch(error,/sensitive details|PRIVATE KEY/);
    assert.equal(t.writes.length,0);
  }
  const t=await setup();
  const pem=env.GITHUB_PRIVATE_KEY;
  try {
    env.GITHUB_PRIVATE_KEY="invalid-example";
    const {error}=await t.send("read",{},503);
    assert.match(error,/private key format/);
    assert.doesNotMatch(error,/invalid-example/);
    env.GITHUB_PRIVATE_KEY="";
    assert.match((await t.send("read",{},503)).error,/secrets/);
  } finally { env.GITHUB_PRIVATE_KEY=pem; }
});
