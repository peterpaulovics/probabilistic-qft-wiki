"use strict";

// Parse TeX before Markdown emphasis and escapes. Only pass trusted markup to the DOM.
function typeset(target, source) {
  const formulas = [];
  const escape = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const parser = new marked.Marked({
    gfm: true,
    renderer: {
      html: ({text}) => escape(text),
      image: ({text}) => escape(text)
    },
    extensions: [{
      name: "formula",
      level: "inline",
      start: text => text.indexOf("$"),
      tokenizer(text) {
        const match = /^\$\$([\s\S]+?)\$\$|^\$(?![\s$])((?:\\.|[^\n$\\])+?)\$(?!\d)/.exec(text);
        if (!match) return;
        return { type: "formula", raw: match[0], display: !!match[1], tex: match[1] || match[2] };
      },
      renderer(token) {
        return '<span class="formula">' + (formulas.push(token) - 1) + '</span>';
      }
    }]
  });
  const clean = DOMPurify.sanitize(parser.parse(source), {
    ALLOWED_TAGS: "h1 h2 h3 h4 h5 h6 p ul ol li em strong blockquote a code pre table thead tbody tr th td del hr br span".split(" "),
    ALLOWED_ATTR: ["href","class","start","align","title"],
    ALLOW_DATA_ATTR: false, RETURN_DOM_FRAGMENT: true
  });
  for (const a of clean.querySelectorAll("a")) {
    const href = a.getAttribute("href") || "";
    if (!/^(https?:\/\/[^./\s]|mailto:|#)/i.test(href)) {
      a.replaceWith(...a.childNodes); // Includes unfinished links from HackMD.
    } else if (!href.startsWith("#")) {
      a.rel = "noopener noreferrer";
      a.target = "_blank";
    }
  }
  for (const el of clean.querySelectorAll("span.formula")) {
    const part = formulas[Number(el.textContent)];
    if (!part) continue;
    try {
      if (part.tex.length > 4096) throw Error();
      const html = temml.renderToString(part.tex, {
        displayMode: part.display, trust: false, throwOnError: true, maxExpand: 500,
        maxSize: [20,100], strict: true
      });
      const math = DOMPurify.sanitize(html, {
        USE_PROFILES: {mathMl:true}, FORBID_ATTR:["id","name","href","style","xlink:href"],
        FORBID_TAGS:["annotation-xml","annotation","mglyph"],RETURN_DOM_FRAGMENT:true
      });
      if (!math.querySelector("math")) throw Error();
      el.replaceWith(math);
    } catch { el.textContent = part.raw; }
  }
  // [TOC] is rendered in the responsive outline, keeping the article uncluttered.
  for (const p of clean.querySelectorAll("p")) {
    if (p.textContent.trim() === "[TOC]") p.remove();
  }
  const ids = new Set();
  for (const h of clean.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
    let name = h.textContent.trim().replace(/[^\p{L}\p{N}\s-]/gu,"").replace(/\s+/g,"-") || "section";
    let key = name, n = 1;
    while (ids.has(key)) key = name + "-" + (++n);
    ids.add(key);
    h.id = (target.id === "preview" ? "draft-" : "topic-") + key;
  }
  for (const a of clean.querySelectorAll('a[href^="#"]')) {
    a.hash = (target.id === "preview" ? "draft-" : "topic-") + a.hash.slice(1).replace(/^topic-/,"");
  }
  target.replaceChildren(clean);
}
