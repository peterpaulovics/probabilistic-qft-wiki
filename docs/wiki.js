"use strict";
const $ = selector => document.querySelector(selector);
const paper = $("#paper"), source = $("#source"), preview = $("#preview"), nav = $("nav");
const outline = $("#outline"), query = $("#query"), dialog = $("dialog"), form = $("form");
const narrow = matchMedia("(max-width:820px)");
const draftKey = "probabilistic-qft-wiki:draft:v1";
let base = "", original = "", session = "", user, widget, active, headings = [];
let editing = false, busy = false, timer, sitekey = "", challengeScript;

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
  if (!EDIT_API) throw Error("Editing is not connected yet.");
  const r = await fetch(EDIT_API + "/" + route,{
    method:"POST", headers:{"Content-Type":"application/json",...(session ? {Authorization:"Bearer " + session} : {})},
    body:JSON.stringify(body),credentials:"omit",redirect:"error",signal:AbortSignal.timeout(25000)
  });
  if (r.status === 401) session = "";
  const result = await r.json();
  if (!r.ok) {
    const error = Error(result.error || "Please try again.");
    error.status = r.status;
    throw error;
  }
  return result;
}

function clearWidget() {
  if (widget != null) window.turnstile.remove(widget);
  widget = null;
  $("#challenge").replaceChildren();
}
function dismiss() {
  clearWidget();
  dialog.close();
}
dialog.oncancel = e => { e.preventDefault(); if (!busy) dismiss(); };
$("#dismiss").onclick = dismiss;
function lock(on) {
  busy = on;
  for (const b of dialog.querySelectorAll("button")) b.disabled = on;
}
function modal(title,html,label,action,alt,other) {
  clearWidget();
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
      if (widget != null) window.turnstile.reset(widget);
    } finally { lock(false); }
  };
  if (!dialog.open) dialog.showModal();
  dialog.querySelector("input")?.focus();
}

async function protect(action) {
  if (!challengeScript) challengeScript = new Promise((resolve,reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  try {
    await challengeScript;
    if (!dialog.open || !(action === "signin" ? $("#uid") : $("#summary"))) return;
    widget = window.turnstile.render("#challenge",{sitekey,action,size:"flexible",theme:"light"});
  } catch { $("#error").textContent = "Could not load the bot check. Please reload and try again."; }
}
function proof() {
  const token = widget != null && window.turnstile.getResponse(widget);
  if (!token) throw Error("Please complete the bot check first.");
  return token;
}

async function login() {
  if (!EDIT_API) {
    modal("Editing is not connected",'<p>This wiki is read-only until the Zulip verification service is configured. You can still search or download the <a href="wiki.md" download>Markdown file</a>.</p>',"Back to reading",dismiss);
    return;
  }
  if (session) return openDocument();
  modal("Edit with Zulip",'<p>Open your profile in <a target="_blank" rel="noopener" href="https://probabilistic-qft.zulipchat.com/">Probabilistic QFT Zulip ↗</a> and copy your numeric user ID. We’ll send you a private sign-in code.</p><label for="uid">Zulip user ID</label><input id="uid" inputmode="numeric" pattern="[0-9]{1,12}" required autocomplete="off">',"Send code",async () => {
    const id = Number($("#uid").value);
    if (editing && user !== id) throw Error("Sign in with the same account to publish this draft.");
    const {challenge} = await api("start",{id,proof:proof()});
    modal("Check your Zulip messages",'<p>Enter the eight-digit code sent to your account within five minutes. Only active human members can edit.</p><label for="code">Verification code</label><input id="code" inputmode="numeric" pattern="[0-9]{8}" required autocomplete="one-time-code">',"Verify",async () => {
      const data = await api("verify",{challenge,code:$("#code").value});
      user = id;
      session = data.session;
      dismiss();
      await openDocument();
    },"Start over",login);
  });
  try {
    const config = await api("config");
    if (!dialog.open || !$("#uid")) return;
    sitekey = config.sitekey;
    await protect("signin");
  } catch { $("#error").textContent = "Editing is temporarily unavailable. Please try again later."; }
}
$("#edit").onclick = login;
async function openDocument() {
  $("#edit").disabled = true;
  try {
    const latest = await api("read");
    if (editing) {
      if (latest.sha !== base) return conflict(latest);
      return save();
    }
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
    if (e.status === 401 && !editing) return login();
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
    $("#status").textContent = "Signed in · Zulip " + user;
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
  modal("Save to the wiki",'<p>Your changes, numeric Zulip user ID and edit summary will be public in GitHub history.</p><label for="summary">Edit summary (optional)</label><input id="summary" maxlength="100" placeholder="What changed?">',"Publish",async () => {
    let result;
    try {
      result = await api("save",{proof:proof(),text:source.value,sha:base,summary:$("#summary").value});
    } catch (e) {
      if (e.status === 409) return conflict(await api("read"));
      if (e.status === 401) { dismiss(); return login(); }
      throw e;
    }
    removeDraft();
    read(source.value); base = result.sha;
    dismiss(); setEditing(false);
    modal("Changes saved","<p>GitHub recorded the edit. The public page may take a few minutes to update.</p>","Done",dismiss);
  });
  protect("publish");
}
$("#publish").onclick = () => session ? save() : login();
function leave(signout) {
  const exit = async () => {
    if (signout) { api("logout").catch(()=>{}); session=""; }
    removeDraft(); setEditing(false); dismiss();
  };
  if (source.value !== original) modal("Discard unpublished changes?","<p>Download your draft first if you need to keep a copy.</p>","Discard and close",exit,"Keep editing",dismiss);
  else exit();
}
$("#closeEdit").onclick = () => leave(false);
$("#logout").onclick = () => leave(true);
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
