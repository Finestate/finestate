import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Copy, Search, Upload, X } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";
import { readXlsx } from "./vault/xlsx.js";

// Admin > Logins: the password vault. The page never holds a saved password: it shows one
// only when asked, with the vault code, for 30 seconds. Everything is kept on the server
// (api/vault.js), locked with a key that lives only on Vercel.
const BAR_BG = "#F2C46D";
const HEADER_BG = "#FFE4B3";
const head = "text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900";
const SHOW_MS = 30000;
const CODE_MS = 5 * 60000; // the vault code is remembered in this tab for five minutes, never saved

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

// Where each spreadsheet column goes. Anything not recognised goes into the locked part,
// so a password tucked into a busy cell is never left in plain view.
const TARGETS = [
  ["service", "Service"],
  ["url", "Address"],
  ["username", "Username"],
  ["site", "Site"],
  ["note", "Note (not locked)"],
  ["locked", "Locked"],
  ["skip", "Leave out"],
];
const guess = (h) => {
  const s = String(h || "").toLowerCase();
  if (/pass|pwd|pin|secret|code|answer|security/.test(s)) return "locked";
  if (/user|login|e-?mail|account|id\b/.test(s)) return "username";
  if (/url|link|web|address|http/.test(s)) return "url";
  if (/site|company|entity|business/.test(s)) return "site";
  if (/service|name|platform|app|bank|provider|what/.test(s)) return "service";
  return "locked";
};

const inputCls = "block w-full min-w-0 bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none";

