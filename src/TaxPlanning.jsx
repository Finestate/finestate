import { useEffect, useRef, useState } from "react";
import { ChevronDown, GripVertical, Trash2 } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";

// Tax planning: a numbered list of steps, then the assets tax strategy in one cell.
// Saved in Supabase admin_docs, never in the code.
const DOC_ID = "tax-planning";
const BAR_BG = "#F2C46D"; // the same gold title bar as the Site costs tables
const SUB_BG = "#FFE4B3"; // a lighter gold for the sub headers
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
  const [doc, setDoc] = useState({ steps: [], strategy: "", strat: [] });
  const [ready, setReady] = useState(false);
  const [confirm, setConfirm] = useState(null); // { msg, run } waiting on Delete or Cancel
  const [drag, setDrag] = useState(null); // { key, from }
  const [over, setOver] = useState(null); // { key, at }
  const [addOpen, setAddOpen] = useState(null); // the list whose Add menu is open
  const timer = useRef(null);

  useEffect(() => {
    supabase.from("admin_docs").select("data").eq("id", DOC_ID).maybeSingle().then(({ data }) => {
      const d = data?.data || {};
      // The strategy: sub headers and rows in one list. Its first single cell becomes its first row.
      const strat = Array.isArray(d.strat) ? d.strat : d.strategy ? [{ id: newId(), kind: "row", text: d.strategy }] : [];
      // Tables, each a title with sub headers and rows. The first is the old Assets tax strategy.
      const tables = Array.isArray(d.tables) ? d.tables : [{ id: newId(), title: d.title ?? "ASSETS TAX STRATEGY", items: strat }];
      setDoc({ ...d, steps: Array.isArray(d.steps) ? d.steps : [], strategy: d.strategy || "", strat, tables });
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

  const moved = (list, from, to) => {
    if (from == null || to == null || from === to) return list;
    const out = [...list];
    const [it] = out.splice(from, 1);
    out.splice(to > from ? to - 1 : to, 0, it);
    return out;
  };
  const setTables = (tables) => save({ ...doc, tables });
  const editTable = (id, fn) => setTables(doc.tables.map((t) => (t.id === id ? fn(t) : t)));

  // Rows of one list: numbered or not, each moved by its grip and binned with a warning.
  // Rows only move inside their own list.
  // With `menu`, Add opens a choice of a sub header or a row; a sub header sits on a lighter gold.
  const rowList = (key, items, setItems, numbered, what, menu) => (
    <>
      {items.map((s, i) => (
        <div
          key={s.id}
          onDragOver={(e) => { if (drag?.key !== key) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setOver({ key, at: e.clientY < r.top + r.height / 2 ? i : i + 1 }); }}
          onDrop={() => { if (drag?.key === key && over?.key === key) setItems(moved(items, drag.from, over.at)); setDrag(null); setOver(null); }}
          className="relative flex items-stretch border-t border-black"
          style={s.kind === "sub" ? { backgroundColor: SUB_BG } : undefined}
        >
          {drag?.key === key && over?.key === key && over.at === i && <div className="absolute inset-x-0 top-0 h-[2px] bg-[#0f766e]" />}
          {drag?.key === key && over?.key === key && over.at === i + 1 && i === items.length - 1 && <div className="absolute inset-x-0 bottom-0 h-[2px] bg-[#0f766e]" />}
          {numbered && <span className={`w-8 shrink-0 border-r border-black px-2 pt-[3px] pb-[2px] text-right ${txt}`}>{i + 1}.</span>}
          <div className="min-w-0 flex-1 px-2 pt-[3px] pb-[2px]">
            {s.kind === "sub" ? (
              <input
                value={s.text || ""}
                onChange={(e) => setItems(items.map((x) => (x.id === s.id ? { ...x, text: e.target.value.toUpperCase() } : x)))}
                className={`block w-full bg-transparent uppercase outline-none ${head}`}
              />
            ) : (
              <Grow value={s.text || ""} onChange={(t) => setItems(items.map((x) => (x.id === s.id ? { ...x, text: t } : x)))} />
            )}
          </div>
          <span className="flex shrink-0 items-start gap-2 border-l border-black px-2 pt-[5px] pb-[4px]">
            <span
              draggable
              onDragStart={() => setDrag({ key, from: i })}
              onDragEnd={() => { setDrag(null); setOver(null); }}
              title="Drag to move"
              className="cursor-grab text-neutral-900"
            >
              <GripVertical size={11} />
            </span>
            <button onClick={() => setConfirm({ msg: `Delete this ${s.kind === "sub" ? "sub header" : what}?`, run: () => setItems(items.filter((x) => x.id !== s.id)) })} title="Remove" className="text-neutral-900 hover:text-[#C1440E]">
              <Trash2 size={11} />
            </button>
          </span>
        </div>
      ))}
      {menu ? (
        <div className="relative border-t border-black">
          <button onClick={() => setAddOpen(addOpen === key ? null : key)} className="flex h-[21px] items-center gap-0.5 px-2 text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]">
            Add <ChevronDown size={11} strokeWidth={3} className={`transition-transform ${addOpen === key ? "rotate-180" : ""}`} />
          </button>
          {addOpen === key && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setAddOpen(null)} />
              <div className="absolute left-2 top-full z-50 border border-black bg-white text-[11px] text-neutral-900 shadow">
                <button onClick={() => { setItems([...items, { id: newId(), kind: "row", text: "" }]); setAddOpen(null); }} className="block h-[21px] w-full whitespace-nowrap px-2 text-left hover:bg-[#FFE4B3]">
                  Row
                </button>
                <button onClick={() => { setItems([...items, { id: newId(), kind: "sub", text: "" }]); setAddOpen(null); }} className="block h-[21px] w-full whitespace-nowrap border-t border-black px-2 text-left hover:bg-[#FFE4B3]">
                  Sub header
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <button
          onClick={() => setItems([...items, { id: newId(), text: "" }])}
          className="flex h-[21px] w-full items-center border-t border-black px-2 text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]"
        >
          Add
        </button>
      )}
    </>
  );

  const bar = (title) => (
    <div className="flex h-[21px] items-center pl-2" style={{ backgroundColor: BAR_BG }}>
      <span className={head}>{title}</span>
    </div>
  );

  if (!ready) return null;

  return (
    <div className="flex w-full min-w-[560px] flex-col gap-3">
      {/* Steps: hidden for now; its lines stay saved. */}
      {false && <div className="border border-black bg-white shadow-sm">
        {bar("Steps")}
        {rowList("steps", doc.steps, setSteps, true, "step")}
      </div>}

      {/* Tables like Assets tax strategy: a title typed in place (always capitals), then sub headers
          and rows in one list, each moved and binned. Add table makes another. */}
      {(doc.tables || []).map((t, ti) => (
        <div
          key={t.id}
          onDragOver={(e) => { if (drag?.key !== "tables") return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setOver({ key: "tables", at: e.clientY < r.top + r.height / 2 ? ti : ti + 1 }); }}
          onDrop={() => { if (drag?.key === "tables" && over?.key === "tables") setTables(moved(doc.tables, drag.from, over.at)); setDrag(null); setOver(null); }}
          className="relative border border-black bg-white shadow-sm"
        >
          {drag?.key === "tables" && over?.key === "tables" && over.at === ti && <div className="absolute inset-x-0 -top-[7px] z-10 h-[2px] bg-[#0f766e]" />}
          {drag?.key === "tables" && over?.key === "tables" && over.at === ti + 1 && ti === doc.tables.length - 1 && <div className="absolute inset-x-0 -bottom-[7px] z-10 h-[2px] bg-[#0f766e]" />}
          <div className="flex h-[21px] items-center" style={{ backgroundColor: BAR_BG }}>
            <input
              value={t.title || ""}
              onChange={(e) => editTable(t.id, (x) => ({ ...x, title: e.target.value.toUpperCase() }))}
              className={`block min-w-0 flex-1 bg-transparent px-2 uppercase outline-none ${head}`}
            />
            {/* The grip moves the whole table up or down. */}
            <span
              draggable
              onDragStart={() => setDrag({ key: "tables", from: ti })}
              onDragEnd={() => { setDrag(null); setOver(null); }}
              title="Drag to move the table"
              className="shrink-0 cursor-grab text-neutral-900"
            >
              <GripVertical size={11} />
            </span>
            <button onClick={() => setConfirm({ msg: "Delete this whole table?", run: () => setTables(doc.tables.filter((x) => x.id !== t.id)) })} title="Remove table" className="shrink-0 px-2 text-neutral-900 hover:text-[#C1440E]">
              <Trash2 size={11} />
            </button>
          </div>
          {rowList(`t-${t.id}`, t.items || [], (items) => editTable(t.id, (x) => ({ ...x, items })), false, "row", true)}
        </div>
      ))}
      <button
        onClick={() => setTables([...(doc.tables || []), { id: newId(), title: "", items: [] }])}
        className="flex h-[21px] items-center text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]"
      >
        Add table
      </button>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setConfirm(null)}>
          <div className="w-full max-w-sm border-[5px] bg-white p-6 text-center shadow-2xl" style={{ borderColor: "#C1440E" }} onClick={(e) => e.stopPropagation()}>
            <p className="text-[14px] font-bold uppercase tracking-[0.06em] text-neutral-900">{confirm.msg}</p>
            <div className="mt-5 flex justify-center gap-3 text-[12px] font-bold uppercase tracking-wide">
              <button
                onClick={() => { confirm.run(); setConfirm(null); }}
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
