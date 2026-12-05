import { useEffect, useRef, useState } from "react";
import { GripVertical, Trash2 } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";

// Tax planning: a numbered list of steps, then the assets tax strategy in one cell.
// Saved in Supabase admin_docs, never in the code.
const DOC_ID = "tax-planning";
const BAR_BG = "#F2C46D"; // the same gold title bar as the Site costs tables
const head = "text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900";
const txt = "text-[11px] leading-[15px] text-neutral-900";
const newId = () => Math.random().toString(36).slice(2, 10);

// A box that grows with its text, so a long step wraps instead of scrolling sideways.
function Grow({ value, onChange, minRows = 1 }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }
  }, [value]);
  return (
    <textarea
      ref={ref}
      value={value}
      rows={minRows}
      onChange={(e) => onChange(e.target.value)}
      className={`block w-full resize-none bg-transparent outline-none ${txt}`}
    />
  );
}

export default function TaxPlanning() {
  const [doc, setDoc] = useState({ steps: [], strategy: "" });
  const [ready, setReady] = useState(false);
  const [confirm, setConfirm] = useState(null); // the step waiting on Delete or Cancel
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const timer = useRef(null);

  useEffect(() => {
    supabase.from("admin_docs").select("data").eq("id", DOC_ID).maybeSingle().then(({ data }) => {
      const d = data?.data || {};
      setDoc({ steps: Array.isArray(d.steps) ? d.steps : [], strategy: d.strategy || "" });
      setReady(true);
    });
  }, []);

  // Saved a moment after the last change.
  const save = (next) => {
    setDoc(next);
    if (!ready) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      supabase.from("admin_docs").upsert({ id: DOC_ID, data: next, updated_at: new Date().toISOString() }).then(() => {});
    }, 400);
  };
  const setSteps = (steps) => save({ ...doc, steps });

  const moveTo = (from, to) => {
    if (from == null || to == null || from === to) return;
    const list = [...doc.steps];
    const [it] = list.splice(from, 1);
    list.splice(to > from ? to - 1 : to, 0, it);
    setSteps(list);
  };

  const bar = (title) => (
    <div className="flex h-[21px] items-center border-b border-black pl-2" style={{ backgroundColor: BAR_BG }}>
      <span className={head}>{title}</span>
    </div>
  );

  if (!ready) return null;

  return (
    <div className="flex w-full min-w-[560px] flex-col gap-3">
      {/* Steps: numbered lines, added one at a time, moved by the grip, binned with a warning. */}
      <div className="border border-black bg-white shadow-sm">
        {bar("Steps")}
        {doc.steps.map((s, i) => (
          <div
            key={s.id}
            onDragOver={(e) => { if (drag == null) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setOver(e.clientY < r.top + r.height / 2 ? i : i + 1); }}
            onDrop={() => { moveTo(drag, over); setDrag(null); setOver(null); }}
            className={`relative flex items-stretch ${i ? "border-t border-black" : ""}`}
          >
            {over === i && drag != null && <div className="absolute inset-x-0 top-0 h-[2px] bg-[#0f766e]" />}
            {over === i + 1 && drag != null && i === doc.steps.length - 1 && <div className="absolute inset-x-0 bottom-0 h-[2px] bg-[#0f766e]" />}
            <span className={`w-8 shrink-0 px-2 pt-[3px] pb-[2px] text-right font-bold ${txt}`}>{i + 1}.</span>
            <div className="min-w-0 flex-1 border-l border-black px-2 pt-[3px] pb-[2px]">
              <Grow value={s.text || ""} onChange={(t) => setSteps(doc.steps.map((x) => (x.id === s.id ? { ...x, text: t } : x)))} />
            </div>
            <span className="flex shrink-0 items-start gap-2 border-l border-black px-2 pt-[5px] pb-[4px]">
              <span
                draggable
                onDragStart={() => setDrag(i)}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                title="Drag to move"
                className="cursor-grab text-neutral-900"
              >
                <GripVertical size={11} />
              </span>
              <button onClick={() => setConfirm(s.id)} title="Remove" className="text-neutral-900 hover:text-[#C1440E]">
                <Trash2 size={11} />
              </button>
            </span>
          </div>
        ))}
        <button
          onClick={() => setSteps([...doc.steps, { id: newId(), text: "" }])}
          className={`flex h-[21px] w-full items-center px-2 text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57] ${doc.steps.length ? "border-t border-black" : ""}`}
        >
          Add
        </button>
      </div>

      {/* Assets tax strategy: one cell for now. */}
      <div className="border border-black bg-white shadow-sm">
        {bar("Assets tax strategy")}
        <div className="px-2 pt-[3px] pb-[2px]">
          <Grow value={doc.strategy} onChange={(t) => save({ ...doc, strategy: t })} />
        </div>
      </div>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setConfirm(null)}>
          <div className="w-full max-w-sm border-[5px] bg-white p-6 text-center shadow-2xl" style={{ borderColor: "#C1440E" }} onClick={(e) => e.stopPropagation()}>
            <p className="text-[14px] font-bold uppercase tracking-[0.06em] text-neutral-900">Delete this step?</p>
            <div className="mt-5 flex justify-center gap-3 text-[12px] font-bold uppercase tracking-wide">
              <button
                onClick={() => { setSteps(doc.steps.filter((x) => x.id !== confirm)); setConfirm(null); }}
                className="border-2 px-5 py-1.5 text-white transition-opacity hover:opacity-80"
                style={{ backgroundColor: "#C1440E", borderColor: "#C1440E" }}
              >
                Delete
              </button>
              <button onClick={() => setConfirm(null)} className="border-2 px-5 py-1.5 transition-opacity hover:opacity-70" style={{ borderColor: "#C1440E", color: "#C1440E" }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
