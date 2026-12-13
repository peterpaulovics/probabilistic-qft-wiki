"use strict";

// No account secrets in the client. A non-exportable signing key stays in this browser.
const identity = (() => {
  const scheme = {name:"ECDSA",namedCurve:"P-256"};
  const digest = new TextEncoder();
  const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,"0")).join("");
  let pending;

  function open() {
    return new Promise((resolve,reject) => {
      const req = indexedDB.open("probabilistic-qft-wiki-v1",1);
      req.onupgradeneeded = () => req.result.createObjectStore("keys");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
    });
  }

  // Serialise first use across tabs so two requests cannot replace one another's key.
  async function storedKeys(remove = false) {
    const candidate = remove ? null : await crypto.subtle.generateKey(scheme,false,["sign","verify"]);
    const db = await open();
    return new Promise((resolve,reject) => {
      const tx = db.transaction("keys","readwrite");
      const store = tx.objectStore("keys");
      let keys;
      if (remove) store.delete("editor");
      else {
        const req = store.get("editor");
        req.onsuccess = () => {
          keys = req.result || candidate;
          if (!req.result) store.add(keys,"editor");
        };
      }
      tx.oncomplete = () => { db.close(); resolve(keys); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    });
  }

  async function load() {
    const keys = await storedKeys();
    const raw = await crypto.subtle.exportKey("raw",keys.publicKey);
    const id = "qft-" + hex(await crypto.subtle.digest("SHA-256",raw));
    return {
      id,
      async sign(route,data) {
        const payload = JSON.stringify({site:"probabilistic-qft-wiki",route,time:Date.now(),
          nonce:hex(crypto.getRandomValues(new Uint8Array(24))),data});
        const sig = await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},keys.privateKey,digest.encode(payload));
        return {key:hex(raw),signature:hex(sig),payload};
      }
    };
  }
  return {
    get() { return pending ||= load().catch(e => { pending=null; throw e; }); },
    async forget() { await storedKeys(true); pending=null; }
  };
})();
