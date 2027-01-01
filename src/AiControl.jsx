import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";
import AiUpdates from "./AiUpdates.jsx";

// Admin > AI guides > AI control: every prompt, skill and automation used with Claude, one row each,
// so they live in one place instead of being retyped. Kept in Supabase, never in this
// public repo, since the prompts name private folders and clients.
const DOC_ID = "ai_prompts";
const AREAS = ["Personal", "Silx", "Says Media", "Servefast"];
const BAR_BG = "#F2C46D";
const SUB_BG = "#FFE4B3"; // the second row, same band colour as AI updates
const head = "flex items-center border-r border-black px-1.5 py-[1px] text-[11px] font-bold uppercase leading-[15px] text-neutral-900";
const cell = "border-r border-black px-1.5 py-[1px]";
// Name and where it runs side by side, then the details (what it does, then the prompt as bullets), then Start.
const cols = "minmax(0,1fr) minmax(0,1.5fr) minmax(0,3.5fr) 100px 100px";

// Admin > AI guides: two tabs, AI updates first, then AI control. The open tab is remembered.
const TABS = [["updates", "AI updates"], ["control", "AI control"]];
export default function AiGuides() {
  const [tab, setTabRaw] = useState(() => { try { return localStorage.getItem("finestate.aiguides.tab") || "updates"; } catch { return "updates"; } });
  const setTab = (t) => { setTabRaw(t); try { localStorage.setItem("finestate.aiguides.tab", t); } catch {} };
  return (
    <div className="w-full">
      <div className="mb-2 flex gap-1.5">
        {TABS.map(([id, name]) => (
          <button key={id} onClick={() => setTab(id)} className="flex h-[21px] w-[170px] items-center justify-center border border-black px-2 text-[11px] font-bold uppercase leading-[15px] text-neutral-900" style={{ backgroundColor: tab === id ? BAR_BG : "#fff" }}>{name}</button>
        ))}
      </div>
      <div className="w-full border border-black bg-white">
        {tab === "updates" ? <AiUpdates barBg={BAR_BG} /> : (<>
          <div className="flex items-center border-b border-black px-1.5 py-[1px]" style={{ backgroundColor: BAR_BG }}>
            <span className="text-[11px] font-bold uppercase leading-[15px] text-neutral-900">AI control</span>
          </div>
          <AiControl />
        </>)}
      </div>
    </div>
  );
}

// A small framed dropdown: the box shows the choice, a click opens a tight list under it.
function AreaPick({ value, onPick }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const shut = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", shut);
    return () => document.removeEventListener("mousedown", shut);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className="flex h-[15px] w-full items-center justify-between border border-black bg-white px-1 text-[11px] leading-[13px] text-neutral-900">
        <span className="truncate">{value || "Select"}</span>
        <ChevronDown size={10} strokeWidth={2.5} className="shrink-0" />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-[14px] z-20 border border-black bg-white">
          {["", ...AREAS].map((x) => (
            <button key={x || "none"} onClick={() => { onPick(x); setOpen(false); }} className={`block w-full px-1 text-left text-[11px] leading-[15px] text-neutral-900 hover:bg-[#FFE4B3] ${x === value ? "font-bold" : ""}`}>
              {x || "Select"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AiControl() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(null);
  // Nothing here runs by itself. COPY puts the whole workflow on the clipboard, to paste into
  // Claude Code when the month is ready; Claude then confirms and waits for the go.
  // The one thing filled in here: which part of life the workflow belongs to. Saved straight away.
  const setArea = (id, area) => {
    const next = rows.map((x) => (x.id === id ? { ...x, area } : x));
    setRows(next);
    supabase.from("admin_docs").upsert({ id: DOC_ID, data: { rows: next }, updated_at: new Date().toISOString() })
      .then(({ error }) => setErr(error ? error.message : ""));
  };
  const copy = (r) => {
    const text = `${r.name}\n\n${[r.what, ...bullets(r.prompt)].filter(Boolean).map((x) => `- ${x}`).join("\n")}\n\nDo not start yet. First give me a full summary of what you will do, step by step, with the exact folder and files it will touch, then wait for me to say go.`;
    navigator.clipboard.writeText(text).then(() => { setCopied(r.id); setTimeout(() => setCopied(null), 1500); });
  };

  useEffect(() => {
    supabase.from("admin_docs").select("data").eq("id", DOC_ID).maybeSingle()
      .then(({ data, error }) => { if (error) setErr(error.message); setRows(data?.data?.rows || []); });
  }, []);

  // The prompt shown as bullets: one per line, any "1." numbering taken off.
  const bullets = (t) => String(t || "").split(/\n+/).map((x) => x.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim()).filter(Boolean);

  return (
    <div className="w-full">
      <div className="grid border-b border-black" style={{ gridTemplateColumns: cols, backgroundColor: SUB_BG }}>
        <span className={head}>Name</span>
        <span className={head}>Mechanics</span>
        <span className={head}>Details</span>
        <span className={head}>Supporting</span>
        <span className={`${head} border-r-0`}>Start</span>
      </div>
      {err && <div className="px-1.5 py-[1px] text-[11px] leading-[15px] text-[#C1440E]">{err}</div>}
      {rows === null && <div className="px-1.5 py-[1px] text-[11px] leading-[15px] text-neutral-900">Loading…</div>}
      {rows && !rows.length && <div className="px-1.5 py-[1px] text-[11px] leading-[15px] text-neutral-900">Nothing here yet.</div>}
      {/* Read only: rows are set up together in chat and written in by Claude. The last row
          has no line of its own, so the table's frame is the only line at the foot. */}
      {/* Grouped by area in the dropdown's order (none picked yet goes last), A to Z by name inside each. */}
      {[...(rows || [])].sort((x, y) => {
        const ax = AREAS.indexOf(x.area), ay = AREAS.indexOf(y.area);
        return (ax < 0 ? 99 : ax) - (ay < 0 ? 99 : ay) || String(x.name || "").localeCompare(String(y.name || ""));
      }).map((r, i) => (
        <div key={r.id} className={`grid text-[11px] leading-[15px] text-neutral-900 ${i < rows.length - 1 ? "border-b border-black" : ""}`} style={{ gridTemplateColumns: cols }}>
          <div className={`${cell} font-semibold`}>{r.name}</div>
          {/* How it works under the hood, as bullets: what Claude takes control of and how. */}
          <ul className="list-disc border-r border-black py-[1px] pl-5 pr-1.5 [overflow-wrap:anywhere]">
            {(r.mech?.length ? r.mech : [r.where]).filter(Boolean).map((x, k) => <li key={k}>{/[.!?:]$/.test(x) ? x : `${x}.`}</li>)}
          </ul>
          <ul className="list-disc border-r border-black py-[1px] pl-5 pr-1.5 [overflow-wrap:anywhere]">
            {/* The short steps show here; COPY still hands Claude the full prompt. */}
            {(r.steps?.length ? r.steps : [r.what, ...bullets(r.prompt)]).filter(Boolean).map((x, k) => <li key={k}>{/[.!?:]$/.test(x) ? x : `${x}.`}</li>)}
          </ul>
          <div className={cell}>
            <AreaPick value={r.area || ""} onPick={(v) => setArea(r.id, v)} />
          </div>
          <div className="flex justify-center py-[3px]">
            <button onClick={() => copy(r)} title="Copy this to paste into Claude when you are ready" className="flex text-[#0f766e] hover:opacity-70">
              {copied === r.id ? <Check size={12} strokeWidth={3} /> : <Copy size={12} strokeWidth={2.5} />}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
