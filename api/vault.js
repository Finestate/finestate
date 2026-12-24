import crypto from "node:crypto";
import { requireAdmin, readBody } from "./_bank.js";
import { ready as kvReady, get as kvGet, set as kvSet } from "./_kv.js";

// Admin > Logins: the password vault. Passwords and PINs are locked here with AES-256-GCM
// before they are saved; the key lives only in the VAULT_KEY env var on Vercel, never in
// Supabase or the code. Supabase (admin_docs "vault") holds only the locked text.
// Showing a password needs a separate vault code, wrong tries lock the vault for a while,
// and every reveal is written to the log.
export const config = { maxDuration: 20 };

const SB_URL = process.env.VITE_SUPABASE_URL || "https://ngmjqamqrvqyopqecgcj.supabase.co";
const SB_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_0FR9a0JsHRqQvOpEN1FCUA_5kqHI1Gf";
const DOC = "vault";
const MAX_TRIES = 5;
const LOCK_SECONDS = 15 * 60;
const TRIES_KEY = "fs:vault:tries";

const keyBytes = () => {
  const raw = String(process.env.VAULT_KEY || "");
  const k = Buffer.from(raw, "base64");
  return k.length === 32 ? k : null;
};
const lock = (key, text) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), body.toString("base64")].join(".");
};
const unlock = (key, packed) => {
  const [v, iv, tag, body] = String(packed || "").split(".");
  if (v !== "v1") throw new Error("Unknown format");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(body, "base64")), d.final()]).toString("utf8");
};
// The vault code is kept only as a keyed fingerprint, so it cannot be guessed offline without the key.
const codePrint = (key, code) => crypto.createHmac("sha256", key).update("vault-code:" + String(code)).digest("hex");
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const sb = (token) => ({ apikey: SB_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
async function readDoc(token) {
  const r = await fetch(`${SB_URL}/rest/v1/admin_docs?id=eq.${DOC}&select=data`, { headers: sb(token) });
  if (!r.ok) throw new Error("Could not read the vault");
  const rows = await r.json();
  const d = rows?.[0]?.data || {};
  return { items: Array.isArray(d.items) ? d.items : [], code: d.code || "", log: Array.isArray(d.log) ? d.log : [], tries: d.tries || null };
}
async function writeDoc(token, data) {
  const r = await fetch(`${SB_URL}/rest/v1/admin_docs`, {
    method: "POST",
    headers: { ...sb(token), Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: DOC, data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error("Could not save the vault");
}

// Wrong tries: kept in the server store when there is one, else beside the vault.
async function readTries(doc) {
  if (kvReady) { try { const v = await kvGet(TRIES_KEY); return v ? JSON.parse(v) : { n: 0, until: 0 }; } catch {} }
  return doc.tries || { n: 0, until: 0 };
}
async function saveTries(doc, t) {
  if (kvReady) { try { await kvSet(TRIES_KEY, JSON.stringify(t), LOCK_SECONDS * 2); return; } catch {} }
  doc.tries = t;
}

// What the page may see: everything except the locked text itself.
const plain = (it) => ({ id: it.id, service: it.service || "", url: it.url || "", username: it.username || "", site: it.site || "", note: it.note || "", hasSecret: !!it.enc, updated: it.updated || null });
const clip = (v, n = 500) => String(v ?? "").slice(0, n);
const newId = () => "v" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex");

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (!(await requireAdmin(req, res))) return;
    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const key = keyBytes();
    if (!key) return res.status(503).json({ error: "The vault key is not set up yet", setup: true });
    const job = String(req.query.do || "");
    const body = req.method === "POST" ? readBody(req) : {};
    const doc = await readDoc(token);

    if (job === "list") {
      const t = await readTries(doc);
      return res.status(200).json({ items: doc.items.map(plain), hasCode: !!doc.code, lockedUntil: t.until > Date.now() ? t.until : 0, log: doc.log.slice(0, 50) });
    }

    // The vault code: set once, or changed with the old one.
    if (job === "setcode") {
      const code = String(body.code || "");
      if (code.length < 6) return res.status(400).json({ error: "The vault code needs at least 6 characters" });
      if (doc.code && !same(codePrint(key, body.old || ""), doc.code)) return res.status(403).json({ error: "The old vault code is not right" });
      doc.code = codePrint(key, code);
      await writeDoc(token, doc);
      return res.status(200).json({ ok: true });
    }

    // Adds or changes one login. A new password is locked before it is saved; leaving it out keeps the old one.
    if (job === "save") {
      const f = body.item || {};
      const id = f.id || newId();
      const old = doc.items.find((x) => x.id === id) || {};
      const next = { ...old, id, service: clip(f.service, 200), url: clip(f.url), username: clip(f.username, 300), site: clip(f.site, 60), note: clip(f.note, 2000), updated: new Date().toISOString() };
      if (typeof f.secret === "string" && f.secret !== "") next.enc = lock(key, clip(f.secret, 2000));
      doc.items = old.id ? doc.items.map((x) => (x.id === id ? next : x)) : [...doc.items, next];
      await writeDoc(token, doc);
      return res.status(200).json({ item: plain(next) });
    }

    // Many at once, from the spreadsheet: each row's password is locked here, then all saved together.
    if (job === "import") {
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 2000) : [];
      const now = new Date().toISOString();
      const added = rows
        .filter((r) => String(r.service || r.username || r.secret || "").trim())
        .map((r) => {
          const it = { id: newId(), service: clip(r.service, 200), url: clip(r.url), username: clip(r.username, 300), site: clip(r.site, 60), note: clip(r.note, 2000), updated: now };
          if (String(r.secret || "") !== "") it.enc = lock(key, clip(r.secret, 2000));
          return it;
        });
      doc.items = [...doc.items, ...added];
      await writeDoc(token, doc);
      return res.status(200).json({ added: added.length, items: doc.items.map(plain) });
    }

    // Shows one password: needs the vault code, counts wrong tries, and logs every reveal.
    if (job === "reveal") {
      if (!doc.code) return res.status(400).json({ error: "Set a vault code first" });
      const t = await readTries(doc);
      if (t.until > Date.now()) return res.status(423).json({ error: "Locked after too many wrong tries", lockedUntil: t.until });
      if (!same(codePrint(key, body.code || ""), doc.code)) {
        const n = (t.n || 0) + 1;
        const nt = n >= MAX_TRIES ? { n: 0, until: Date.now() + LOCK_SECONDS * 1000 } : { n, until: 0 };
        await saveTries(doc, nt);
        doc.log = [{ at: new Date().toISOString(), what: "Wrong vault code" }, ...doc.log].slice(0, 500);
        await writeDoc(token, doc);
        return res.status(403).json({ error: nt.until ? "Wrong vault code. Locked for 15 minutes" : `Wrong vault code (${MAX_TRIES - n} tries left)`, lockedUntil: nt.until || 0 });
      }
      if (t.n) await saveTries(doc, { n: 0, until: 0 });
      const it = doc.items.find((x) => x.id === body.id);
      if (!it?.enc) return res.status(404).json({ error: "No password saved for this login" });
      const secret = unlock(key, it.enc);
      doc.log = [{ at: new Date().toISOString(), what: "Shown", service: it.service || it.username || "" }, ...doc.log].slice(0, 500);
      await writeDoc(token, doc);
      return res.status(200).json({ secret });
    }

    return res.status(400).json({ error: "Unknown job" });
  } catch (e) {
    return res.status(500).json({ error: e.message || "The vault did not answer" });
  }
}
