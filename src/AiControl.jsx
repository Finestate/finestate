import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";
import AiUpdates from "./AiUpdates.jsx";

// Admin > AI guides > AI control: every prompt, skill and automation used with Claude, one row each,
// so they live in one place instead of being retyped. Kept in Supabase, never in this
// public repo, since the prompts name private folders and clients.
const DOC_ID = "ai_prompts";
const BAR_BG = "#F2C46D";
const SUB_BG = "#FFE4B3"; // the second row, same band colour as AI updates
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const day = (t) => { if (!t) return ""; const d = new Date(t); return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const head = "flex items-center border-r border-black px-1.5 py-[1px] text-[11px] font-bold uppercase leading-[15px] text-neutral-900";
const cell = "border-r border-black px-1.5 py-[1px]";
const cols = "170px 220px 110px minmax(0,1fr) 90px 40px";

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

function AiControl() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(null);

  useEffect(() => {
    supabase.from("admin_docs").select("data").eq("id", DOC_ID).maybeSingle()
      .then(({ data, error }) => { if (error) setErr(error.message); setRows(data?.data?.rows || []); });
  }, []);

  const copy = (r) => navigator.clipboard.writeText(r.prompt || "").then(() => { setCopied(r.id); setTimeout(() => setCopied(null), 1200); });

  return (
    <div className="w-full">
      <div className="w-full">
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
        {rows && !rows.length && <div className="px-1.5 py-[1px] text-[11px] leading-[15px] text-neutral-900">Nothing here yet.</div>}
        {/* Read only: rows are set up together in chat and written in by Claude. */}
        {(rows || []).map((r) => (
          <div key={r.id} className="grid border-b border-black text-[11px] leading-[15px] text-neutral-900" style={{ gridTemplateColumns: cols }}>
            <div className={`${cell} font-semibold`}>{r.name}</div>
            <div className={cell}>{r.what}</div>
            <div className={cell}>{r.where}</div>
            <div className={`${cell} whitespace-pre-wrap break-words`}>{r.prompt}</div>
            <div className={cell}>{day(r.at)}</div>
            <div className="flex items-start justify-center py-[3px]">
              <button onClick={() => copy(r)} title="Copy the prompt" className="text-[#9c7c33] hover:text-[#6f5620]">
                {copied === r.id ? <Check size={11} strokeWidth={3} className="text-[#0f766e]" /> : <Copy size={11} />}
              </button>
            </div>
          </div>
        ))}
      </div>

    </div>
  );
}
