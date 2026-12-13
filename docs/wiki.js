"use strict";
const $ = selector => document.querySelector(selector);
const paper = $("#paper"), source = $("#source"), preview = $("#preview"), nav = $("nav");
const outline = $("#outline"), query = $("#query"), dialog = $("dialog"), form = $("form");
const narrow = matchMedia("(max-width:820px)");
const draftKey = "probabilistic-qft-wiki:draft:v1";
let base = "", original = "", user, active, headings = [];
let editing = false, busy = false, timer;

function read(text) {
  typeset(paper, text);
  headings = [...paper.querySelectorAll("h1")];
  if (!headings.length) headings = [...paper.querySelectorAll("h2,h3")];
  query.value = "";
  search();
  $("#edit").disabled = window.top !== window.self;
}

function track() {
  const section = headings.filter(h => h.getBoundingClientRect().top <= 130).at(-1) || headings[0];
  if (active === section) return;
  active = section;
  for (const a of nav.children) {
    if (a.hash === "#" + section?.id) a.setAttribute("aria-current","location");
    else a.removeAttribute("aria-current");
  }
}

function search() {
  const q = query.value.toLowerCase().trim();
  nav.replaceChildren();
  if (q) outline.open = true;
  const items = q ? [...paper.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,td,pre")] : headings;
  let section = "";
  items.forEach((item, i) => {
    const title = item.textContent.trim();
    const isHeading = /^H\d$/.test(item.tagName);
    if (isHeading) section = title;
    const pos = title.toLowerCase().indexOf(q);
    if (pos < 0 || nav.childElementCount >= 100) return;
    if (!item.id) item.id = "match-" + i;
    const a = document.createElement("a");
    a.href = "#" + item.id;
    a.textContent = isHeading ? title : section;
    if (!isHeading) {
      const excerpt = document.createElement("small");
      excerpt.textContent = (pos > 25 ? "…" : "") + title.slice(Math.max(0,pos-25),pos+60) + (title.length > pos+60 ? "…" : "");
      a.append(excerpt);
    }
    a.onclick = e => {
      e.preventDefault();
      if (narrow.matches) outline.open = false;
      history.replaceState(null,"",a.hash);
      item.scrollIntoView({block:"start"});
    };
    nav.append(a);
    if (!q && item.tagName === "H1") {
      const topics = document.createElement("div");
      topics.className = "topics";
      topics.hidden = true;
      for (let h=item.nextElementSibling; h && h.tagName !== "H1"; h=h.nextElementSibling) {
        if (!/^H[23]$/.test(h.tagName)) continue;
        const sub = document.createElement("a");
        sub.href = "#" + h.id;
        sub.textContent = h.textContent;
        sub.onclick = () => { if (narrow.matches) outline.open = false; };
        topics.append(sub);
      }
      if (topics.childElementCount) {
        const toggle = document.createElement("button");
        toggle.textContent = "›";
        toggle.setAttribute("aria-expanded","false");
        toggle.setAttribute("aria-label","Subsections of " + title);
        toggle.onclick = () => {
          topics.hidden = !topics.hidden;
          toggle.setAttribute("aria-expanded",String(!topics.hidden));
        };
        a.classList.add("with-topics");
        nav.append(toggle,topics);
      }
    }
  });
  if (!nav.children.length) nav.textContent = q ? "No matches" : "No headings";
  active = null;
  track();
}

query.oninput = search;
query.onkeydown = e => {
  if (e.key === "Escape") { query.value = ""; search(); query.blur(); }
  if (e.key === "Enter") nav.querySelector("a")?.click();
};
window.addEventListener("scroll",track,{passive:true});
narrow.onchange = () => { outline.open = !narrow.matches; };
narrow.onchange();
window.addEventListener("keydown", e => {
  if (dialog.open) return;
  if (!editing && e.key === "/" && e.target !== query) {
    e.preventDefault(); query.focus();
  }
  if (editing && (e.ctrlKey || e.metaKey)) {
    const tool = {b:"bold",i:"italic",k:"link",s:"save"}[e.key.toLowerCase()];
    if (tool) { e.preventDefault(); tool === "save" ? $("#publish").click() : format(tool); }
  }
});

async function api(route, body = {}) {
  if (!EDIT_API) throw Error("Publishing is not connected yet. Your draft is saved locally.");
  const signingKey = await identity.get();
  if (signingKey.id !== user) throw Error("Please reopen the editor in your approved browser.");
  const signed = await signingKey.sign(route,body);
  const r = await fetch(EDIT_API + "/" + route,{
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify(signed),credentials:"omit",redirect:"error",signal:AbortSignal.timeout(25000)
  });
  const result = await r.json();
  if (!r.ok) {
    const error = Error(result.error || "Please try again.");
    error.status = r.status;
    throw error;
  }
  return result;
}

function dismiss() {
  dialog.close();
}
dialog.oncancel = e => { e.preventDefault(); if (!busy) dismiss(); };
$("#dismiss").onclick = dismiss;
function lock(on) {
  busy = on;
  for (const b of dialog.querySelectorAll("button")) b.disabled = on;
}
function modal(title,html,label,action,alt,other) {
  lock(false);
  $("#modalTitle").textContent = title;
  $("#prompt").innerHTML = html; // constant interface text only
  $("#error").textContent = "";
  $("#submit").textContent = label;
  $("#alternative").hidden = !alt;
  $("#alternative").textContent = alt || "";
  $("#alternative").onclick = other || null;
  form.onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    lock(true);
    $("#error").textContent = "";
    try { await action(); }
    catch (err) {
      $("#error").textContent = err.message;
    } finally { lock(false); }
  };
  if (!dialog.open) dialog.showModal();
  dialog.querySelector("input")?.focus();
}

