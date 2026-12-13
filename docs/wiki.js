"use strict";
const $ = selector => document.querySelector(selector);
const paper = $("#paper"), source = $("#source"), preview = $("#preview"), nav = $("nav");
const outline = $("#outline"), query = $("#query"), dialog = $("dialog"), form = $("form");
const narrow = matchMedia("(max-width:820px)");
const draftKey = "probabilistic-qft-wiki:draft:v1";
let base = "", original = "", user, displayName, active, headings = [];
let editing = false, busy = false, timer, articleText;

function read(text, snapshot = false) {
  typeset(paper, text);
  articleText = text;
  $("#snapshot").hidden = !snapshot;
  // Keep the download in sync with the rendered article, even after a save.
  const markdown = $("#markdown");
  if (markdown.href) URL.revokeObjectURL(markdown.href);
  markdown.href = URL.createObjectURL(new Blob([text],{type:"text/markdown;charset=utf-8"}));
  markdown.hidden = false;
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
  if (signingKey.id !== user) throw Error("Your browser key changed. Reopen the editor to continue.");
  const signed = await signingKey.sign(route,body);
  const r = await fetch(EDIT_API + "/" + route,{
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify(signed),credentials:"omit",redirect:"error",signal:AbortSignal.timeout(25000)
  });
  const result = await r.json();
  if (!r.ok) {
    const error = Error(result.error || "Please try again.");
    error.status = r.status;
    error.code = result.code;
    throw error;
  }
  return result;
}

