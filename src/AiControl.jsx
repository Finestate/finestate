import { useEffect, useRef, useState } from "react";
import { Check, Copy, Plus, Trash2 } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";

// Admin > AI prompts: every prompt, skill and automation used with Claude, one row each,
// so they live in one place instead of being retyped. Kept in Supabase, never in this
// public repo, since the prompts name private folders and clients.
const DOC_ID = "ai_prompts";
const BAR_BG = "#F2C46D";
const SUB_BG = "#FFF4DE";
const ORANGE = "#C1440E";
const WHERE = ["Claude Code", "Scheduled task", "The site"];
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const day = (t) => { if (!t) return ""; const d = new Date(t); return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const head = "flex items-center border-r border-black px-1.5 py-[1px] text-[11px] font-bold uppercase leading-[15px] text-neutral-900";
const cell = "border-r border-black px-1.5 py-[1px]";
const cols = "170px 220px 110px minmax(0,1fr) 90px 40px";
const newId = () => Math.random().toString(36).slice(2, 10);

// A text box that grows with what is written, so a long prompt shows whole.
function Grow({ value, onChange, placeholder, className = "" }) {
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; if (el) { el.style.height = "0"; el.style.height = `${el.scrollHeight}px`; } }, [value]);
  return <textarea ref={ref} rows={1} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`block w-full resize-none overflow-hidden bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none placeholder:text-[#B59A5B] ${className}`} />;
}

export default function AiControl() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const timer = useRef(null);

  useEffect(() => {
    supabase.from("admin_docs").select("data").eq("id", DOC_ID).maybeSingle()
      .then(({ data, error }) => { if (error) setErr(error.message); setRows(data?.data?.rows || []); });
  }, []);

  // Every change is kept, a moment after typing stops.
  const save = (next) => {
    setRows(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      supabase.from("admin_docs").upsert({ id: DOC_ID, data: { rows: next }, updated_at: new Date().toISOString() })
        .then(({ error }) => setErr(error ? error.message : ""));
    }, 600);
  };
  // A change to a row stamps it with today as its last update.
  const patch = (id, f) => save(rows.map((r) => (r.id === id ? { ...r, ...f, at: Date.now() } : r)));
  const copy = (r) => navigator.clipboard.writeText(r.prompt || "").then(() => { setCopied(r.id); setTimeout(() => setCopied(null), 1200); });

  return (
    <div className="w-full">
      <div className="w-full border border-black bg-white">
        <div className="flex items-center border-b border-black px-1.5 py-[1px]" style={{ backgroundColor: BAR_BG }}>
          <span className="text-[11px] font-bold uppercase leading-[15px] text-neutral-900">AI prompts</span>
        </div>
        <div className="grid border-b border-black" style={{ gridTemplateColumns: cols, backgroundColor: SUB_BG }}>
          <span className={head}>Name</span>
          <span className={head}>What it does</span>
          <span className={head}>Where it runs</span>
          <span className={head}>Prompt</span>
          <span className={head}>Last updated</span>
          <span />
        </div>
        {err && <div className="px-1.5 py-[1px] text-[11px] leading-[15px] text-red-700">{err}</div>}
        {rows === null && <div className="px-1.5 py-[1px] text-[11px] leading-[15px] text-neutral-900">Loading…</div>}
        {(rows || []).map((r) => (
          <div key={r.id} className="grid border-b border-black" style={{ gridTemplateColumns: cols }}>
            <div className={cell}><Grow value={r.name || ""} onChange={(v) => patch(r.id, { name: v.replace(/\n/g, " ") })} placeholder="Name" className="font-semibold" /></div>
            <div className={cell}><Grow value={r.what || ""} onChange={(v) => patch(r.id, { what: v })} placeholder="What it does" /></div>
            <div className={cell}>
              <select value={r.where || ""} onChange={(e) => patch(r.id, { where: e.target.value })} className="w-full bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none">
                <option value="">Pick…</option>
                {WHERE.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </div>
            <div className={cell}><Grow value={r.prompt || ""} onChange={(v) => patch(r.id, { prompt: v })} placeholder="The prompt text" className="whitespace-pre-wrap" /></div>
            <div className={`${cell} text-[11px] leading-[15px] text-neutral-900`}>{day(r.at)}</div>
            <div className="flex items-start justify-center gap-1.5 py-[3px]">
              <button onClick={() => copy(r)} title="Copy the prompt" className="text-[#9c7c33] hover:text-[#6f5620]">
                {copied === r.id ? <Check size={11} strokeWidth={3} className="text-[#0f766e]" /> : <Copy size={11} />}
              </button>
              <button onClick={() => setConfirm({ id: r.id, question: `Delete ${r.name || "this row"}?` })} title="Delete this row" className="text-[#9c7c33] hover:text-[#6f5620]">
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        ))}
        {rows && (
          <button onClick={() => save([...rows, { id: newId(), name: "", what: "", where: "", prompt: "", at: Date.now() }])} className="flex w-full items-center gap-1 px-1.5 py-[1px] text-[11px] font-semibold leading-[15px] text-[#0f766e] hover:bg-[#F0FAF8]">
            <Plus size={11} strokeWidth={3} />Add
          </button>
        )}
      </div>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setConfirm(null)}>
          <div className="w-full max-w-sm border-[5px] bg-white p-6 text-center shadow-2xl" style={{ borderColor: ORANGE }} onClick={(e) => e.stopPropagation()}>
            <p className="text-[14px] font-bold uppercase tracking-[0.06em] text-neutral-900 [overflow-wrap:anywhere]">{confirm.question}</p>
            <div className="mt-5 flex justify-center gap-3 text-[12px] font-bold uppercase tracking-wide">
              <button onClick={() => { save(rows.filter((x) => x.id !== confirm.id)); setConfirm(null); }} className="border-2 px-5 py-1.5 text-white hover:opacity-80" style={{ backgroundColor: ORANGE, borderColor: ORANGE }}>Delete</button>
              <button onClick={() => setConfirm(null)} className="border-2 px-5 py-1.5 hover:opacity-70" style={{ borderColor: ORANGE, color: ORANGE }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