function requestAccess() {
  const message = "I’m requesting editor access to the Probabilistic QFT Wiki for my own browser. My verification code is:\n" + user;
  modal("Verify once with Zulip",
    '<p>Copy your request and send it directly to the wiki maintainer in <a href="https://probabilistic-qft.zulipchat.com/" rel="noopener" target="_blank">Probabilistic QFT Zulip</a> from your own account.</p>' +
    '<textarea id="verification" aria-label="Your request" rows="6" readonly></textarea>' +
    '<p>Only send the code shown here on your own device. After approval, use this browser to edit without signing in again.</p>' +
    (EDIT_API ? '' : '<p class="notice">You can request access now. Publishing is still being set up.</p>'),
    "Copy request",async () => {
      try {
        await navigator.clipboard.writeText(message);
        $("#submit").textContent = "Copied";
      } catch {
        $("#verification").select();
        $("#error").textContent = "Copy the selected request with Ctrl+C or ⌘C.";
      }
    },"Check approval",() => { dismiss(); openDocument(); });
  $("#verification").value = message;
}
async function documentForEditor() {
  if (EDIT_API) return api("read");
  // Allow approved browsers to draft while the independent publisher is offline.
  // This public list has no authority to write to GitHub.
  const list = await fetch("editors.txt",{cache:"no-store"});
  if (!list.ok) throw Error("Could not check the list of approved editors.");
  if (!(await list.text()).split(/\r?\n/).some(line=>line.trim()===user)) {
    const error = Error("Waiting for approval.");
    error.status = 403;
    throw error;
  }
  const r = await fetch("wiki.md",{cache:"no-store"});
  if (!r.ok) throw Error("Could not read the latest catalogue.");
  const text = await r.text();
  const bytes = new TextEncoder();
  const git = "blob " + bytes.encode(text).length + "\0" + text;
  const sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",bytes.encode(git))),
    i=>i.toString(16).padStart(2,"0")).join("");
  return {text,sha};
}
$("#edit").onclick = openDocument;
async function openDocument() {
  $("#edit").disabled = true;
  try {
    user = (await identity.get()).id;
    const latest = await documentForEditor();
    read(latest.text);
    original = latest.text;
    base = latest.sha;
    let draft;
    try { draft = JSON.parse(localStorage.getItem(draftKey + user)); } catch {}
    source.value = original;
    setEditing(true);
    if (draft && draft.text !== original) {
      if (draft.sha !== base) return conflict(latest,draft.text);
      modal("Resume your draft?","<p>This browser has unpublished changes to this revision.</p>","Resume draft",() => {
        source.value = draft.text; changed(); dismiss();
      },"Discard",() => { removeDraft(); dismiss(); });
    }
  } catch(e) {
    if (e.status === 403 && !editing) return requestAccess();
    modal("Couldn’t open the editor","", "Close",dismiss);
    $("#error").textContent = e.message;
  } finally { $("#edit").disabled = false; }
}

