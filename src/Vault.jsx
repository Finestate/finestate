import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Eye, Copy, Search, Upload, X, Lock, Plus, Trash2, Pencil, Download, ListPlus } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";
import { readXlsx } from "./vault/xlsx.js";
import { writeXlsx } from "./vault/xlsxWrite.js";

// Admin > Logins: the password vault. The spreadsheet is kept exactly as it was: each
// sheet a table with the same headings, rows and cells. Cells in a locked column (the
// passwords) are kept only on the server, locked with a key that lives on Vercel; one is
// shown only when asked, with the vault code, for 30 seconds.
const BAR_BG = "#F2C46D";
const HEADER_BG = "#FFE4B3"; // the next level down: section bars such as Emails
const COLHEAD_BG = "#FFF1D9"; // a step lighter again: the column headings
const head = "text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900";
const SHOW_MS = 30000;
const CODE_MS = 5 * 60000; // the vault code is remembered in this tab for five minutes, never saved
const OPEN_KEY = "finestate.vault.table";

async function call(job, body) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`/api/vault?do=${job}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${data?.session?.access_token || ""}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || "The vault did not answer"); e.setup = j.setup; e.lockedUntil = j.lockedUntil; throw e; }
  return j;
}

// Columns whose heading says password, PIN and so on start ticked as locked.
const looksSecret = (h) => /pass|pwd|\bpin\b|pin\s*code|secret|security|answer|cvv|cvc|puk|otp|seed|recovery/i.test(String(h || ""));

// A cell that grows with its text, so a busy cell shows all of it.
function Cell({ value, onSave }) {
  const ref = useRef(null);
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }
  }, [v]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
      className="block w-full resize-none overflow-hidden bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none"
    />
  );
}

// Loaded once in the background as soon as an admin signs in, so the page opens filled.
// Held only in this tab's memory (no passwords in it: those stay locked on the server).
// A copy (no passwords) is also kept for this tab, so a refresh opens filled straight away;
// it goes when the tab is closed, and the server copy is always fetched fresh behind it.
const TAB_KEY = "finestate.vault.list";
let cache = (() => { try { return JSON.parse(sessionStorage.getItem(TAB_KEY) || "null"); } catch { return null; } })();
const keep = (j) => { cache = j; try { sessionStorage.setItem(TAB_KEY, JSON.stringify(j)); } catch {} };
let pending = null;
export function preloadVault() {
  if (!pending) pending = call("list").then((j) => { keep(j); return j; });
  return pending;
}

// The unlock pass from the server after the vault code is given once: kept for this tab only,
// so the code is asked again only after the tab is closed (or after 12 hours).
const PASS_KEY = "finestate.vault.unlock";
const unlockPass = () => { try { return sessionStorage.getItem(PASS_KEY) || ""; } catch { return ""; } };
const keepPass = (p) => { try { if (p) sessionStorage.setItem(PASS_KEY, p); else sessionStorage.removeItem(PASS_KEY); } catch {} };

export default function Vault({ backupRun } = {}) {
  const [tables, setTables] = useState(cache ? cache.tables : null);
  const [open, setOpenRaw] = useState(() => { try { return localStorage.getItem(OPEN_KEY) || ""; } catch { return ""; } });
  const setOpen = (id) => { setOpenRaw(id); try { localStorage.setItem(OPEN_KEY, id); } catch {} };
  const [hasCode, setHasCode] = useState(true);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [err, setErr] = useState("");
  const [setup, setSetup] = useState(false);
  const [q, setQ] = useState("");
  const [shown, setShown] = useState({}); // "row:col" -> text, for 30 seconds
  // The vault code popup: stays open until the code is given or Cancel is pressed.
  const [gate, setGate] = useState(null); // { run(code), msg }
  const [codeIn, setCodeIn] = useState("");
  const openGate = (run, msg = "") => { setCodeIn(""); setGate({ run, msg }); };
  const code = useRef({ v: "", at: 0 });
  const [newCode, setNewCode] = useState("");
  const [imp, setImp] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // "row:col" of a locked cell being changed
  const [editIn, setEditIn] = useState("");

  const apply = (j) => { keep(j); setTables(j.tables); setHasCode(j.hasCode); setLockedUntil(j.lockedUntil || 0); setErr(""); setSetup(false); };
  const load = () =>
    (cache ? Promise.resolve(cache).then(apply) : Promise.resolve())
      .then(() => { pending = null; return preloadVault(); })
      .then(apply)
      .catch((e) => { setErr(e.message); setSetup(!!e.setup); setTables((t) => t || []); });
  useEffect(() => { load(); }, []);

  const table = (tables || []).find((t) => t.id === open) || (tables || [])[0];

  const patchRow = (rowId, fn) =>
    setTables((ts) => ts.map((t) => (t.id !== table.id ? t : { ...t, rows: t.rows.map((r) => (r.id === rowId ? fn(r) : r)) })));
  // A row just added with + stays right under the row clicked until its name is typed, then it takes its A to Z place.
  const [fresh, setFresh] = useState(null); // { id, after }
  const saveCell = async (row, ci, value) => {
    if (ci === 0 && String(value).trim() && fresh && fresh.id === row.id) setFresh(null);
    patchRow(row.id, (r) => ({ ...r, cells: r.cells.map((c, i) => (i === ci ? value : c)) }));
    try { await call("cell", { table: table.id, row: row.id, col: ci, value }); } catch (e) { setErr(e.message); }
  };
  // The pencil's popup: the current password shown, a field for the new one, Save or Cancel.
  const [editBox, setEditBox] = useState(null); // { rowId, col, current }
  const [newPw, setNewPw] = useState("");
  const saveEditBox = async () => {
    const { rowId, col } = editBox;
    const value = newPw;
    setEditBox(null);
    setNewPw("");
    try {
      await call("cell", { table: table.id, row: rowId, col, value });
      patchRow(rowId, (r) => ({ ...r, has: [...new Set([...r.has, col])] }));
      // Show the new password in its field straight away, then back to dots like the eye.
      const k = `${rowId}:${col}`;
      setShown((s) => ({ ...s, [k]: value }));
      setTimeout(() => setShown((s) => { const n = { ...s }; if (n[k] === value) delete n[k]; return n; }), SHOW_MS);
    } catch (e) { setErr(e.message); }
  };
  const saveLocked = async (row, ci) => {
    const value = editIn;
    setEditing(null);
    setEditIn("");
    try {
      await call("cell", { table: table.id, row: row.id, col: ci, value });
      patchRow(row.id, (r) => ({ ...r, has: value ? [...new Set([...r.has, ci])] : r.has.filter((x) => x !== ci) }));
    } catch (e) { setErr(e.message); }
  };
  const addRow = async (after) => {
    try {
      const j = await call("addrow", { table: table.id, after });
      setTables((ts) => ts.map((t) => {
        if (t.id !== table.id) return t;
        const rows = t.rows.slice();
        const at = after ? rows.findIndex((x) => x.id === after) : -1;
        if (at >= 0) rows.splice(at + 1, 0, j.row); else rows.push(j.row);
        return { ...t, rows };
      }));
      if (after) setFresh({ id: j.row.id, after });
    } catch (e) { setErr(e.message); }
  };
  // A new section under a row: its bar, the headings and one blank row. The name is typed on the bar.
  // Anywhere else it goes straight under the row clicked. From a section's first row it asks:
  // above the whole section, or right under this row.
  const addSection = async (rowId) => {
    const all = table.rows;
    const i = all.findIndex((x) => x.id === rowId);
    let after = rowId;
    let top = false;
    const firstInSection = i === 0 || (i > 0 && all[i - 1].section !== undefined);
    if (firstInSection) {
      const pick = await askChoice("Above this section or right below this row?", ["Above", "Below"]);
      if (!pick) return;
      if (pick === "Above") {
        if (i === 0) top = true;
        else after = i >= 2 ? all[i - 2].id : null;
        if (!top && !after) top = true;
      }
    }
    try {
      const j = await call("addsection", { table: table.id, ...(top ? { top: true } : { after }) });
      setTables((ts) => ts.map((t) => {
        if (t.id !== table.id) return t;
        if (j.top) return { ...t, first: "", rows: [...j.rows, ...t.rows] };
        const rows = t.rows.slice();
        const at = rows.findIndex((x) => x.id === after);
        rows.splice(at >= 0 ? at + 1 : rows.length, 0, ...j.rows);
        return { ...t, rows };
      }));
    } catch (e) { setErr(e.message); }
  };
  const retitle = async (name) => {
    setTables((ts) => ts.map((t) => (t.id === table.id ? { ...t, first: name } : t)));
    try { await call("retitle", { table: table.id, name }); } catch (e) { setErr(e.message); }
  };
  const renameSection = async (row, name) => {
    patchRow(row.id, (r) => ({ ...r, section: name }));
    try { await call("rename", { table: table.id, row: row.id, name }); } catch (e) { setErr(e.message); }
  };
  // Our own Yes / Cancel popup, never the browser's.
  const [sure, setSure] = useState(null); // { msg, done }
  const askSure = (msg) => new Promise((done) => setSure({ msg, done }));
  const [choice, setChoice] = useState(null); // { msg, options, done }
  const askChoice = (msg, options) => new Promise((done) => setChoice({ msg, options, done }));
  const answerChoice = (v) => { choice.done(v); setChoice(null); };
  const answerSure = (yes) => { sure.done(yes); setSure(null); };
  const binFirst = async () => {
    if (!(await askSure("Remove this section heading? Its rows stay."))) return;
    setTables((ts) => ts.map((t) => (t.id === table.id ? { ...t, first: null } : t)));
    try { await call("retitle", { table: table.id, hide: true }); } catch (e) { setErr(e.message); }
  };
  const binSection = async (row) => {
    if (!(await askSure("Remove this section heading? Its rows stay."))) return;
    setTables((ts) => ts.map((t) => (t.id === table.id ? { ...t, rows: t.rows.filter((x) => x.id !== row.id) } : t)));
    try { await call("hiderow", { table: table.id, row: row.id }); } catch (e) { setErr(e.message); }
  };
  const binRow = async (row) => {
    const name = row.cells.find((c) => String(c).trim()) || "this row";
    if (!(await askSure("Are you sure? Only this row is removed."))) return;
    setTables((ts) => ts.map((t) => (t.id === table.id ? { ...t, rows: t.rows.filter((x) => x.id !== row.id) } : t)));
    try { await call("hiderow", { table: table.id, row: row.id }); } catch (e) { setErr(e.message); }
  };

  // Show or copy one locked cell. Needs the vault code; it is asked once and kept for five minutes.
  // Download: the whole vault as an Excel file, passwords shown. Needs the vault code.
  const dlBusy = useRef(false);
  const download = async (typed) => {
    if (dlBusy.current) return;
    const pass = unlockPass();
    const c = typed ?? "";
    if (!c && !pass) { openGate((cc) => download(cc)); return; }
    dlBusy.current = true;
    try {
      const j = await call("export", { ...(c ? { code: c } : { unlock: pass }), ...(backupRun ? { remote: true } : {}) });
      keepPass(j.unlock);
      setGate(null);
      setErr("");
      // One Excel sheet per table: headings in bold, each section a bold line then its headings again.
      const sheets = j.tables.map((t) => {
        const out = [{ cells: t.headers, bold: true }];
        t.rows.forEach((r) => {
          if (r.section !== undefined) { out.push({ cells: [] }, { cells: [String(r.section).toUpperCase()], bold: true }, { cells: t.headers, bold: true }); }
          else out.push({ cells: r.cells });
        });
        return { name: t.name, rows: out };
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(writeXlsx(sheets));
      a.download = `Finestate logins ${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      // Backup all: each other site's logins as its own Excel file too.
      (j.others || []).forEach((o, oi) => {
        if (o.error || !o.tables?.length) { setErr(o.error || `${o.name}: nothing came back`); return; }
        const sh = o.tables.map((t) => {
          const out = [{ cells: t.headers || [], bold: true }];
          (t.rows || []).forEach((r) => {
            if (r && !Array.isArray(r) && r.section !== undefined) out.push({ cells: [] }, { cells: [String(r.section).toUpperCase()], bold: true }, { cells: t.headers || [], bold: true });
            else out.push({ cells: Array.isArray(r) ? r : r?.cells || [] });
          });
          return { name: String(t.name || o.name).slice(0, 31), rows: out };
        });
        setTimeout(() => {
          const b = document.createElement("a");
          b.href = URL.createObjectURL(writeXlsx(sh));
          b.download = `${o.name} logins ${new Date().toISOString().slice(0, 10)}.xlsx`;
          b.click();
          setTimeout(() => URL.revokeObjectURL(b.href), 1000);
        }, 400 * (oi + 1));
      });
      if (backupRun) setTimeout(backupRun, 400 * ((j.others || []).length + 1));
    } catch (e) {
      keepPass("");
      if (e.lockedUntil) { setLockedUntil(e.lockedUntil); setGate(null); setErr(e.message); }
      else openGate((cc) => download(cc), c ? e.message : "");
    } finally { dlBusy.current = false; }
  };

  const reveal = async (row, col, copy, typed) => {
    const pass = unlockPass();
    const c = typed ?? "";
    if (!c && !pass) { openGate((cc) => reveal(row, col, copy, cc)); return; }
    const k = `${row}:${col}`;
    try {
      const j = await call("reveal", { table: table.id, row, col, ...(c ? { code: c } : { unlock: pass }) });
      keepPass(j.unlock);
      setGate(null);
      setErr("");
      // The pencil: the field opens holding the current password, to change from.
      if (copy === "edit") { setNewPw(""); setEditBox({ rowId: row, col, current: j.secret }); return; }
      if (copy) {
        await navigator.clipboard.writeText(j.secret);
        setShown((s) => ({ ...s, [k]: "Copied" }));
        setTimeout(() => navigator.clipboard.writeText("").catch(() => {}), SHOW_MS);
      } else setShown((s) => ({ ...s, [k]: j.secret }));
      setTimeout(() => setShown((s) => { const n = { ...s }; delete n[k]; return n; }), copy ? 2000 : SHOW_MS);
    } catch (e) {
      keepPass("");
      if (e.lockedUntil) { setLockedUntil(e.lockedUntil); setGate(null); setErr(e.message); }
      else openGate((cc) => reveal(row, col, copy, cc), c ? e.message : "");
    }
  };

  const setVaultCode = async () => {
    try { await call("setcode", { code: newCode }); setHasCode(true); setNewCode(""); setErr(""); } catch (e) { setErr(e.message); }
  };

  // The spreadsheet: read here, every sheet kept as it is. Only the locked columns are chosen.
  const pickFile = async (file) => {
    if (!file) return;
    try {
      const sheets = (await readXlsx(file))
        .map((s) => ({ ...s, rows: s.rows.filter((r) => r.some((c) => String(c).trim())) }))
        .filter((s) => s.rows.length);
      if (!sheets.length) throw new Error("The file has no filled sheets");
      setImp(sheets.map((s) => {
        const width = Math.max(...s.rows.map((r) => r.length));
        const headers = Array.from({ length: width }, (_, i) => s.rows[0][i] ?? "");
        return { name: s.name, headers, rows: s.rows.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? "")), locked: headers.map((h, i) => (looksSecret(h) ? i : -1)).filter((i) => i >= 0), take: true };
      }));
    } catch (e) { setErr(e.message || "Could not read the file"); }
  };
  const doImport = async () => {
    setBusy(true);
    try {
      const j = await call("import", { tables: imp.filter((s) => s.take).map(({ name, headers, rows, locked }) => ({ name, headers, rows, locked })) });
      setTables(j.tables);
      setImp(null);
      setErr("");
      alert(`${j.added} rows imported. The password columns are locked. You can now delete the spreadsheet.`);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const bar = (title, right) => (
    <div className="flex h-[21px] items-center gap-2 border-b border-black px-2" style={{ backgroundColor: BAR_BG }}>
      <span className={head}>{title}</span>
      <span className="flex-1" />
      {right}
    </div>
  );

  if (setup)
    return (
      <div className="border border-black">
        {bar("Logins")}
        <p className="px-2 py-1.5 text-[11px] leading-[15px] text-neutral-900">The vault key is not set up on Vercel yet. Follow the steps in the chat, then refresh.</p>
      </div>
    );

  const s = q.trim().toLowerCase();
  // Within each section the rows always show A to Z by the first column (account name); blank rows last.
  const byName = (x, y) => {
    const p = String(x.cells[0] || "").trim(), q = String(y.cells[0] || "").trim();
    if (!p || !q) return p ? -1 : q ? 1 : 0;
    return p.localeCompare(q, undefined, { sensitivity: "base", numeric: true });
  };
  const sorted = [];
  if (table) {
    let group = [];
    const flush = () => { sorted.push(...group.sort(byName)); group = []; };
    const pin = fresh && table.rows.find((r) => r.id === fresh.id);
    table.rows.forEach((r) => { if (r === pin) return; if (r.section !== undefined) { flush(); sorted.push(r); } else group.push(r); });
    flush();
    if (pin) { const at = sorted.findIndex((r) => r.id === fresh.after); if (at >= 0) sorted.splice(at + 1, 0, pin); else sorted.push(pin); }
  }
  const rows = sorted.filter((r) => !s || r.cells.join(" ").toLowerCase().includes(s));
  // Every column the same width.
  // Every column the same width, then the narrow editing column at the far right.
  const cols = table ? `repeat(${Math.max(1, table.headers.length)}, minmax(0, 1fr)) 58px` : "1fr";

  // A section: its bar one level down from Logins, then the full column headings, the
  // editing column showing its plus and bin too so every row lines up.
  const sectionHead = (name, row) => (
    <>
      <div className="grid h-[21px] items-center border-b border-black" style={{ gridTemplateColumns: cols, backgroundColor: HEADER_BG }}>
        {(
          // Every section's name can be changed with a click on its bar.
          <input
            defaultValue={name}
            autoFocus={!!row && !name}
            placeholder="Section name"
            onBlur={(e) => e.target.value !== name && (row ? renameSection(row, e.target.value) : retitle(e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            style={{ gridColumn: `1 / span ${Math.max(1, table.headers.length)}` }}
            className={`min-w-0 bg-transparent px-2 outline-none placeholder:text-neutral-900 ${head}`}
          />
        )}
        {/* Far right of the bar: the bin takes off this bar and its headings only; the rows stay. */}
        {/* Laid out like the editing column below (unseen plus icons as spacers) so the bins line up. */}
        <span className="flex h-full items-center justify-center gap-1.5 border-l border-transparent">
          <Plus size={11} strokeWidth={3} className="invisible" />
          <ListPlus size={11} className="invisible" />
          <button onClick={() => (row ? binSection(row) : binFirst())} title="Remove this section heading (its rows stay)" className="text-neutral-900 hover:text-[#C1440E]"><Trash2 size={11} /></button>
        </span>
      </div>
      <div className="grid border-b border-black" style={{ gridTemplateColumns: cols, backgroundColor: COLHEAD_BG }}>
        {table.headers.map((h, i) => (
          <span key={i} className={`flex min-w-0 items-start gap-1 px-1.5 py-[3px] ${head} ${i ? "border-l border-black" : ""}`}>
            <span className="min-w-0 break-words">{h}</span>
            {table.locked.includes(i) && <Lock size={10} className="mt-[2px] shrink-0" />}
          </span>
        ))}
        {/* On an added section these work: a row under the headings, a section under it, or the bin,
            which takes off just this bar and its headings; the rows below join the section above. */}
        {/* Just labels for the editing column below: nothing here is clickable. */}
        <span className="flex items-start justify-center gap-1.5 border-l border-black pt-[5px] text-neutral-900">
          <Plus size={11} strokeWidth={3} />
          <ListPlus size={11} />
          <Trash2 size={11} />
        </span>
      </div>
    </>
  );

  // A plain box like the other sites' popups: one field, Submit and Cancel. Stays until one is pressed.
  const editPopup = editBox && (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30">
      <div className="w-[380px] rounded-xl border border-[#C1440E] bg-white px-6 py-6 text-center shadow-xl">
        {/* The current password in its own box, to read and copy from. */}
        {editBox.current && <input readOnly value={editBox.current} onFocus={(e) => e.target.select()} className="mx-auto mb-2 block h-[26px] w-56 rounded border border-black bg-white px-2 text-left text-[12px] text-neutral-900 outline-none" />}
        <input
          autoFocus
          value={newPw}
          onChange={(e) => setNewPw(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && newPw) saveEditBox(); }}
          placeholder="Enter new password"
          className="mx-auto block h-[26px] w-56 rounded border border-black bg-white px-2 text-left text-[12px] text-neutral-900 outline-none placeholder:text-neutral-400"
        />
        <div className="mt-4 flex justify-center gap-6 text-[12px] font-medium uppercase tracking-wide text-[#C1440E]">
          <button disabled={!newPw} onClick={saveEditBox} className="hover:opacity-70 disabled:opacity-40">Save</button>
          <button onClick={() => { setEditBox(null); setNewPw(""); }} className="hover:opacity-70">Cancel</button>
        </div>
      </div>
    </div>
  );

  const surePopup = sure && (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30">
      <div className="w-[380px] rounded-xl border border-[#C1440E] bg-white px-6 py-6 text-center shadow-xl">
        <p className="text-[12px] text-neutral-900">{sure.msg}</p>
        <div className="mt-4 flex justify-center gap-6 text-[12px] font-medium uppercase tracking-wide text-[#C1440E]">
          <button autoFocus onClick={() => answerSure(true)} className="hover:opacity-70">Yes</button>
          <button onClick={() => answerSure(false)} className="hover:opacity-70">Cancel</button>
        </div>
      </div>
    </div>
  );

  const choicePopup = choice && (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30">
      <div className="w-[380px] rounded-xl border border-[#C1440E] bg-white px-6 py-6 text-center shadow-xl">
        <p className="text-[12px] text-neutral-900">{choice.msg}</p>
        <div className="mt-4 flex justify-center gap-6 text-[12px] font-medium uppercase tracking-wide text-[#C1440E]">
          {choice.options.map((o) => <button key={o} onClick={() => answerChoice(o)} className="hover:opacity-70">{o}</button>)}
          <button onClick={() => answerChoice(null)} className="hover:opacity-70">Cancel</button>
        </div>
      </div>
    </div>
  );

  const gatePopup = gate && (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30">
      <div className="w-[380px] rounded-xl border border-[#C1440E] bg-white px-6 py-6 text-center shadow-xl">
        {gate.msg && <p className="mb-2 text-[12px] text-[#C1440E]">{gate.msg}</p>}
        <input
          autoFocus
          type="password"
          value={codeIn}
          onChange={(e) => setCodeIn(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && codeIn) gate.run(codeIn); }}
          className="mx-auto block h-[26px] w-56 rounded border border-neutral-300 px-2 text-[12px] outline-none focus:border-[#C1440E]"
        />
        <div className="mt-4 flex justify-center gap-6 text-[12px] font-medium uppercase tracking-wide text-[#C1440E]">
          <button disabled={!codeIn} onClick={() => gate.run(codeIn)} className="hover:opacity-70 disabled:opacity-40">Submit</button>
          <button onClick={() => { setGate(null); if (backupRun) backupRun(); }} className="hover:opacity-70">Cancel</button>
        </div>
      </div>
    </div>
  );

  // Backup all: only the vault code popup shows (if needed), then the Excel file is saved.
  useEffect(() => {
    if (!backupRun || !tables) return;
    const t = setTimeout(() => { if (backupRun.fired) return; backupRun.fired = true; download(); }, 300);
    return () => clearTimeout(t);
  }, [backupRun, !!tables]);
  if (backupRun) return <>{gatePopup}</>;

  return (
    <div className="space-y-3">
      {gatePopup}
      {surePopup}
      {choicePopup}
      {editPopup}
      {err && <p className="text-[11px] font-bold text-[#C1440E]">{err}</p>}
      {lockedUntil > Date.now() && <p className="text-[11px] font-bold text-[#C1440E]">Locked until {new Date(lockedUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} after too many wrong vault codes.</p>}

      {!hasCode && (
        <div className="border border-black">
          {bar("Set your vault code")}
          <div className="flex items-center gap-2 px-2 py-1">
            <span className="text-[11px] text-neutral-900">A second lock, asked before any password is shown. At least 6 characters, not your sign-in password.</span>
            <input type="password" value={newCode} onChange={(e) => setNewCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && setVaultCode()} className="h-[17px] w-40 border border-neutral-400 px-1 text-[11px] outline-none" />
            <button onClick={setVaultCode} className="text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]">Set</button>
          </div>
        </div>
      )}

      {imp && (
        <div className="border border-black">
          {bar("Import from spreadsheet", <button onClick={() => setImp(null)} title="Close" className="text-neutral-900 hover:text-[#C1440E]"><X size={12} /></button>)}
          <p className="border-b border-black px-2 py-1 text-[11px] leading-[15px] text-neutral-900">
            Every sheet comes in exactly as it is. Tick the columns that hold passwords or PINs: those are locked and show as dots. Everything else shows as written.
          </p>
          {imp.map((sh, si) => (
            <div key={si} className="border-b border-black last:border-b-0">
              <label className="flex h-[21px] items-center gap-2 px-2" style={{ backgroundColor: HEADER_BG }}>
                <input type="checkbox" checked={sh.take} onChange={(e) => setImp(imp.map((x, i) => (i === si ? { ...x, take: e.target.checked } : x)))} />
                <span className={head}>{sh.name}</span>
                <span className="text-[11px] text-neutral-700">{sh.rows.length} rows</span>
              </label>
              {sh.take && (
                <div className="grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, sh.headers.length)}, minmax(0, 1fr))` }}>
                  {sh.headers.map((h, ci) => {
                    const on = sh.locked.includes(ci);
                    return (
                      <label key={ci} className={`flex min-w-0 cursor-pointer items-start gap-1 border-t border-neutral-400 px-1.5 py-0.5 ${ci ? "border-l" : ""} ${on ? "bg-[#F9E1D8]" : ""}`}>
                        <input type="checkbox" checked={on} onChange={() => setImp(imp.map((x, i) => (i !== si ? x : { ...x, locked: on ? x.locked.filter((c) => c !== ci) : [...x.locked, ci] })))} className="mt-[2px]" />
                        <span className="min-w-0 break-words text-[11px] font-bold leading-[15px] text-neutral-900">{h || `Column ${ci + 1}`}{on ? " (locked)" : ""}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
          <div className="border-t border-black px-2 py-1">
            <button disabled={busy || !imp.some((x) => x.take)} onClick={doImport} className="text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57] disabled:opacity-40">
              {busy ? "Importing…" : `Import ${imp.filter((x) => x.take).reduce((n, x) => n + x.rows.length, 0)} rows`}
            </button>
          </div>
        </div>
      )}

      <div className="border border-black">
        {bar(
          "Logins",
          // Search, built into the bar at the far right. (Import is set aside now the sheet is in.)
          <span className="flex items-center gap-3">
            <span className="flex h-[15px] items-center gap-1 border border-black bg-[#FFE4B3] px-1">
              <Search size={11} className="shrink-0 text-neutral-900" />
              <input value={q} onChange={(e) => setQ(e.target.value)} className="h-[13px] w-28 bg-transparent text-[11px] leading-none text-neutral-900 outline-none" />
            </span>
            {/* Download the whole table, passwords shown; asks the vault code first. */}
            <button onClick={() => download()} title="Download the whole table (passwords shown)" className="text-neutral-900 hover:text-[#9c7c33]"><Download size={12} strokeWidth={2.5} /></button>
            <label className="hidden cursor-pointer items-center gap-1 text-[11px] font-bold text-neutral-900 hover:text-[#9c7c33]">
              <Upload size={11} /> Import
              <input type="file" accept=".xlsx" className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </span>
        )}
        {/* One tab per sheet, as in the spreadsheet. */}
        {(tables || []).length > 1 && (
          <div className="flex flex-wrap border-b border-black">
            {tables.map((t) => (
              <button key={t.id} onClick={() => setOpen(t.id)} className={`h-[21px] border-r border-black px-2 text-[11px] ${t.id === table?.id ? "font-bold text-neutral-900" : "text-neutral-600 hover:text-neutral-900"}`} style={t.id === table?.id ? { backgroundColor: HEADER_BG } : undefined}>
                {t.name}
              </button>
            ))}
          </div>
        )}
        {tables === null && <p className="px-2 py-1 text-[11px] text-neutral-600">Loading…</p>}
        {tables && !tables.length && <p className="px-2 py-1 text-[11px] text-neutral-600">Nothing here yet. Press Import and pick the spreadsheet.</p>}
        {table && (
          <>
            {table.first !== null && sectionHead(table.first ?? "Emails")}
            {rows.map((r) => r.section !== undefined ? <div key={r.id}>{sectionHead(r.section, r)}</div> : (
              <div key={r.id} className="grid border-b border-black last:border-b-0" style={{ gridTemplateColumns: cols }}>
                {table.headers.map((_, ci) => {
                  const k = `${r.id}:${ci}`;
                  const border = ci ? "border-l border-black" : "";
                  if (!table.locked.includes(ci))
                    return <span key={ci} className={`min-w-0 px-1.5 py-[3px] ${border}`}><Cell value={r.cells[ci] || ""} onSave={(v) => saveCell(r, ci, v)} /></span>;
                  return (
                    <span key={ci} className={`flex min-w-0 items-start gap-1 px-1.5 py-[3px] ${border}`}>
                      {editing === k ? (
                        <>
                          {/* Stays open until Enter saves or Esc leaves it as it was. */}
                          <input autoFocus value={editIn} onChange={(e) => setEditIn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (editIn ? saveLocked(r, ci) : setEditing(null)); if (e.key === "Escape") { setEditIn(""); setEditing(null); } }} className="block w-full min-w-0 bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none" />
                        </>
                      ) : (
                        <>
                          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[11px] leading-[15px] text-neutral-900">{shown[k] ?? (r.has.includes(ci) ? "••••••••" : "")}</span>
                          {r.has.includes(ci) && (
                            <>
                              <button onClick={() => reveal(r.id, ci, false)} title="Show for 30 seconds" className="mt-[2px] text-neutral-900 hover:text-[#9c7c33]"><Eye size={11} /></button>
                              <button onClick={() => reveal(r.id, ci, true)} title="Copy (clears after 30 seconds)" className="mt-[2px] text-neutral-900 hover:text-[#9c7c33]"><Copy size={11} /></button>
                            </>
                          )}
                          {/* A pencil changes a saved password; a row with none shows a plus to add one. */}
                          <button onClick={() => (r.has.includes(ci) ? reveal(r.id, ci, "edit") : (setNewPw(""), setEditBox({ rowId: r.id, col: ci, current: "" })))} title={r.has.includes(ci) ? "Change the password" : "Add a password"} className={`mt-[2px] ${r.has.includes(ci) ? "text-neutral-900 hover:text-[#9c7c33]" : "text-[#0f766e] hover:text-[#0c5e57]"}`}>
                            {r.has.includes(ci) ? <Pencil size={11} /> : <Plus size={11} strokeWidth={3} />}
                          </button>
                        </>
                      )}
                    </span>
                  );
                })}
                {/* Editing column: a plus adds a row straight under this one, the bin removes this row. */}
                <span className="flex items-start justify-center gap-1.5 border-l border-black pt-[5px]">
                  <button onClick={() => addRow(r.id)} title="Add a row under this one" className="text-[#0f766e] hover:text-[#0c5e57]"><Plus size={11} strokeWidth={3} /></button>
                  <button onClick={() => addSection(r.id)} title="Add a new section under this row" className="text-neutral-900 hover:text-[#9c7c33]"><ListPlus size={11} /></button>
                  <button onClick={() => binRow(r)} title="Remove this row" className="text-neutral-900 hover:text-[#C1440E]"><Trash2 size={11} /></button>
                </span>
              </div>
            ))}
            {/* No Add at the foot: each row's own plus adds a row under it. */}
          </>
        )}
      </div>
    </div>
  );
}
