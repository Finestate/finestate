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
// After the vault code is given once, the page gets an unlock pass for 12 hours, tied to the
// current code, so it is not asked again until the tab is closed.
const UNLOCK_MS = 12 * 3600 * 1000;
const makeUnlock = (key, doc) => { const exp = Date.now() + UNLOCK_MS; return `${exp}.${crypto.createHmac("sha256", key).update(`unlock:${exp}:${doc.code}`).digest("hex")}`; };
const goodUnlock = (key, doc, u) => {
  const [exp, sig] = String(u || "").split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const want = crypto.createHmac("sha256", key).update(`unlock:${exp}:${doc.code}`).digest("hex");
  return want.length === sig.length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(sig));
};
// The other sites' own read-only logins backup links. Called only from here (server side),
// with the shared key from the env var FINESTATE_BACKUP_KEY, after the vault code is given.
const REMOTES = [
  { name: "Says", url: "https://saysops.com/api/vault?do=backup-logins" },
  { name: "Silx", url: "https://silxops.com/api/lead-in?do=backup-logins" },
];
const fetchRemotes = async () => {
  const k = process.env.FINESTATE_BACKUP_KEY;
  if (!k) return REMOTES.map((r) => ({ name: r.name, error: "Backup key not set" }));
  return Promise.all(REMOTES.map(async (r) => {
    try {
      const resp = await fetch(r.url, { headers: { "x-backup-key": k }, signal: AbortSignal.timeout(12000) });
      if (!resp.ok) return { name: r.name, error: `${r.name} said ${resp.status}` };
      const j = await resp.json();
      return { name: r.name, tables: Array.isArray(j.tables) ? j.tables : [] };
    } catch (e) { return { name: r.name, error: `${r.name} not reached` }; }
  }));
};
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const sb = (token) => ({ apikey: SB_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
async function readDoc(token) {
  const r = await fetch(`${SB_URL}/rest/v1/admin_docs?id=eq.${DOC}&select=data`, { headers: sb(token) });
  if (!r.ok) throw new Error("Could not read the vault");
  const rows = await r.json();
  const d = rows?.[0]?.data || {};
  return { tables: Array.isArray(d.tables) ? d.tables : [], code: d.code || "", log: Array.isArray(d.log) ? d.log : [], tries: d.tries || null };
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

// The spreadsheet is kept exactly as it was: each sheet a table, same headings, same rows,
// every cell as written. Cells in a locked column are kept only as locked text.
// What the page may see: everything except the locked text itself.
const view = (t) => ({
  id: t.id, name: t.name, first: t.firstHidden ? null : typeof t.first === "string" ? t.first : "Emails", headers: t.headers, locked: t.locked,
  rows: t.rows.filter((r) => !r.hidden).map((r) => ({ id: r.id, cells: r.cells, ...(typeof r.section === "string" ? { section: r.section } : {}), has: Object.keys(r.enc || {}).filter((k) => r.enc[k]).map(Number) })),
});
const clip = (v, n = 4000) => String(v ?? "").slice(0, n);
const newId = () => "v" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
// Tidies a sheet so it reads like the spreadsheet: the real headings row (the one holding
// "Password") goes on top, title rows above it stay as rows, columns empty all the way down are
// dropped, and the Password column is locked. Run on import, and once on tables saved before.
const isPw = (h) => /^\s*pass\s*word\s*s?\s*$|^\s*pwd\s*$/i.test(String(h || ""));
function tidy(key, t) {
  const all = [t.headers, ...t.rows.map((r) => r.cells)];
  const encs = [null, ...t.rows.map((r) => r.enc || {})];
  let h = all.findIndex((r) => r.some(isPw));
  if (h < 0) h = 0;
  const width = Math.max(...all.map((r) => r.length));
  const keep = Array.from({ length: width }, (_, ci) => ci).filter((ci) => all.some((r, ri) => String(r[ci] ?? "").trim() || (encs[ri] && encs[ri][ci])));
  const lockedCols = keep.map((ci, ni) => (isPw(all[h][ci]) || t.locked.includes(ci) ? ni : -1)).filter((n) => n >= 0);
  const out = [];
  all.forEach((cells, ri) => {
    if (ri === h) return;
    const enc = {};
    const plainCells = keep.map((ci, ni) => {
      const v = String(cells[ci] ?? "");
      const had = encs[ri] && encs[ri][ci];
      if (lockedCols.includes(ni)) {
        if (had) enc[ni] = had;
        else if (v.trim() && !isPw(v)) enc[ni] = lock(key, v);
        return isPw(v) ? v : "";
      }
      return v;
    });
    out.push({ id: ri ? t.rows[ri - 1].id : newId(), cells: plainCells, enc });
  });
  return { ...t, headers: keep.map((ci) => String(all[h][ci] ?? "")), locked: lockedCols, rows: out, tidy: 2 };
}
const where = (doc, b) => {
  const t = doc.tables.find((x) => x.id === b.table);
  const r = t?.rows.find((x) => x.id === b.row);
  return { t, r };
};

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
      const ver = (x) => Number(x.tidy) || 0;
      if (doc.tables.some((x) => ver(x) < 2)) { doc.tables = doc.tables.map((x) => (ver(x) >= 2 ? x : tidy(key, x))); await writeDoc(token, doc); }
      // Once: the spreadsheet's own title lines (Custodian master, Directory, Emails) are hidden, not deleted.
      if (doc.tables.some((x) => ver(x) < 3)) {
        const TITLE = /^\s*(custodian\s*master|directory|emails?)\s*$/i;
        doc.tables = doc.tables.map((x) => (ver(x) >= 3 ? x : { ...x, tidy: 3, rows: x.rows.map((r) => (r.cells.filter((c) => String(c).trim()).length === 1 && TITLE.test(r.cells.find((c) => String(c).trim())) && !Object.keys(r.enc || {}).length ? { ...r, hidden: true } : r)) }));
        await writeDoc(token, doc);
      }
      // Once: a Hosting and building section starts under the Gmail row.
      if (doc.tables.some((x) => ver(x) < 4)) {
        doc.tables = doc.tables.map((x) => {
          if (ver(x) >= 4) return x;
          const rows = x.rows.slice();
          const at = rows.findIndex((r) => !r.hidden && /^\s*gmail/i.test(String(r.cells[0] || "")));
          if (at >= 0) rows.splice(at + 1, 0, { id: newId(), section: "Hosting and building", cells: x.headers.map(() => ""), enc: {} });
          return { ...x, rows, tidy: 4 };
        });
        await writeDoc(token, doc);
      }
      // Once: a Domains section under Emails (just above Hosting and building), with a blank row ready.
      // Every new section always starts with one blank row.
      if (doc.tables.some((x) => ver(x) < 5)) {
        doc.tables = doc.tables.map((x) => {
          if (ver(x) >= 5) return x;
          const rows = x.rows.slice();
          let at = rows.findIndex((r) => /hosting/i.test(String(r.section || "")));
          if (at < 0) at = rows.length;
          rows.splice(at, 0, { id: newId(), section: "Domains", cells: x.headers.map(() => ""), enc: {} }, { id: newId(), cells: x.headers.map(() => ""), enc: {} });
          return { ...x, rows, tidy: 5 };
        });
        await writeDoc(token, doc);
      }
      const t = await readTries(doc);
      return res.status(200).json({ tables: doc.tables.map(view), hasCode: !!doc.code, lockedUntil: t.until > Date.now() ? t.until : 0, log: doc.log.slice(0, 50) });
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

    // Sheets from the spreadsheet, exactly as they are. Each cell in a locked column is locked here.
    if (job === "import") {
      const added = [];
      for (const sh of (Array.isArray(body.tables) ? body.tables : []).slice(0, 50)) {
        const headers = (sh.headers || []).map((h) => clip(h, 300));
        const locked = (sh.locked || []).map(Number).filter((n) => n >= 0 && n < headers.length);
        let name = clip(sh.name || "Sheet", 100);
        while (doc.tables.some((x) => x.name === name)) name += " (2)";
        const rows = (sh.rows || []).slice(0, 5000).map((cells) => {
          const enc = {};
          const plainCells = headers.map((_, ci) => {
            const v = clip(cells?.[ci]);
            if (locked.includes(ci)) { if (v !== "") enc[ci] = lock(key, v); return ""; }
            return v;
          });
          return { id: newId(), cells: plainCells, enc };
        });
        const t = tidy(key, { id: newId(), name, headers, locked, rows });
        doc.tables.push(t);
        added.push(rows.length);
      }
      await writeDoc(token, doc);
      return res.status(200).json({ added: added.reduce((a, b) => a + b, 0), tables: doc.tables.map(view) });
    }

    // One cell changed. In a locked column the new text is locked before it is saved.
    if (job === "cell") {
      const { t, r } = where(doc, body);
      const ci = Number(body.col);
      if (!t || !r || !(ci >= 0 && ci < t.headers.length)) return res.status(404).json({ error: "Cell not found" });
      const v = clip(body.value);
      if (t.locked.includes(ci)) { r.enc = r.enc || {}; if (v === "") delete r.enc[ci]; else r.enc[ci] = lock(key, v); }
      else r.cells[ci] = v;
      await writeDoc(token, doc);
      return res.status(200).json({ ok: true });
    }

    // A new empty row at the foot of a table.
    if (job === "addrow") {
      const t = doc.tables.find((x) => x.id === body.table);
      if (!t) return res.status(404).json({ error: "Table not found" });
      const r = { id: newId(), cells: t.headers.map(() => ""), enc: {} };
      // Straight under the row whose plus was pressed, or at the foot.
      const at = body.after ? t.rows.findIndex((x) => x.id === body.after) : -1;
      if (at >= 0) t.rows.splice(at + 1, 0, r); else t.rows.push(r);
      await writeDoc(token, doc);
      return res.status(200).json({ row: { id: r.id, cells: r.cells, has: [] } });
    }

    // A new section straight under a row: its bar (name typed on the page) and one blank row ready.
    if (job === "addsection") {
      const t = doc.tables.find((x) => x.id === body.table);
      if (!t) return res.status(404).json({ error: "Table not found" });
      const sec = { id: newId(), section: "", cells: t.headers.map(() => ""), enc: {} };
      const blank = { id: newId(), cells: t.headers.map(() => ""), enc: {} };
      // Above the very first section: the new one takes the top bar, the old first becomes a bar below it.
      if (body.top) {
        const old = { id: newId(), section: t.firstHidden ? "" : typeof t.first === "string" ? t.first : "Emails", cells: t.headers.map(() => ""), enc: {} };
        t.rows.unshift(blank, old);
        t.first = "";
        t.firstHidden = false;
        await writeDoc(token, doc);
        return res.status(200).json({ top: true, rows: [{ id: blank.id, cells: blank.cells, has: [] }, { id: old.id, cells: old.cells, section: old.section, has: [] }] });
      }
      const at = body.after ? t.rows.findIndex((x) => x.id === body.after) : -1;
      if (at >= 0) t.rows.splice(at + 1, 0, sec, blank); else t.rows.push(sec, blank);
      await writeDoc(token, doc);
      return res.status(200).json({ rows: [{ id: sec.id, cells: sec.cells, section: "", has: [] }, { id: blank.id, cells: blank.cells, has: [] }] });
    }

    // The first section's name (Emails), typed on its bar.
    if (job === "retitle") {
      const t = doc.tables.find((x) => x.id === body.table);
      if (!t) return res.status(404).json({ error: "Table not found" });
      if (body.hide) t.firstHidden = true; else t.first = clip(body.name, 100);
      await writeDoc(token, doc);
      return res.status(200).json({ ok: true });
    }

    // A section's name, typed on its bar.
    if (job === "rename") {
      const { r } = where(doc, body);
      if (!r || typeof r.section !== "string") return res.status(404).json({ error: "Section not found" });
      r.section = clip(body.name, 100);
      await writeDoc(token, doc);
      return res.status(200).json({ ok: true });
    }

    // The bin: only the one row clicked is taken off the page. It stays saved, hidden.
    if (job === "hiderow") {
      const { r } = where(doc, body);
      if (!r) return res.status(404).json({ error: "Row not found" });
      r.hidden = true;
      await writeDoc(token, doc);
      return res.status(200).json({ ok: true });
    }

    // The whole vault with every password shown, for a download. Needs the vault code, and is logged.
    if (job === "export") {
      if (!doc.code) return res.status(400).json({ error: "Set a vault code first" });
      const t = await readTries(doc);
      if (t.until > Date.now()) return res.status(423).json({ error: "Locked after too many wrong tries", lockedUntil: t.until });
      // An expired pass with no code typed just asks for the code; it is not a wrong try.
      if (!goodUnlock(key, doc, body.unlock) && !body.code) return res.status(401).json({ error: "Vault code needed" });
      if (!goodUnlock(key, doc, body.unlock) && !same(codePrint(key, body.code || ""), doc.code)) {
        const n = (t.n || 0) + 1;
        const nt = n >= MAX_TRIES ? { n: 0, until: Date.now() + LOCK_SECONDS * 1000 } : { n, until: 0 };
        await saveTries(doc, nt);
        doc.log = [{ at: new Date().toISOString(), what: "Wrong vault code (download)" }, ...doc.log].slice(0, 500);
        await writeDoc(token, doc);
        return res.status(403).json({ error: nt.until ? "Wrong vault code. Locked for 15 minutes" : `Wrong vault code (${MAX_TRIES - n} tries left)`, lockedUntil: nt.until || 0 });
      }
      if (t.n) await saveTries(doc, { n: 0, until: 0 });
      const tables = doc.tables.map((tb) => ({
        name: tb.name,
        headers: tb.headers,
        rows: tb.rows.filter((r) => !r.hidden).map((r) => (typeof r.section === "string" ? { section: r.section } : { cells: tb.headers.map((_, ci) => (r.enc?.[ci] ? unlock(key, r.enc[ci]) : r.cells[ci] || "")) })),
      }));
      const others = body.remote ? await fetchRemotes() : undefined;
      doc.log = [{ at: new Date().toISOString(), what: body.remote ? "Downloaded the whole vault and the other sites' logins" : "Downloaded the whole vault" }, ...doc.log].slice(0, 500);
      await writeDoc(token, doc);
      return res.status(200).json({ tables, others, unlock: makeUnlock(key, doc) });
    }

    // Shows one password: needs the vault code, counts wrong tries, and logs every reveal.
    if (job === "reveal") {
      if (!doc.code) return res.status(400).json({ error: "Set a vault code first" });
      const t = await readTries(doc);
      if (t.until > Date.now()) return res.status(423).json({ error: "Locked after too many wrong tries", lockedUntil: t.until });
      // An expired pass with no code typed just asks for the code; it is not a wrong try.
      if (!goodUnlock(key, doc, body.unlock) && !body.code) return res.status(401).json({ error: "Vault code needed" });
      if (!goodUnlock(key, doc, body.unlock) && !same(codePrint(key, body.code || ""), doc.code)) {
        const n = (t.n || 0) + 1;
        const nt = n >= MAX_TRIES ? { n: 0, until: Date.now() + LOCK_SECONDS * 1000 } : { n, until: 0 };
        await saveTries(doc, nt);
        doc.log = [{ at: new Date().toISOString(), what: "Wrong vault code" }, ...doc.log].slice(0, 500);
        await writeDoc(token, doc);
        return res.status(403).json({ error: nt.until ? "Wrong vault code. Locked for 15 minutes" : `Wrong vault code (${MAX_TRIES - n} tries left)`, lockedUntil: nt.until || 0 });
      }
      if (t.n) await saveTries(doc, { n: 0, until: 0 });
      const { t: tb, r: row } = where(doc, body);
      const ci = Number(body.col);
      if (!row?.enc?.[ci]) return res.status(404).json({ error: "Nothing locked in this cell" });
      const secret = unlock(key, row.enc[ci]);
      doc.log = [{ at: new Date().toISOString(), what: "Shown", service: `${tb.name}: ${row.cells.find((x) => x) || "row"} / ${tb.headers[ci] || "column"}` }, ...doc.log].slice(0, 500);
      await writeDoc(token, doc);
      return res.status(200).json({ secret, unlock: makeUnlock(key, doc) });
    }

    return res.status(400).json({ error: "Unknown job" });
  } catch (e) {
    return res.status(500).json({ error: e.message || "The vault did not answer" });
  }
}