function dismiss() {
  $("#prompt").replaceChildren();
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

function requestAccess({setupError,summary} = {}) {
  const hint = editing ? "Your draft is still open. Enter the current passcode to continue." :
    'Use the shared wiki passcode from <a href="https://probabilistic-qft.zulipchat.com/" rel="noopener" target="_blank">Probabilistic QFT Zulip</a>.';
  modal("Edit the wiki",
    '<p>' + hint + '</p>' +
    '<label for="editorName">Display name</label>' +
    '<input id="editorName" autocomplete="nickname" required maxlength="60" placeholder="Name or pseudonym">' +
    '<label for="passcode">Wiki passcode</label>' +
    '<input id="passcode" type="password" autocomplete="off" required placeholder="Paste the code from Zulip">' +
    '<p class="notice">Your name will appear in public GitHub history. This browser stays signed in until you sign out or the code changes.</p>',
    setupError ? "Close" : (editing ? "Continue" : "Open editor"),async () => {
      if (setupError) return dismiss();
      const name = $("#editorName").value.trim();
      const passcode = $("#passcode").value.trim();
      $("#passcode").value = "";
      if (!name || !passcode) throw Error("Enter both a display name and the wiki passcode.");
      let result;
      try { result = await api("unlock",{name,passcode}); }
      catch (err) {
        $("#passcode").focus();
        throw err;
      }
      displayName = result.name;
      if (editing) return save(summary);
      dismiss();
      await openDocument();
    });
  $("#editorName").value = displayName || "";
  if (setupError) {
    $("#editorName").disabled = $("#passcode").disabled = true;
    $("#error").textContent = setupError;
    $("#submit").focus();
  } else if (displayName) $("#passcode").focus();
}
$("#edit").onclick = openDocument;
async function openDocument() {
  $("#edit").disabled = true;
  try {
    user = (await identity.get()).id;
    const latest = await api("read");
    displayName = latest.name;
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
    if (e.status === 401) return requestAccess();
    if (e.code === "passcode_missing") return requestAccess({setupError:e.message});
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
    $("#status").textContent = "Editing as " + displayName;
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

function save(previousSummary = "") {
  modal("Save to the wiki",'<p>Publish as <strong id="publicName"></strong>? Your name, changes, summary and a short browser identifier will appear in public GitHub history.</p><label for="summary">Edit summary (optional)</label><input id="summary" maxlength="100" placeholder="What changed?">',"Publish",async () => {
    const summary = $("#summary").value;
    let result;
    try {
      result = await api("save",{text:source.value,sha:base,summary});
    } catch (e) {
      if (e.status === 401) return requestAccess({summary});
      if (e.status === 409) return conflict(await api("read"));
      throw e;
    }
    removeDraft();
    read(source.value); base = result.sha;
    dismiss(); setEditing(false);
    modal("Changes saved","<p>GitHub recorded your edit. Readers can refresh the wiki to see the latest revision.</p>","Done",dismiss);
  });
  $("#publicName").textContent = displayName;
  $("#summary").value = previousSummary;
}
$("#publish").onclick = () => save();
$("#closeEdit").onclick = () => {
  if (source.value === original) { setEditing(false); return; }
  modal("Close the editor?","<p>Keep your unpublished changes on this device to resume later, or discard them.</p>","Keep draft",() => {
    try {
      localStorage.setItem(draftKey+user,JSON.stringify({sha:base,text:source.value}));
    } catch { throw Error("Download the draft before closing. Storage is unavailable."); }
    setEditing(false); dismiss();
  },"Discard",() => { removeDraft(); setEditing(false); dismiss(); });
};
$("#logout").onclick = () => modal("Sign out of this browser?",
  "<p>This removes the browser key and any local draft. Download unsaved changes first. You can sign in again with the wiki passcode.</p>",
  "Sign out",async () => {
    let offline = false;
    try { await api("logout"); } catch { offline = true; }
    await identity.forget();
    removeDraft();
    user = displayName = null;
    setEditing(false);
    dismiss();
    if (offline) modal("Signed out locally","<p>The server could not confirm sign-out. Close any other wiki tabs on this device.</p>","Close",dismiss);
  },"Cancel",dismiss);
window.onbeforeunload = e => {
  if (editing && source.value !== original) { e.preventDefault(); e.returnValue = ""; }
};
const markdownTypes = new Set([
  "text/plain", "text/markdown", "text/x-markdown", "application/octet-stream",
  "application/vnd.github.raw", "application/vnd.github.raw+json"
]);

function readerIdle() {
  return !editing && !busy && !dialog.open && !$("#edit").disabled && !query.value;
}

async function openReader(revisit = false) {
  if (revisit && !readerIdle()) return;
  const previous = $("#markdown").href;
  // Read main directly. A fresh query avoids reusing a cached branch URL after a save.
  // The editor still uses the signed Worker API for revision checks and writes.
  const repo = "peterpaulovics/probabilistic-qft-wiki";
  const sources = [
    {url:"https://raw.githubusercontent.com/" + repo + "/main/docs/wiki.md?v=" + Date.now()},
    {url:"https://api.github.com/repos/" + repo + "/contents/docs/wiki.md?ref=main",
      headers:{Accept:"application/vnd.github.raw+json"}},
    {url:"wiki.md",snapshot:true}
  ];
  for (const {url,headers,snapshot} of sources) {
    // On a return visit, keep the visible revision if GitHub is unavailable.
    if (revisit && snapshot) return;
    try {
      const response = await fetch(url,{
        headers, cache:"no-store", credentials:"omit", redirect:"error", signal:AbortSignal.timeout(4500)
      });
      const type = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
      if (response.status !== 200 || !markdownTypes.has(type)) continue;
      const text = await response.text();
      if (!text.trim() || text.includes("\0")) continue;
      if (revisit) {
        // Editing or publishing may have started while the request was in flight.
        if (!readerIdle() || $("#markdown").href !== previous) return;
        if (articleText === text) { $("#snapshot").hidden = true; return; }
      }
      read(text,snapshot);
    } catch { continue; }
    try { if (!revisit && location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView(); } catch {}
    return;
  }
  paper.innerHTML = 'Could not load the wiki. <a href="https://github.com/peterpaulovics/probabilistic-qft-wiki/blob/main/docs/wiki.md">Read the article on GitHub</a>.';
}
// Back/forward navigation can restore a whole tab without running startup again.
window.addEventListener("pageshow",event => { if (event.persisted) return openReader(true); });
openReader();