function setEditing(on) {
  editing = on;
  document.body.classList.toggle("editing",on);
  $("#edit").hidden = on;
  for (const el of [$("#editor"),$("#publish"),$("#closeEdit")]) el.hidden = !on;
  if (on) {
    view(narrow.matches ? "write" : "split");
    $("#status").textContent = EDIT_API ? "Verified browser" : "Verified · Local drafts only";
    $("#publish").disabled = source.value === original;
    updatePreview();
    source.scrollTop = preview.scrollTop = 0;
    source.focus();
  } else {
    clearTimeout(timer);
    preview.replaceChildren();
    source.value = "";
  }
}
function view(mode) {
  $("#panes").dataset.view = mode;
  for (const b of $("#views").children) b.setAttribute("aria-pressed",b.dataset.mode === mode);
  if (mode !== "preview") source.focus();
}
for (const b of $("#views").children) b.onclick = () => view(b.dataset.mode);
function format(tool) {
  if ($("#panes").dataset.view === "preview") view("write");
  source.focus();
  const i = source.selectionStart, j = source.selectionEnd;
  const [before,after,placeholder] = {
    heading:["## ","","Heading"],list:["- ","","Item"],bold:["**","**","bold text"],
    italic:["*","*","italic text"],link:["[","](https://)","link text"],
    math:["$","$","8\\pi"],code:["\x60","\x60","code"]
  }[tool];
  const content = source.value.slice(i,j) || placeholder;
  const block = tool === "heading" || tool === "list";
  const prefix = (block && i && source.value[i-1] !== "\n" ? "\n" : "") + before;
  const replacement = prefix + content + after;
  if (!document.execCommand("insertText",false,replacement)) source.setRangeText(replacement,i,j,"end");
  const start = i + prefix.length;
  source.setSelectionRange(start,start+content.length);
  changed();
}
for (const b of $("#formats").children) b.onclick = () => format(b.dataset.tool);
function updatePreview() {
  try { typeset(preview,source.value); }
  catch { preview.textContent = "Preview unavailable. Your Markdown is still in the editor."; }
}
function removeDraft() {
  try { localStorage.removeItem(draftKey + user); } catch {}
}
function changed() {
  clearTimeout(timer);
  timer = setTimeout(updatePreview,150);
  const same = source.value === original;
  $("#publish").disabled = same || !source.value.trim();
  try {
    if (!same) localStorage.setItem(draftKey + user,JSON.stringify({sha:base,text:source.value}));
    else removeDraft();
    $("#status").textContent = same ? "No changes" : "Draft saved in this browser";
  } catch { $("#status").textContent = "Local storage unavailable. Download your draft before leaving."; }
}
source.oninput = changed;
source.onscroll = () => {
  if ($("#panes").dataset.view === "split")
    preview.scrollTop = source.scrollTop / Math.max(1,source.scrollHeight-source.clientHeight) * (preview.scrollHeight-preview.clientHeight);
};
function download(text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text],{type:"text/markdown"}));
  a.download = "qft-draft.md"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
$("#download").onclick = () => download(source.value);
function conflict(latest,oldText = source.value) {
  modal("A newer revision exists","<p>Download your draft before opening the latest version. You can then copy your changes into it. No changes were published.</p>","Download draft",()=>download(oldText),"Open latest",() => {
    read(latest.text); base = latest.sha; original = source.value = latest.text;
    setEditing(true); dismiss();
  });
}

function save() {
  if (!EDIT_API) {
    modal("Publishing is not connected","<p>Keep this draft in your browser or download a copy. Once publishing is enabled, reopen the editor to resume.</p>","Keep editing",dismiss,"Download draft",()=>download(source.value));
    return;
  }
  modal("Save to the wiki",'<p>Your changes, editor fingerprint prefix and summary will be public in GitHub history.</p><label for="summary">Edit summary (optional)</label><input id="summary" maxlength="100" placeholder="What changed?">',"Publish",async () => {
    let result;
    try {
      result = await api("save",{text:source.value,sha:base,summary:$("#summary").value});
    } catch (e) {
      if (e.status === 409) return conflict(await api("read"));
      throw e;
    }
    removeDraft();
    read(source.value); base = result.sha;
    dismiss(); setEditing(false);
    modal("Changes saved","<p>GitHub recorded the edit. The public page may take a few minutes to update.</p>","Done",dismiss);
  });
}
$("#publish").onclick = save;
$("#closeEdit").onclick = () => {
  if (source.value === original) { setEditing(false); return; }
  modal("Close the editor?","<p>Keep your unpublished changes on this device to resume later, or discard them.</p>","Keep draft",() => {
    try {
      localStorage.setItem(draftKey+user,JSON.stringify({sha:base,text:source.value}));
    } catch { throw Error("Download the draft before closing. Storage is unavailable."); }
    setEditing(false); dismiss();
  },"Discard",() => { removeDraft(); setEditing(false); dismiss(); });
};
$("#logout").onclick = () => modal("Forget this browser?",
  "<p>This removes the signing key and any local draft. You will need approval again. Ask a maintainer to remove the old fingerprint from the list.</p>",
  "Forget browser",async () => {
    await identity.forget(); removeDraft(); user = null; setEditing(false); dismiss();
  },"Cancel",dismiss);
window.onbeforeunload = e => {
  if (editing && source.value !== original) { e.preventDefault(); e.returnValue = ""; }
};
fetch("wiki.md",{cache:"no-cache"}).then(r => {
  if (!r.ok) throw Error();
  return r.text();
}).then(text => {
  read(text);
  try { if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView(); } catch {}
}).catch(() => {paper.innerHTML = 'Could not load the wiki. <a href="wiki.md">Open the Markdown file</a>.';});