export default function Vault() {
  const [items, setItems] = useState(null);
  const [hasCode, setHasCode] = useState(true);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [err, setErr] = useState("");
  const [setup, setSetup] = useState(false);
  const [q, setQ] = useState("");
  const [shown, setShown] = useState({}); // id -> password, for 30 seconds
  const [askFor, setAskFor] = useState(null); // { id, copy } waiting for the vault code
  const [codeIn, setCodeIn] = useState("");
  const code = useRef({ v: "", at: 0 });
  const [newCode, setNewCode] = useState("");
  const [imp, setImp] = useState(null); // the spreadsheet being imported
  const [busy, setBusy] = useState(false);
  const [secretFor, setSecretFor] = useState(null); // id whose password is being changed
  const [secretIn, setSecretIn] = useState("");

  const load = () =>
    call("list")
      .then((j) => { setItems(j.items); setHasCode(j.hasCode); setLockedUntil(j.lockedUntil || 0); setErr(""); setSetup(false); })
      .catch((e) => { setErr(e.message); setSetup(!!e.setup); setItems([]); });
  useEffect(() => { load(); }, []);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const all = (items || []).slice().sort((a, b) => (a.service || a.username).localeCompare(b.service || b.username));
    return s ? all.filter((it) => [it.service, it.username, it.site, it.url, it.note].join(" ").toLowerCase().includes(s)) : all;
  }, [items, q]);

  const saveItem = async (it, fields) => {
    const next = { ...it, ...fields };
    setItems((l) => l.map((x) => (x.id === it.id ? next : x)));
    try { await call("save", { item: next }); } catch (e) { setErr(e.message); }
  };
  const addItem = async () => {
    try { const j = await call("save", { item: { service: "", username: "" } }); setItems((l) => [...l, j.item]); setQ(""); } catch (e) { setErr(e.message); }
  };

  // Show or copy one password. Needs the vault code; it is asked once and kept for five minutes.
  const reveal = async (id, copy, typed) => {
    const fresh = code.current.v && Date.now() - code.current.at < CODE_MS;
    const c = typed ?? (fresh ? code.current.v : "");
    if (!c) { setAskFor({ id, copy }); setCodeIn(""); return; }
    try {
      const j = await call("reveal", { id, code: c });
      code.current = { v: c, at: Date.now() };
      setAskFor(null);
      setErr("");
      if (copy) {
        await navigator.clipboard.writeText(j.secret);
        setShown((s) => ({ ...s, [id]: "Copied" }));
        setTimeout(() => navigator.clipboard.writeText("").catch(() => {}), SHOW_MS);
      } else setShown((s) => ({ ...s, [id]: j.secret }));
      setTimeout(() => setShown((s) => { const n = { ...s }; delete n[id]; return n; }), copy ? 2000 : SHOW_MS);
    } catch (e) {
      code.current = { v: "", at: 0 };
      setErr(e.message);
      if (e.lockedUntil) setLockedUntil(e.lockedUntil);
      setAskFor(e.lockedUntil ? null : { id, copy });
      setCodeIn("");
    }
  };

  const setVaultCode = async () => {
    try { await call("setcode", { code: newCode }); setHasCode(true); setNewCode(""); setErr(""); } catch (e) { setErr(e.message); }
  };

  const changeSecret = async (it) => {
    try { await call("save", { item: { ...it, secret: secretIn } }); setItems((l) => l.map((x) => (x.id === it.id ? { ...x, hasSecret: true } : x))); } catch (e) { setErr(e.message); }
    setSecretFor(null);
    setSecretIn("");
  };

  // The spreadsheet: read here, mapped column by column, then sent once to be locked and saved.
  const pickFile = async (file) => {
    if (!file) return;
    try {
      const sheets = (await readXlsx(file)).filter((s) => s.rows.some((r) => r.some((c) => String(c).trim())));
      if (!sheets.length) throw new Error("The file has no filled sheets");
      setImp({ sheets, sheet: 0, headRow: 0, map: sheets[0].rows[0].map(guess) });
    } catch (e) { setErr(e.message || "Could not read the file"); }
  };
  const impRows = (st) => {
    if (!st) return [];
    const rows = st.sheets[st.sheet].rows;
    const heads = rows[st.headRow] || [];
    return rows.slice(st.headRow + 1).map((r) => {
      const o = { service: [], url: [], username: [], site: [], note: [], locked: [] };
      heads.forEach((h, ci) => {
        const val = String(r[ci] ?? "").trim();
        const t = st.map[ci] || "locked";
        if (val && t !== "skip") o[t].push([h, val]);
      });
      const lockedText = o.locked.length === 1 ? o.locked[0][1] : o.locked.map(([h, v]) => `${h || "Value"}: ${v}`).join("\n");
      const join = (k) => o[k].map(([, v]) => v).join(" / ");
      return { service: join("service"), url: join("url"), username: join("username"), site: join("site"), note: join("note"), secret: lockedText };
    }).filter((r) => r.service || r.username || r.secret);
  };
  const doImport = async () => {
    setBusy(true);
    try {
      const j = await call("import", { rows: impRows(imp) });
      setItems(j.items);
      setImp(null);
      setErr("");
      alert(`${j.added} logins imported and locked. You can now delete the spreadsheet.`);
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

  return (
    <div className="space-y-3">
      {err && <p className="text-[11px] font-bold text-[#C1440E]">{err}</p>}
      {lockedUntil > Date.now() && <p className="text-[11px] font-bold text-[#C1440E]">Locked until {new Date(lockedUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} after too many wrong vault codes.</p>}

      {!hasCode && (
        <div className="border border-black">
          {bar("Set your vault code")}
          <div className="flex items-center gap-2 px-2 py-1">
            <span className="text-[11px] text-neutral-900">A second lock, asked before any password is shown. At least 6 characters, not your sign-in password.</span>
            <input type="password" value={newCode} onChange={(e) => setNewCode(e.target.value)} className="h-[17px] w-40 border border-neutral-400 px-1 text-[11px] outline-none" />
            <button onClick={setVaultCode} className="text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]">Set</button>
          </div>
        </div>
      )}

      {imp && (() => {
        const st = imp;
        const rows = st.sheets[st.sheet].rows;
        const heads = rows[st.headRow] || [];
        const preview = impRows(st);
        return (
          <div className="border border-black">
            {bar("Import from spreadsheet", <button onClick={() => setImp(null)} title="Close" className="text-neutral-900 hover:text-[#C1440E]"><X size={12} /></button>)}
            <div className="flex flex-wrap items-center gap-3 border-b border-black px-2 py-1 text-[11px] text-neutral-900">
              <label className="flex items-center gap-1">Sheet
                <select value={st.sheet} onChange={(e) => { const s = Number(e.target.value); setImp({ ...st, sheet: s, headRow: 0, map: (st.sheets[s].rows[0] || []).map(guess) }); }} className="border border-neutral-400 text-[11px]">
                  {st.sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-1">Headings on row
                <select value={st.headRow} onChange={(e) => { const h = Number(e.target.value); setImp({ ...st, headRow: h, map: (rows[h] || []).map(guess) }); }} className="border border-neutral-400 text-[11px]">
                  {rows.slice(0, 10).map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
                </select>
              </label>
              <span className="text-neutral-600">Locked columns are joined and locked together. Passwords show as dots here.</span>
            </div>
            <div className="grid border-b border-black" style={{ gridTemplateColumns: `repeat(${Math.max(1, heads.length)}, minmax(0, 1fr))` }}>
              {heads.map((h, ci) => (
                <div key={ci} className={`min-w-0 px-1.5 py-0.5 ${ci ? "border-l border-neutral-400" : ""}`} style={{ backgroundColor: HEADER_BG }}>
                  <div className="truncate text-[11px] font-bold text-neutral-900" title={h}>{h || `Column ${ci + 1}`}</div>
                  <select value={st.map[ci] || "locked"} onChange={(e) => { const m = st.map.slice(); m[ci] = e.target.value; setImp({ ...st, map: m }); }} className="w-full border border-neutral-400 text-[11px]">
                    {TARGETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <div className="px-2 py-1 text-[11px] text-neutral-900">
              <b>{preview.length}</b> logins found. First few:
              {preview.slice(0, 5).map((r, i) => (
                <div key={i} className="truncate">{r.service || "–"} · {r.username || "–"} · {r.secret ? "••••••" : "no password"}{r.site ? ` · ${r.site}` : ""}</div>
              ))}
            </div>
            <div className="border-t border-black px-2 py-1">
              <button disabled={busy || !preview.length} onClick={doImport} className="text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57] disabled:opacity-40">
                {busy ? "Importing…" : `Import ${preview.length} logins`}
              </button>
            </div>
          </div>
        );
      })()}

      <div className="border border-black">
        {bar(
          "Logins",
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <Search size={11} className="text-neutral-900" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-[15px] w-32 bg-transparent text-[11px] text-neutral-900 outline-none placeholder:text-neutral-600" />
            </span>
            <label className="flex cursor-pointer items-center gap-1 text-[11px] font-bold text-neutral-900 hover:text-[#9c7c33]">
              <Upload size={11} /> Import
              <input type="file" accept=".xlsx" className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </span>
        )}
        <div className="grid grid-cols-[1.2fr_1.4fr_1.4fr_0.7fr_1.2fr_1.6fr] border-b border-black" style={{ backgroundColor: HEADER_BG }}>
          {["Service", "Username", "Password", "Site", "Address", "Note"].map((h, i) => (
            <span key={h} className={`flex h-[20px] items-center px-2 ${head} ${i ? "border-l border-black" : ""}`}>{h}</span>
          ))}
        </div>
        {items === null && <p className="px-2 py-1 text-[11px] text-neutral-600">Loading…</p>}
        {list.map((it) => (
          <div key={it.id} className="grid grid-cols-[1.2fr_1.4fr_1.4fr_0.7fr_1.2fr_1.6fr] border-b border-black last:border-b-0">
            {["service", "username"].map((f, i) => (
              <span key={f} className={`min-w-0 px-2 py-[3px] ${i ? "border-l border-black" : ""}`}>
                <input defaultValue={it[f]} onBlur={(e) => e.target.value !== it[f] && saveItem(it, { [f]: e.target.value })} className={inputCls} />
              </span>
            ))}
            <span className="flex min-w-0 items-center gap-1.5 border-l border-black px-2 py-[3px]">
              {secretFor === it.id ? (
                <>
                  <input autoFocus type="password" value={secretIn} onChange={(e) => setSecretIn(e.target.value)} onKeyDown={(e) => e.key === "Enter" && changeSecret(it)} placeholder="New password" className={inputCls} />
                  <button onClick={() => changeSecret(it)} className="text-[11px] font-bold text-[#0f766e]">Save</button>
                  <button onClick={() => { setSecretFor(null); setSecretIn(""); }} className="text-neutral-900"><X size={11} /></button>
                </>
              ) : askFor?.id === it.id ? (
                <>
                  <input autoFocus type="password" value={codeIn} onChange={(e) => setCodeIn(e.target.value)} onKeyDown={(e) => e.key === "Enter" && reveal(it.id, askFor.copy, codeIn)} placeholder="Vault code" className={inputCls} />
                  <button onClick={() => reveal(it.id, askFor.copy, codeIn)} className="text-[11px] font-bold text-[#0f766e]">OK</button>
                  <button onClick={() => setAskFor(null)} className="text-neutral-900"><X size={11} /></button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-all text-[11px] leading-[15px] text-neutral-900">{shown[it.id] ?? (it.hasSecret ? "••••••••" : "")}</span>
                  {it.hasSecret && (
                    <>
                      <button onClick={() => reveal(it.id, false)} title="Show for 30 seconds" className="text-neutral-900 hover:text-[#9c7c33]"><Eye size={11} /></button>
                      <button onClick={() => reveal(it.id, true)} title="Copy (clears after 30 seconds)" className="text-neutral-900 hover:text-[#9c7c33]"><Copy size={11} /></button>
                    </>
                  )}
                  <button onClick={() => { setSecretFor(it.id); setSecretIn(""); }} title={it.hasSecret ? "Change the password" : "Add a password"} className="text-[10px] text-neutral-600 underline underline-offset-2 hover:text-neutral-900">{it.hasSecret ? "Change" : "Add"}</button>
                </>
              )}
            </span>
            {["site", "url", "note"].map((f) => (
              <span key={f} className="min-w-0 border-l border-black px-2 py-[3px]">
                <input defaultValue={it[f]} onBlur={(e) => e.target.value !== it[f] && saveItem(it, { [f]: e.target.value })} className={inputCls} />
              </span>
            ))}
          </div>
        ))}
        <button onClick={addItem} className="flex h-[21px] w-full items-center border-t border-black px-2 text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]">Add</button>
      </div>
    </div>
  );
}
