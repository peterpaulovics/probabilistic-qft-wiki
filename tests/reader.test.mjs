import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const script = readFileSync(new URL("../docs/wiki.js",import.meta.url),"utf8");
const html = readFileSync(new URL("../docs/index.html",import.meta.url),"utf8");
const raw = "https://raw.githubusercontent.com/peterpaulovics/probabilistic-qft-wiki/main/docs/wiki.md";
const api = "https://api.github.com/repos/peterpaulovics/probabilistic-qft-wiki/contents/docs/wiki.md";

// Execute the real browser startup code with a small DOM and controlled responses.
async function reader(t, ...responses) {
  const elements = new Map(), requests = [], listeners = {};
  function element(selector) {
    if (!elements.has(selector)) elements.set(selector,{
      children:[], hidden:true, disabled:true, querySelectorAll:()=>[], replaceChildren(){}
    });
    return elements.get(selector);
  }
  const context = vm.createContext({
    Blob, URL, AbortSignal,
    window:{addEventListener(type,fn){ listeners[type]=fn; }}, location:{hash:""}, matchMedia:()=>({matches:false}),
    document:{querySelector:element}, typeset(target,content){ target.rendered=content; },
    async fetch(url,options) {
      requests.push({url,options});
      const response = responses.shift();
      if (response instanceof Error) throw response;
      return response;
    }
  });
  await vm.runInContext(script,context);
  const link = element("#markdown");
  t.after(()=>{ if (link.href) URL.revokeObjectURL(link.href); });
  const revisit = () => listeners.pageshow({persisted:true});
  return {requests,link,paper:element("#paper"),notice:element("#snapshot"),edit:element("#edit"),context,revisit};
}

test("the public page reads main from GitHub with no credentials and downloads the rendered revision",async t=>{
  const current = "# New article\n\nπ and β";
  const {requests,link,paper,notice,edit,context} = await reader(t,new Response(current));
  assert.equal(requests.length,1);
  const {url,options} = requests[0];
  assert.ok(url.startsWith(raw+"?v="));
  assert.equal(options.cache,"no-store");
  assert.equal(options.credentials,"omit");
  assert.equal(options.redirect,"error");
  assert.equal(options.headers,undefined);
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(paper.rendered,current);
  assert.equal(notice.hidden,true);
  assert.equal(edit.disabled,false);
  assert.equal(link.hidden,false);
  assert.equal(await (await fetch(link.href)).text(),current);
  const previous = link.href;
  vm.runInContext('read("# After publish")',context);
  assert.equal(await (await fetch(link.href)).text(),"# After publish");
  await assert.rejects(fetch(previous));
});

test("if raw GitHub fails, the Contents API still supplies Markdown",async t=>{
  const {requests,paper,notice} = await reader(t,new Response("Busy",{status:503}),
    new Response("# Fresh",{headers:{"Content-Type":"application/vnd.github.raw+json; charset=UTF-8"}}));
  assert.equal(requests.length,2);
  assert.equal(requests[1].url,api+"?ref=main");
  assert.equal(requests[1].options.headers.Accept,"application/vnd.github.raw+json");
  assert.equal(requests[1].options.credentials,"omit");
  assert.equal(paper.rendered,"# Fresh");
  assert.equal(notice.hidden,true);
});

test("the Pages copy is clearly labelled when GitHub is unreachable or rate limited",async t=>{
  const {requests,paper,notice,context} = await reader(t,new Error("timeout"),
    new Response("Rate limited",{status:403}),
    new Response("# Snapshot",{headers:{"Content-Type":"text/markdown"}}));
  assert.equal(requests[2].url,"wiki.md");
  assert.equal(paper.rendered,"# Snapshot");
  assert.equal(notice.hidden,false);
  vm.runInContext('read("# From the editor")',context);
  assert.equal(notice.hidden,true);
});

test("the reader rejects HTML errors, empty files, and missing snapshots",async t=>{
  const {paper,edit,link} = await reader(t,new Response("<html>error</html>",{headers:{"Content-Type":"text/html"}}),
    new Response("  "),new Response("Missing",{status:404}));
  assert.equal(paper.rendered,undefined);
  assert.match(paper.innerHTML,/github\.com\/peterpaulovics\/probabilistic-qft-wiki\/blob\/main\/docs\/wiki\.md/);
  assert.equal(link.hidden,true);
  assert.equal(edit.disabled,true);
});

test("the security policy allows only the intended GitHub file paths for reading",()=>{
  const sources = html.match(/connect-src ([^;]+)/)[1].split(" ");
  assert.deepEqual(sources.filter(s=>s.includes("github")), [raw,api]);
  assert.match(html,/script-src 'self';/);
});

test("returning to a cached tab refreshes the article and keeps it if both GitHub requests fail",async t=>{
  const view = await reader(t,new Response("# Old"),new Response("# New"),
    new Error("offline"),new Error("offline"),new Response("# Stale snapshot"));
  await view.revisit();
  assert.equal(view.paper.rendered,"# New");
  await view.revisit();
  assert.equal(view.paper.rendered,"# New");
  assert.equal(view.requests.length,4);
});

test("a restored reader never overwrites an open draft or a newer publication",async t=>{
  let release;
  const pending = new Promise(resolve=>{ release=resolve; });
  const view = await reader(t,new Response("# First"),pending);
  const refreshing = view.revisit();
  vm.runInContext('editing = true; source.value = "My draft"',view.context);
  await view.revisit();
  assert.equal(view.requests.length,2);
  assert.equal(vm.runInContext("source.value",view.context),"My draft");
  vm.runInContext('read("# Just saved"); editing = false',view.context);
  release(new Response("# Older"));
  await refreshing;
  assert.equal(view.paper.rendered,"# Just saved");
});
