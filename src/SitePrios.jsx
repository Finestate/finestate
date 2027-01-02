import { useEffect, useRef, useState } from "react";
import { ChevronsLeft, ChevronsRight, List } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";

// Admin > AI guides > Site building prios: one table, a section per site, each a single
// cell to type in with its own editing bar. Kept in Supabase, never in this public repo.
const DOC_ID = "site_prios";
const SITES = [["finestate", "Finestate"], ["silx", "Silx"], ["says", "Says Media"], ["servefast", "Servefast"]];
const SUB_BG = "#FFE4B3";
const INK_RED = "#B01E2F";
const INK_BLACK = "#171717";

// Saves go one after another, and the page reads only once the last one is in, so leaving
// the tab and coming straight back never shows an older copy.
let lastWrite = Promise.resolve();
const write = (data) => {
  lastWrite = lastWrite.then(() => supabase.from("admin_docs").upsert({ id: DOC_ID, data, updated_at: new Date().toISOString() }))
    .then(({ error }) => (error ? error.message : ""), (e) => e?.message || "No connection");
  return lastWrite;
};

const btn = "flex h-[17px] w-[17px] items-center justify-center text-neutral-900 hover:bg-black/10";
const keep = (e) => e.preventDefault(); // the highlighted words stay highlighted

function Section({ name, html, onChange, last }) {
  const ref = useRef(null);
  // Filled once, then left alone, so the caret never jumps while typing.
  useEffect(() => { if (ref.current) ref.current.innerHTML = html || ""; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (cmd, arg) => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false, arg);
    onChange(el.innerHTML);
  };
  return (
    <>
      <div className="flex h-[21px] items-center border-b border-black px-1.5" style={{ backgroundColor: SUB_BG }}>
        <span className="w-[90px] shrink-0 text-[11px] font-bold uppercase leading-[15px] text-neutral-900">{name}</span>
        <div className="flex items-center gap-1">
          <button onMouseDown={keep} onClick={() => run("bold")} title="Bold the highlighted words" className={`${btn} text-[13px] font-black leading-none`}>B</button>
          <button onMouseDown={keep} onClick={() => run("foreColor", INK_RED)} title="Turn the highlighted words red" className={btn}><span className="block h-[11px] w-[11px]" style={{ backgroundColor: INK_RED }} /></button>
          <button onMouseDown={keep} onClick={() => run("foreColor", INK_BLACK)} title="Turn the highlighted words black" className={btn}><span className="block h-[11px] w-[11px]" style={{ backgroundColor: INK_BLACK }} /></button>
          <button onMouseDown={keep} onClick={() => run("insertUnorderedList")} title="Bullet the selected lines" className={btn}><List size={13} strokeWidth={2.75} /></button>
          <button onMouseDown={keep} onClick={() => run("outdent")} title="Decrease indent" className={btn}><ChevronsLeft size={13} strokeWidth={2.75} /></button>
          <button onMouseDown={keep} onClick={() => run("indent")} title="Increase indent" className={btn}><ChevronsRight size={13} strokeWidth={2.75} /></button>
        </div>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={`${name} prios`}
        // Pasting brings the words only, never their look.
        onPaste={(e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); }}
        onInput={(e) => onChange(e.currentTarget.innerHTML)}
        className={`rich-line min-h-[47px] w-full whitespace-pre-wrap px-1.5 py-[1px] text-[11px] leading-[15px] text-neutral-900 outline-none [overflow-wrap:anywhere] ${last ? "" : "border-b border-black"}`}
      />
    </>
  );
}

export default function SitePrios({ barBg }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const now = useRef({});
  const timer = useRef(null);
  const alive = useRef(true);

  const flush = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    write({ ...now.current }).then((m) => { if (alive.current) setErr(m ? `Not saved: ${m}` : ""); });
  };
  const change = (k, html) => {
    now.current = { ...now.current, [k]: html };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };

  // Nothing can be typed until the saved copy is in, so it can never be written over.
  useEffect(() => {
    alive.current = true;
    lastWrite.then(() => supabase.from("admin_docs").select("data").eq("id", DOC_ID).maybeSingle())
      .then(({ data: row, error }) => {
        if (!alive.current) return;
        if (error) { setErr(`Could not load: ${error.message}`); return; }
        now.current = row?.data || {};
        setData(now.current);
      })
      .catch((e) => { if (alive.current) setErr(`Could not load: ${e.message}`); });
    const hide = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); flush(); alive.current = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const line = "px-1.5 py-[1px] text-[11px] leading-[15px]";
  return (
    <div className="w-full">
      <div className="flex items-center border-b border-black px-1.5 py-[1px]" style={{ backgroundColor: barBg }}>
        <span className="text-[11px] font-bold uppercase leading-[15px] text-neutral-900">Site building prios</span>
      </div>
      {err && <div className={`${line} ${data ? "border-b border-black" : ""} text-[#C1440E]`}>{err}</div>}
      {!data && !err && <div className={`${line} text-neutral-900`}>Loading…</div>}
      {data && SITES.map(([k, name], i) => (
        <Section key={k} name={name} html={data[k]} onChange={(h) => change(k, h)} last={i === SITES.length - 1} />
      ))}
    </div>
  );
}
