// The workspace lives on the server. The browser keeps a copy so a reload is
// instant and so a dropped connection does not stop you working, but the
// server is the truth: clearing browser data loses nothing.

import { ask } from "./api.js";

const DB = "finestate-funnel";
const STORE = "modules";
const VERSION = 1;

let serverLive = null; // null until the first answer, then true or false

export function onServer() {
  return serverLive;
}

/* ---------------------------------------------------------------- browser */

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      // Anything saved under an older shape is dropped rather than migrated.
      if (db.objectStoreNames.contains(STORE)) db.deleteObjectStore(STORE);
      if (db.objectStoreNames.contains("docs")) db.deleteObjectStore("docs");
      db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run(mode, work) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = work(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request && "result" in request ? request.result : undefined);
        tx.onerror = () => reject(tx.error);
      })
  );
}

async function loadLocal(key) {
  try {
    return await run("readonly", (store) => store.get(key));
  } catch {
    return undefined;
  }
}

async function saveLocal(key, value) {
  try {
    await run("readwrite", (store) => store.put(value, key));
  } catch {
    // Storage blocked or full: the server copy still has it.
  }
}

/* ----------------------------------------------------------------- server */

async function loadServer() {
  return ask("workspace");
}

async function saveServer(space, options) {
  return ask("workspace", { workspace: space }, options);
}

/* ------------------------------------------------------------------ doors */

export async function loadModule(key) {
  // Back on the page before the last save has gone: what is in hand is the newest.
  if (pending && latest) return latest;
  try {
    const answer = await loadServer();
    serverLive = Boolean(answer.server);
    // Something landed while that was being fetched (a sweep finishing, say): it is newer.
    if (pending && latest) return latest;

    if (serverLive && answer.workspace) {
      saveLocal(key, answer.workspace);
      return answer.workspace;
    }

    if (serverLive) {
      // The store is live but empty. Anything already in this browser is the
      // only copy there is, so send it up before carrying on.
      const local = await loadLocal(key);
      if (local?.modules?.length) {
        saveServer(local).catch(() => {});
        return local;
      }
      return undefined;
    }
  } catch {
    serverLive = false;
  }

  return loadLocal(key);
}

// Typing into a block name fires this on every keystroke, so the server write
// waits for a pause. The browser copy is written straight away.
let pending = null;
let latest = null;

export async function saveModule(key, value) {
  saveLocal(key, value);
  if (serverLive === false) return;

  latest = value;
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => {
    pending = null;
    const sending = latest;
    // One more try on a dropped connection, unless something newer is already waiting.
    saveServer(sending).catch(() => setTimeout(() => { if (!pending && latest === sending) saveServer(sending).catch(() => {}); }, 4000));
  }, 1200);
}

// A tab being closed or put away should not lose the last second of work. A browser only
// carries 64 KB past the closing, so anything bigger goes as an ordinary save.
if (typeof window !== "undefined") {
  const flush = () => {
    if (!pending || !latest || serverLive === false) return;
    clearTimeout(pending);
    pending = null;
    const small = new Blob([JSON.stringify(latest)]).size < 60000;
    saveServer(latest, { keepalive: small }).catch(() => {});
  };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
}

/* ---------------------------------------------------------------- backups */

export async function listVersions() {
  try {
    return (await ask("history")).versions || [];
  } catch {
    return [];
  }
}

export async function loadVersion(at) {
  try {
    return (await ask("workspace", undefined, { params: { at } })).snapshot || null;
  } catch {
    return null;
  }
}
