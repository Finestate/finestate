import { Fragment, useEffect, useRef, useState } from "react";
import { Plus, Trash2, ChevronDown, List, GripVertical, ChevronsLeft, ChevronsRight, Download, Pencil } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";
import { backupStamp, downloadText, htmlToLines } from "./backup.js";

// Health and wellbeing. It holds medical history, membership numbers and private links,
// so it lives in Supabase and never in this public repo. (The earlier table's data is
// still kept in Supabase under "hw", untouched, but is no longer shown.)
const NOTES_ID = "hw-notes"; // the HW table, saved in Supabase
// The meals of the day, one row each in Nutrition.
const MEALS = ["Meal 1", "Meal 2", "Meal 3", "Meal 4"];
// The three parts of Nutrition, left to right, in equal columns. The saved keys stay
// as they were, so anything already written keeps its column.
const NUTRITION_PARTS = [
  ["weekdays", "Sun+Mon+Tue+Thu+Fri"],
  ["saturday", "Wed+Sat"],
  ["considerations", "Considerations"],
];
// The week, one line a day. Each day first shows what its old group of days held,
// until something is written for that day itself.
const DAYS = [
  ["mon", "Monday", "weekdays"],
  ["tue", "Tuesday", "weekdays"],
  ["wed", "Wednesday", "saturday"],
  ["thu", "Thursday", "weekdays"],
  ["fri", "Friday", "weekdays"],
  ["sat", "Saturday", "saturday"],
  ["sun", "Sunday", "weekdays"],
];
// Every day but Friday is Monday: they show Monday's meals, and a change on any of them
// changes Monday. Their own earlier entries stay saved, unseen. Friday keeps its own.
const OWN_DAYS = ["mon", "fri"];
const BAR_BG = "#F2C46D";   // section bars
const HEADER_BG = "#FFE4B3"; // column headings inside a section
const GAP_BG = "#8A8A8A"; // the grey band, as on the Monthly page

let _idc = 0;
const newId = () => "h" + Date.now().toString(36) + "-" + (_idc++);

const head = "text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900";

export default function HW() {
  const [err, setErr] = useState("");
  // The new table: its entries, each a title that opens onto notes. Kept in Supabase.
  const [noteConfirm, setNoteConfirm] = useState(null); // entry waiting on Delete or Cancel
  const [notes, setNotes] = useState([]);
  // Name-and-details lists, by key: medicines, supplements.
  const [lists, setLists] = useState({ medicines: [], supplements: [], fitness: [], monitoring: [], diagnostics: [], procedures: [], vaccinations: [], labs: [], insurance: [], procedureTracking: [], labels: {} });
  // Nutrition: three notes side by side, by key.
  const [nutrition, setNutrition] = useState({ meals: {} });
  const [listConfirm, setListConfirm] = useState(null); // { key, id } waiting on Delete or Cancel
  const [editingLink, setEditingLink] = useState(null); // the line whose web address is open for editing
  const [linkDraft, setLinkDraft] = useState(""); // what is being typed there, saved on Enter
  // Moving lines by drag and drop, within their own section. A red line marks where the
  // dragged line will land.
  const [drag, setDrag] = useState(null); // { section, from }
  const [dropAt, setDropAt] = useState(null); // { section, index }
  const [addMenu, setAddMenu] = useState(null); // the workouts table whose Add menu is open
  const moved = (list, from, to) => {
    const next = list.slice();
    const [item] = next.splice(from, 1);
    next.splice(to > from ? to - 1 : to, 0, item);
    return next;
  };
  // Props for a draggable line: where it is, and what to do when something lands on it.
  const dropProps = (section, index, onDrop) => ({
    onDragOver: (e) => {
      if (drag?.section !== section) return;
      e.preventDefault();
      const box = e.currentTarget.getBoundingClientRect();
      setDropAt({ section, index: e.clientY < box.top + box.height / 2 ? index : index + 1 });
    },
    onDrop: (e) => {
      e.preventDefault();
      if (drag?.section === section && dropAt?.section === section && dropAt.index !== drag.from && dropAt.index !== drag.from + 1) onDrop(drag.from, dropAt.index);
      setDrag(null);
      setDropAt(null);
    },
  });
  const marker = (section, index) =>
    drag?.section === section && dropAt?.section === section && dropAt.index === index ? <div className="h-[2px] w-full bg-[#C1440E]" /> : null;
  const grip = (section, index, real) =>
    real ? (
      <span
        draggable
        onDragStart={(e) => { e.stopPropagation(); setDrag({ section, from: index }); }}
        onDragEnd={() => { setDrag(null); setDropAt(null); }}
        onClick={(e) => e.stopPropagation()}
        title="Drag to move"
        className="flex shrink-0 cursor-grab items-center text-neutral-400 hover:text-neutral-900 active:cursor-grabbing"
      >
        <GripVertical size={11} />
      </span>
    ) : (
      <span className="w-[11px] shrink-0" />
    );
  const [notesLoaded, setNotesLoaded] = useState(false);
  const considerationsBox = useRef(null);
  // The bullet button: the line the cursor is on becomes a bullet, or stops being one.
  const toggleBullet = () => {
    const el = considerationsBox.current;
    const text = nutrition.considerations || "";
    if (!el) return;
    const at = document.activeElement === el ? el.selectionStart : text.length;
    const lineStart = text.lastIndexOf("\n", at - 1) + 1;
    const bulleted = text.startsWith("• ", lineStart);
    const next = bulleted ? text.slice(0, lineStart) + text.slice(lineStart + 2) : text.slice(0, lineStart) + "• " + text.slice(lineStart);
    saveConsiderations(next);
    const caret = bulleted ? Math.max(lineStart, at - 2) : at + 2;
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = caret; });
  };
  useEffect(() => {
    supabase
      .from("admin_docs")
      .select("data")
      .eq("id", NOTES_ID)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setErr(error.message);
        setNotes(Array.isArray(data?.data?.foundational) ? data.data.foundational : []);
        const d = data?.data || {};
        setLists({
          medicines: Array.isArray(d.medicines) ? d.medicines : [],
          supplements: Array.isArray(d.supplements) ? d.supplements : [],
          fitness: Array.isArray(d.fitness) ? d.fitness : [],
          // Once: Monitoring put in A to Z order by Focus (blank Focus last). Rows keep all their text.
          monitoring: (() => {
            const m = Array.isArray(d.monitoring) ? d.monitoring : [];
            if (d.monitoringSorted) return m;
            const k = (r) => String(r.focus || "").replace(/<[^>]*>/g, "").trim().toLowerCase();
            return [...m].sort((x, y) => (!k(x)) - (!k(y)) || k(x).localeCompare(k(y)));
          })(),
          monitoringSorted: true,
          diagnostics: Array.isArray(d.diagnostics) ? d.diagnostics : [],
          procedures: Array.isArray(d.procedures) ? d.procedures : [],
          vaccinations: Array.isArray(d.vaccinations) ? d.vaccinations : [],
          labs: Array.isArray(d.labs) ? d.labs : [],
          insurance: Array.isArray(d.insurance) ? d.insurance : [],
          procedureTracking: Array.isArray(d.procedureTracking) ? d.procedureTracking : [],
          // Every heading on the page can be renamed in place; the names typed are kept here.
          labels: d.labels && typeof d.labels === "object" && !Array.isArray(d.labels) ? d.labels : {},
          // Fitness opens line by line, like Nutrition. The first time, the old lines move in
          // under one line called Workouts, each keeping its two halves.
          fitnessGroups: (() => {
            const base = Array.isArray(d.fitnessGroups)
              ? d.fitnessGroups
              : [{ id: "fg-workouts", title: "Workouts", rows: (Array.isArray(d.fitness) ? d.fitness : []).map((r) => ({ id: r.id, a: r.text || "", b: r.col2 || "" })) }];
            // A Lks line (once called Looks), a plain list of its own, arrives once; delete it and it stays gone.
            const named = base.map((x) => (x.title === "Looks" ? { ...x, title: "Lks" } : x));
            const withLooks = d.fitnessLooksAdded ? named : [...named, { id: "fg-looks", title: "Lks", kind: "list", rows: [] }];
            // Once: Workouts becomes a blank plain list like Lks. Its old table is kept, unseen, under oldTable.
            return d.fitnessWorkoutsListed ? withLooks : withLooks.map((x) => (x.id === "fg-workouts" || x.title === "Workouts" ? { id: x.id, title: x.title, kind: "list", rows: [], oldTable: x } : x));
          })(),
          fitnessLooksAdded: true,
          fitnessWorkoutsListed: true,
        });
        setNutrition({ ...(d.nutrition || {}), meals: d.nutrition?.meals || {} });
        setNotesLoaded(true);
      });
  }, []);

  // The whole new table is one saved document; each section saves with the others.
  const persist = (doc) =>
    supabase
      .from("admin_docs")
      .upsert({ id: NOTES_ID, data: doc, updated_at: new Date().toISOString() })
      .then(({ error }) => setErr(error ? error.message : ""));
  const saveConsiderations = (text) => {
    const next = { ...nutrition, considerations: text };
    setNutrition(next);
    persist({ foundational: notes, ...lists, nutrition: next });
  };
  // A day's meal: its own text once written, otherwise what its old group held.
  const mealOf = (day, group, meal) => nutrition.days?.[day]?.[meal] ?? nutrition.meals?.[meal]?.[group] ?? "";
  // The second set of meals under each day, kept apart from the first.
  const saveDayMeal2 = (day, meal, text) => {
    const days2 = nutrition.days2 || {};
    const next = { ...nutrition, days2: { ...days2, [day]: { ...(days2[day] || {}), [meal]: text } } };
    setNutrition(next);
    persist({ foundational: notes, ...lists, nutrition: next });
  };
  // Days whose meal lines look exactly the same, colours and starting spaces too, form a
  // group; each group gets a letter and colour, shown after the day name. Worked out
  // afresh every time, so a change drops a day from its group straight away.
  const DAY_LINES = ["Meal 1", "Meal 2", "Extra 2", "Meal 3", "Extra 3", "Meal 4"];
  // Each day's own lines: saved, or the usual six to start (Meal, Meal, Extra, Meal,
  // Extra, Meal). A line's text is kept under its key, so binning a line leaves the
  // others untouched.
  // Considerations starts with six empty lines instead.
  const rowsOfDay = (day) =>
    nutrition.dayRows?.[day] || (day === "consider" ? DAY_LINES.map((k) => ({ id: k, key: k, label: "" })) : null) || DAY_LINES.map((k) => ({ id: k, key: k, label: k.startsWith("Extra") ? "Extra" : "Meal" }));
  const saveDayRows = (day, rows) => {
    const next = { ...nutrition, dayRows: { ...(nutrition.dayRows || {}), [day]: rows } };
    commitNutrition(next, day);
  };
  // Monday copied into a day: its Home and Dubai lines, labels and meals, exactly. Works on
  // the given nutrition, so it can be run again on a change that is not saved yet.
  const copyInto = (nut, day) => {
    const days = { ...(nut.days || {}) };
    const dayRows = { ...(nut.dayRows || {}) };
    const rowsIn = (d) => nut.dayRows?.[d] || DAY_LINES.map((k) => ({ id: k, key: k, label: k.startsWith("Extra") ? "Extra" : "Meal" }));
    const mealIn = (d, g, m) => nut.days?.[d]?.[m] ?? nut.meals?.[m]?.[g] ?? "";
    [["mon", "weekdays", day], ["mon@dubai", undefined, `${day}@dubai`]].forEach(([src, srcGroup, dest]) => {
      const rows = rowsIn(src);
      dayRows[dest] = rows.map((r) => ({ ...r }));
      days[dest] = Object.fromEntries(rows.map((r) => [r.key, mealIn(src, srcGroup, r.key)]));
    });
    return { ...nut, days, dayRows };
  };
  // Saves a change to Nutrition. A change to Monday carries on to every day that matched
  // Monday until now (same colour), so a copied day keeps following Monday. Once a day is
  // changed itself it no longer matches, and goes its own way.
  const commitNutrition = (next, changedDay) => {
    if (String(changedDay).replace(/@dubai$/, "") === "mon" && twinOf.mon) {
      DAYS.forEach(([d]) => { if (d !== "mon" && twinOf[d] === twinOf.mon) next = copyInto(next, d); });
    }
    setNutrition(next);
    persist({ foundational: notes, ...lists, nutrition: next });
  };
  const copyMonday = (day) => commitNutrition(copyInto(nutrition, day), day);
  const twinOf = (() => {
    const COLORS = ["#0f766e", "#9c7c33", "#C1440E", "#1d4ed8", "#7A0019", "#525252"];
    const byKey = {};
    DAYS.forEach(([day, name, group]) => {
      const lines = rowsOfDay(day).map((r) => `${String(r.label || "").trimEnd()}: ${mealMatchKey(mealOf(day, group, r.key))}`);
      if (!rowsOfDay(day).some((r) => mealWords(mealOf(day, group, r.key)).trim())) return;
      const key = lines.join(" | ~ | ");
      (byKey[key] = byKey[key] || []).push([day, name]);
    });
    const out = {};
    // Matching days share a colour and the = sign; a day that matches no other still
    // gets a colour of its own (orange first), as a plain circle.
    const SOLO = ["#E07B00", "#7c3aed", "#db2777", "#0891b2", "#65a30d", "#525252"];
    let gi = 0;
    let si = 0;
    Object.values(byKey).forEach((g) => {
      const single = g.length === 1;
      const t = { single, color: single ? SOLO[si++ % SOLO.length] : COLORS[gi++ % COLORS.length], days: g.map(([, n]) => n) };
      g.forEach(([day]) => { out[day] = t; });
    });
    return out;
  })();
  // Each meal line's typing box, so its red square knows which words are highlighted.
  const mealBoxes = useRef({});
  const saveDayMeal = (day, meal, text) => {
    const days = nutrition.days || {};
    const next = { ...nutrition, days: { ...days, [day]: { ...(days[day] || {}), [meal]: text } } };
    commitNutrition(next, day);
  };
  // The days open in Nutrition. Each line opens and closes on its own,
  // and the chevron on the bar opens or closes them all at once.
  const todayKey = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][new Date().getDay()];
  // Nothing opens by itself: the days you leave open stay open after a refresh, the
  // closed ones stay closed. Remembered in this browser.
  const [openDays, setOpenDaysRaw] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem("hw-nutrition-open") || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
  });
  const setOpenDays = (next) => setOpenDaysRaw((prev) => {
    const v = typeof next === "function" ? next(prev) : next;
    try { localStorage.setItem("hw-nutrition-open", JSON.stringify(v)); } catch {}
    return v;
  });
  const ALL_NUTRITION = [...DAYS.map(([d]) => d), "considerations"];
  const allOpen = openDays.length === ALL_NUTRITION.length;
  const toggleDay = (day) => setOpenDays((list) => (list.includes(day) ? list.filter((d) => d !== day) : [...list, day]));
  // Fitness: white lines that open, like the days in Nutrition, onto lines of two equal
  // halves on the faint pink. Each part has its own bin, and Add lines for more.
  // Which Fitness+Lk lines are open stays as you left it after a refresh (this browser).
  const [fitOpen, setFitOpenRaw] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem("hw-fitness-open") || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
  });
  const setFitOpen = (next) => setFitOpenRaw((prev) => {
    const v = typeof next === "function" ? next(prev) : next;
    try { localStorage.setItem("hw-fitness-open", JSON.stringify(v)); } catch {}
    return v;
  });
  const fitnessBlock = () => {
    const groups = lists.fitnessGroups || [];
    const saveGroups = (next) => saveList("fitnessGroups", next);
    const editGroup = (gid, fn) => saveGroups(groups.map((g) => (g.id === gid ? fn(g) : g)));
    // A line's week: saved days, or the first time, Monday to Sunday filled from any
    // earlier lines in order (both halves of a line kept together).
    const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const weekOf = (g) =>
      g.week ||
      WEEK.map((day, i) => {
        const r = (g.rows || [])[i];
        return { day, text: r ? [r.a, r.b].filter(Boolean).join(" | ") : "" };
      });
    const binBtn = (run) => (
      <button onClick={(e) => { e.stopPropagation(); setListConfirm({ run }); }} title="Remove" className="shrink-0 text-neutral-900 hover:text-[#C1440E]">
        <Trash2 size={11} />
      </button>
    );
    return (
      <>
        {groups.map((g) => {
          const open = fitOpen.includes(g.id);
          return (
            <div key={g.id}>
              <div
                onClick={() => setFitOpen((l) => (l.includes(g.id) ? l.filter((x) => x !== g.id) : [...l, g.id]))}
                className="flex h-[21px] cursor-pointer select-none items-center gap-2 border-t border-black px-2"
              >
                <input
                  value={g.title || ""}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => editGroup(g.id, (x) => ({ ...x, title: e.target.value }))}
                  style={{ fieldSizing: "content" }}
                  className="min-w-[4ch] bg-transparent py-0 text-[11px] leading-none text-neutral-900 outline-none"
                />
                <span className="flex-1" />
                <ChevronDown size={12} className={`shrink-0 text-neutral-900 transition-transform ${open ? "rotate-180" : ""}`} />
                {binBtn(() => saveGroups(groups.filter((x) => x.id !== g.id)))}
              </div>
              {open && (
                <div className={`border-t border-black ${g.kind === "list" ? "px-2 pt-1.5 pb-0" : "px-1 pt-1 pb-0"}`} style={{ backgroundColor: "#FBEFEC" }}>
                  {g.kind === "list" ? (
                    <>
                      {/* A plain list: one line each, added and binned as you go. */}
                      {(g.rows || []).length > 0 && (
                        <div className="border border-neutral-400">
                          {g.rows.map((r, ri) => {
                            const editRow = (fields) => editGroup(g.id, (x) => ({ ...x, rows: x.rows.map((y) => (y.id === r.id ? { ...y, ...fields } : y)) }));
                            const subs = r.subs || [];
                            const sk = `list-${g.id}-${r.id}`;
                            return (
                            <div key={r.id} {...dropProps(`list-${g.id}`, ri, (from, to) => editGroup(g.id, (x) => ({ ...x, rows: moved(x.rows, from, to) })))}>
                            {marker(`list-${g.id}`, ri)}
                            <div className={`flex items-stretch ${ri ? "border-t border-neutral-400" : ""}`}>
                              <div
                                // On the Clothes line, a click anywhere right of the words opens or closes the AI chat.
                                onClick={/^\s*clothes/i.test(r.text || "") ? (e) => { if (e.target.tagName !== "INPUT") editGroup(g.id, (x) => ({ ...x, rows: x.rows.map((y) => (y.id === r.id ? { ...y, aiOpen: !y.aiOpen } : y)) })); } : undefined}
                                className={`min-w-0 flex-1 px-1.5 pt-[3px] pb-[2px] ${/^\s*clothes/i.test(r.text || "") ? "cursor-pointer" : ""}`}
                              >
                                {/^\s*clothes/i.test(r.text || "") ? (
                                  // The Clothes line: its box only as wide as its words, then a chevron that opens the AI chat underneath.
                                  <div className="flex items-start">
                                    <span className="inline-grid min-w-0 max-w-full">
                                      <span className="invisible col-start-1 row-start-1 whitespace-pre text-[11px] leading-[15px]">{(r.text || "") + " "}</span>
                                      <input value={r.text || ""} onChange={(e) => { const t = e.target.value; editGroup(g.id, (x) => ({ ...x, rows: x.rows.map((y) => (y.id === r.id ? { ...y, text: t } : y)) })); }} className="col-start-1 row-start-1 w-full min-w-0 bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none" />
                                    </span>
                                    <span title={r.aiOpen ? "Close" : "Open"} className="ml-1 flex h-[15px] shrink-0 items-center text-neutral-900 hover:text-[#9c7c33]">
                                      <ChevronDown size={11} className={`transition-transform ${r.aiOpen ? "rotate-180" : ""}`} />
                                    </span>
                                  </div>
                                ) : (
                                  <GrowText value={r.text || ""} onChange={(t) => editGroup(g.id, (x) => ({ ...x, rows: x.rows.map((y) => (y.id === r.id ? { ...y, text: t } : y)) }))} rows={1} />
                                )}
                              </div>
                              {/* The grip sits just left of the bin. */}
                              <span className="flex shrink-0 items-start gap-1.5 border-l border-neutral-400 px-1.5 pt-[5px] pb-[4px]">
                                {/* A dropdown row has its chevron first. */}
                                {r.drop && (
                                  <button onClick={() => editRow({ open: !r.open })} title={r.open ? "Close" : "Open"} className="flex shrink-0 items-center text-neutral-900 hover:text-[#9c7c33]">
                                    <ChevronDown size={11} className={`transition-transform ${r.open ? "rotate-180" : ""}`} />
                                  </button>
                                )}
                                {grip(`list-${g.id}`, ri, true)}
                                {binBtn(() => editGroup(g.id, (x) => ({ ...x, rows: x.rows.filter((y) => y.id !== r.id) })))}
                              </span>
                            </div>
                            {/* Under the Clothes line, when its chevron is open: a chat with Claude for fashion tips and links. */}
                            {/^\s*clothes/i.test(r.text || "") && r.aiOpen && (
                              <div className="border-t border-neutral-400 px-1.5 pb-1.5">
                                <BibleChat topic="fashion" chat={r.chat || []} onChange={(chat) => editGroup(g.id, (x) => ({ ...x, rows: x.rows.map((y) => (y.id === r.id ? { ...y, chat } : y)) }))} />
                              </div>
                            )}
                            {/* Under an open dropdown row: its own lines on white, as many as you like. */}
                            {r.drop && r.open && (
                              <div className="border-t border-neutral-400 bg-white">
                                {subs.map((x, xi) => (
                                  <div key={x.id} {...dropProps(sk, xi, (from, to) => editRow({ subs: moved(subs, from, to) }))}>
                                    {marker(sk, xi)}
                                    <div className={`flex items-stretch ${xi ? "border-t border-neutral-300" : ""}`}>
                                      <div className="min-w-0 flex-1 px-1.5 pt-[3px] pb-[2px]">
                                        <GrowText value={x.text || ""} onChange={(t) => editRow({ subs: subs.map((y) => (y.id === x.id ? { ...y, text: t } : y)) })} rows={1} />
                                      </div>
                                      <span className="flex shrink-0 items-start gap-1.5 border-l border-neutral-300 px-1.5 pt-[5px] pb-[4px]">
                                        {grip(sk, xi, true)}
                                        {binBtn(() => editRow({ subs: subs.filter((y) => y.id !== x.id) }))}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                                {marker(sk, subs.length)}
                                <button
                                  onClick={() => editRow({ subs: [...subs, { id: newId(), text: "" }] })}
                                  className={`flex h-[21px] w-full items-center pl-1.5 text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57] ${subs.length ? "border-t border-neutral-300" : ""}`}
                                >
                                  Add
                                </button>
                              </div>
                            )}
                            </div>
                            );
                          })}
                          {marker(`list-${g.id}`, g.rows.length)}
                        </div>
                      )}
                      {/* One Add: it opens a little menu, Row on top of Dropdown row. */}
                      <div className="relative flex h-[18px] items-center pl-[7px]">
                        <button onClick={() => setAddMenu(addMenu === g.id ? null : g.id)} className="flex items-center gap-0.5 text-[11px] font-bold leading-none text-[#0f766e] hover:text-[#0c5e57]">
                          Add <ChevronDown size={11} strokeWidth={3} className={`transition-transform ${addMenu === g.id ? "rotate-180" : ""}`} />
                        </button>
                        {addMenu === g.id && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setAddMenu(null)} />
                            <div className="absolute left-[7px] top-full z-50 border border-neutral-400 bg-white text-[11px] text-neutral-900 shadow">
                              <button onClick={() => { editGroup(g.id, (x) => ({ ...x, rows: [...(x.rows || []), { id: newId(), text: "" }] })); setAddMenu(null); }} className="block h-[21px] w-full whitespace-nowrap px-2 text-left hover:bg-[#FBEFEC]">
                                Row
                              </button>
                              <button onClick={() => { editGroup(g.id, (x) => ({ ...x, rows: [...(x.rows || []), { id: newId(), text: "", drop: true, open: true, subs: [] }] })); setAddMenu(null); }} className="block h-[21px] w-full whitespace-nowrap border-t border-neutral-400 px-2 text-left hover:bg-[#FBEFEC]">
                                Dropdown row
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  ) : (
                  <>
                  {/* One table: a title bar, its body areas (added and binned), then its rows,
                      each a normal row or one that opens onto lines of its own. */}
                  {(() => {
                    const BODY = ["Chest", "Back – upper (lats, traps, rhomboids)", "Back – lower", "Shoulders", "Biceps", "Triceps", "Forearms and grip", "Core – abs", "Core – obliques", "Glutes", "Quads", "Hamstrings", "Calves", "Hips and adductors", "Neck", "Cardio and conditioning", "Mobility and stretching"];
                    const bp = g.body || { title: "Body areas", items: BODY.map((t, k) => ({ id: `b${k}`, text: t })) };
                    // Functional training starts with the top table's body areas and the lines
                    // from the old Functional training exercises dropdown.
                    const ftOf = (x) => x.functionalTable || {
                      body: { items: (x.body || bp).items.map((it) => ({ id: newId(), text: it.text })) },
                      week: ((x.functional && x.functional.rows) || []).map((r) => ({ day: "", text: r.text || "" })),
                    };
                    // A row of cells side by side, equal widths; a long name wraps inside its cell.
                    const cellRow = (items, setItems, topLine, addTitle) => (
                      <div className={`flex items-stretch ${topLine ? "border-t border-neutral-400" : ""}`} style={{ backgroundColor: "#F4D3CA" }}>
                        {items.map((it, k) => (
                          <div key={it.id} onClick={(e) => { if (!e.target.closest("button")) e.currentTarget.querySelector("input")?.focus(); }} className={`group relative flex min-h-[20px] min-w-0 flex-1 basis-0 cursor-text items-center justify-center gap-0.5 px-1 pt-[3px] pb-[2px] ${k ? "border-l border-neutral-400" : ""}`}>
                            {/* A click anywhere in the cell puts the cursor in it, so an empty one is easy to type in. */}
                            <input
                              value={it.text}
                              onChange={(e) => setItems(items.map((y) => (y.id === it.id ? { ...y, text: e.target.value } : y)))}
                              style={{ fieldSizing: "content" }}
                              // Shown in capitals only: the words are kept as typed.
                              className="min-w-[2ch] max-w-full bg-transparent text-center text-[11px] uppercase leading-[15px] text-neutral-900 outline-none"
                            />
                            <span className="absolute right-0.5 top-1/2 hidden -translate-y-1/2 group-hover:flex">{binBtn(() => setItems(items.filter((y) => y.id !== it.id)))}</span>
                          </div>
                        ))}
                        <button
                          onClick={() => setItems([...items, { id: newId(), text: "" }])}
                          title={addTitle}
                          className={`flex shrink-0 items-center px-1.5 text-[#0f766e] hover:text-[#0c5e57] ${items.length ? "border-l border-neutral-400" : ""}`}
                        >
                          <Plus size={11} strokeWidth={3} />
                        </button>
                      </div>
                    );
                    const table = (title, items, setItems, week, setWeek, dk, cells, setCells) => (
                      <>
                        <div className="border border-neutral-400">
                          {title && (
                            <div className="flex h-[21px] items-center justify-center text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900" style={{ backgroundColor: "#F4D3CA" }}>
                              {title}
                            </div>
                          )}
                          {items && cellRow(items, setItems, !!title, "Add a body area")}
                          {/* The Functional training row sits under the first row (here only while there are no rows). */}
                          {cells && !week.length && cellRow(cells, setCells, true, "Add a functional training type")}
                          {week.map((w, wi) => {
                            const edit = (fields) => setWeek((list) => list.map((y, yi) => (yi === wi ? { ...y, ...fields } : y)));
                            const subs = w.subs || [];
                            const sk = `${dk}-${wi}`;
                            return (
                            <div key={wi} {...dropProps(dk, wi, (from, to) => setWeek((list) => moved(list, from, to)))}>
                            {marker(dk, wi)}
                            <div className="flex items-stretch border-t border-neutral-400">
                              <div className="min-w-0 flex-1 px-1.5 pt-[3px] pb-[2px]">
                                <GrowText value={w.text || ""} onChange={(t) => edit({ text: t })} rows={1} />
                              </div>
                              {/* The move grip sits just left of the bin; a dropdown row has its chevron first. */}
                              <span className="flex shrink-0 items-start gap-1.5 border-l border-neutral-400 px-1.5 pt-[5px] pb-[4px]">
                                {w.drop && (
                                  <button onClick={() => edit({ open: !w.open })} title={w.open ? "Close" : "Open"} className="flex shrink-0 items-center text-neutral-900 hover:text-[#9c7c33]">
                                    <ChevronDown size={11} className={`transition-transform ${w.open ? "rotate-180" : ""}`} />
                                  </button>
                                )}
                                {grip(dk, wi, true)}
                                {binBtn(() => setWeek((list) => list.filter((_, yi) => yi !== wi)))}
                              </span>
                            </div>
                            {/* Under an open row: its own lines on white, on the same left edge as every row, moved and binned the same way. */}
                            {w.drop && w.open && (
                              <div className="border-t border-neutral-400 bg-white">
                                {subs.map((x, xi) => (
                                  <div key={x.id} {...dropProps(sk, xi, (from, to) => edit({ subs: moved(subs, from, to) }))}>
                                    {marker(sk, xi)}
                                    <div className={`flex items-stretch ${xi ? "border-t border-neutral-300" : ""}`}>
                                      <div className="min-w-0 flex-1 px-1.5 pt-[3px] pb-[2px]">
                                        <GrowText value={x.text || ""} onChange={(t) => edit({ subs: subs.map((y) => (y.id === x.id ? { ...y, text: t } : y)) })} rows={1} />
                                      </div>
                                      <span className="flex shrink-0 items-start gap-1.5 border-l border-neutral-300 px-1.5 pt-[5px] pb-[4px]">
                                        {grip(sk, xi, true)}
                                        {binBtn(() => edit({ subs: subs.filter((y) => y.id !== x.id) }))}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                                {marker(sk, subs.length)}
                                <button
                                  onClick={() => edit({ subs: [...subs, { id: newId(), text: "" }] })}
                                  className={`flex h-[21px] w-full items-center pl-1.5 text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57] ${subs.length ? "border-t border-neutral-300" : ""}`}
                                >
                                  Add
                                </button>
                              </div>
                            )}
                            {/* Under the first row: the Functional training row, its own cells. */}
                            {wi === 0 && cells && cellRow(cells, setCells, true, "Add a functional training type")}
                            </div>
                            );
                          })}
                          {marker(dk, week.length)}
                        </div>
                        {/* Under the frame, plain: a normal row, or a row that opens onto its own lines. */}
                        {/* One Add: it opens a little menu to pick the kind of row. */}
                        {/* 7px in: the frame's 1px line plus the rows' 6px, so Add starts on the rows' edge. */}
                        <div className="relative mt-1 pl-[7px]">
                          <button onClick={() => setAddMenu(addMenu === dk ? null : dk)} className="flex items-center gap-0.5 text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]">
                            Add <ChevronDown size={11} strokeWidth={3} className={`transition-transform ${addMenu === dk ? "rotate-180" : ""}`} />
                          </button>
                          {addMenu === dk && (
                            <>
                              <div className="fixed inset-0 z-40" onClick={() => setAddMenu(null)} />
                              <div className="absolute left-[7px] top-full z-50 mt-0.5 border border-neutral-400 bg-white text-[11px] text-neutral-900 shadow">
                                <button onClick={() => { setWeek((list) => [...list, { day: "", text: "" }]); setAddMenu(null); }} className="block h-[21px] w-full whitespace-nowrap px-2 text-left hover:bg-[#FBEFEC]">
                                  Row
                                </button>
                                <button onClick={() => { setWeek((list) => [...list, { day: "", text: "", drop: true, open: true, subs: [] }]); setAddMenu(null); }} className="block h-[21px] w-full whitespace-nowrap border-t border-neutral-400 px-2 text-left hover:bg-[#FBEFEC]">
                                  Dropdown row
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </>
                    );
                    // Under the body areas: a lean two-column list (20% and the rest), single rows,
                    // moved and binned. The earlier rows are kept in the saved data, just not shown.
                    const two = g.two || [];
                    const setTwo = (next) => editGroup(g.id, (x) => ({ ...x, two: next }));
                    const tk = `two-${g.id}`;
                    const cell = (r) => (
                      <input
                        value={[r.a, r.b].filter(Boolean).join(" ")}
                        onChange={(e) => setTwo(two.map((y) => (y.id === r.id ? { ...y, a: e.target.value, b: "" } : y)))}
                        className="block w-full min-w-0 bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none"
                      />
                    );
                    return (
                      <>
                        <div className="border border-neutral-400">
                          <div className="flex h-[16px] items-center justify-center text-[10px] font-bold uppercase leading-none tracking-[0.06em] text-neutral-900" style={{ backgroundColor: "#F4D3CA" }}>Workouts</div>
                          {two.map((r, ri) => (
                            <div key={r.id} {...dropProps(tk, ri, (from, to) => setTwo(moved(two, from, to)))}>
                              {marker(tk, ri)}
                              <div className="flex items-stretch border-t border-neutral-400 bg-white">
                                <div className="min-w-0 flex-1 px-1.5 py-[1px]">{cell(r)}</div>
                                <span className="flex shrink-0 items-center gap-1.5 border-l border-neutral-400 px-1.5">
                                  {grip(tk, ri, true)}
                                  {binBtn(() => setTwo(two.filter((y) => y.id !== r.id)))}
                                </span>
                              </div>
                            </div>
                          ))}
                          {marker(tk, two.length)}
                        </div>
                        <button
                          onClick={() => setTwo([...two, { id: newId(), a: "", b: "" }])}
                          className="flex h-[14px] items-center pl-[7px] text-[10px] font-bold leading-none text-[#0f766e] hover:text-[#0c5e57]"
                        >
                          Add
                        </button>
                      </>
                    );
                  })()}
                  </>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <button
          onClick={() => saveGroups([...groups, { id: newId(), title: "", rows: [] }])}
          className="flex h-[21px] w-full items-center border-t border-black px-2 text-[11px] font-bold text-[#0f766e] transition-colors hover:text-[#0c5e57]"
        >
          Add
        </button>
      </>
    );
  };
  const saveList = (key, next) => {
    const all = { ...lists, [key]: next };
    setLists(all);
    persist({ foundational: notes, ...all, nutrition });
  };
  // A heading that reads exactly as before but takes a click to rename it. Plain function,
  // not a component, so typing never loses the cursor.
  const editLabel = (key, fallback, cls = head, width) => (
    <input
      value={lists.labels?.[key] ?? fallback}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => saveList("labels", { ...(lists.labels || {}), [key]: e.target.value })}
      spellCheck={false}
      style={width ? undefined : { fieldSizing: "content" }}
      className={`min-w-[2ch] bg-transparent p-0 outline-none ${width || ""} ${cls}`}
    />
  );
  // A list never shows empty: a blank line stands ready until the first is typed.
  const listRows = (key) => (lists[key].length ? lists[key] : [{ id: "blank", name: "", text: "" }]);
  const editItem = (key, id, fields) =>
    saveList(
      key,
      lists[key].length ? lists[key].map((m) => (m.id === id ? { ...m, ...fields } : m)) : [{ id: newId(), name: "", text: "", ...fields }]
    );
  // Two framed columns, no headings: a short one for the name, a long one for the
  // details, which grows with its text. Then the Add line under the last one.
  // withLink adds a column, right after the name, for where to buy: it reads "Link to
  // buy", and a click in the space beside the words opens the address to change it. An address typed into the details
  // before this column existed is read as the link.
  // A to Z by Focus, blank Focus last.
  const byFocus = (list) => {
    const k = (r) => String(r.focus || "").replace(/<[^>]*>/g, "").trim().toLowerCase();
    return [...list].sort((x, y) => (!k(x)) - (!k(y)) || k(x).localeCompare(k(y)));
  };
  const columnsBlock = (key, cols) => (
    <>
      <div className="flex border-t border-black" style={{ backgroundColor: HEADER_BG }}>
        <div className="grid flex-1" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
          {cols.map(([field, label], i) => (
            <span key={field} className={`flex h-[20px] items-center px-2 ${head} ${i ? "border-l border-black" : ""}`}>{editLabel(`${key}-${field}`, label)}</span>
          ))}
        </div>
        {/* The grip and bin shown in the heading too, so the columns line up and balance. */}
        <span className="flex w-[49px] shrink-0 items-center gap-2 border-l border-black px-2 text-neutral-900">
          <GripVertical size={11} />
          <Trash2 size={11} />
        </span>
      </div>
      {listRows(key).map((m, idx) => (
        <div key={m.id} {...dropProps(key, idx, (from, to) => saveList(key, moved(lists[key], from, to)))}>
          {marker(key, idx)}
          <div className="flex items-stretch border-t border-black">
            <div className="grid flex-1" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
              {cols.map(([field], i) => (
                <span
                  key={field}
                  // Monitoring keeps A to Z by Focus: when you leave a Focus cell, the rows fall into order.
                  onBlur={key === "monitoring" && field === "focus" ? () => saveList(key, byFocus(lists[key])) : undefined}
                  className={`min-w-0 px-2 pt-[3px] pb-[2px] ${i ? "border-l border-black" : ""}`}
                >
                  <GrowText value={m[field] || ""} onChange={(t) => editItem(key, m.id, { [field]: t })} rows={1} />
                </span>
              ))}
            </div>
            {/* The grip always sits just left of the bin. */}
            <span className="flex w-[49px] shrink-0 items-start gap-2 border-l border-black px-2 pt-[5px] pb-[4px]">
              {grip(key, idx, m.id !== "blank")}
              {m.id !== "blank" ? (
                <button onClick={() => setListConfirm({ key, id: m.id })} title="Remove" className="text-neutral-900 hover:text-[#C1440E]">
                  <Trash2 size={11} />
                </button>
              ) : (
                <span className="w-[11px]" />
              )}
            </span>
          </div>
        </div>
      ))}
      <button
        onClick={() => saveList(key, [...lists[key], { id: newId(), name: "", text: "" }])}
        className="flex h-[21px] w-full items-center border-t border-black px-2 text-[11px] font-bold text-[#0f766e] transition-colors hover:text-[#0c5e57]"
      >
        Add
      </button>
    </>
  );
  // `split`: a second column of the same width beside the first (Fitness).
  const lineBlock = (key, split = false) => (
    <>
      {listRows(key).map((m, idx) => (
        <div key={m.id} {...dropProps(key, idx, (from, to) => saveList(key, moved(lists[key], from, to)))}>
          {marker(key, idx)}
          <div className="flex items-stretch border-t border-black">
            <span className="flex min-w-0 flex-1 basis-0 items-start px-2 pt-[3px] pb-[2px]">
              <GrowText value={m.text || ""} onChange={(t) => editItem(key, m.id, { text: t })} rows={1} />
            </span>
            {split && (
              <span className="flex min-w-0 flex-1 basis-0 items-start border-l border-black px-2 pt-[3px] pb-[2px]">
                <GrowText value={m.col2 || ""} onChange={(t) => editItem(key, m.id, { col2: t })} rows={1} />
              </span>
            )}
            {/* The grip always sits just left of the bin. */}
            <span className="flex shrink-0 items-start gap-2 px-2 pt-[5px] pb-[4px]">
              {grip(key, idx, m.id !== "blank")}
              {m.id !== "blank" ? (
                <button onClick={() => setListConfirm({ key, id: m.id })} title="Remove" className="text-neutral-900 hover:text-[#C1440E]">
                  <Trash2 size={11} />
                </button>
              ) : (
                <span className="w-[11px]" />
              )}
            </span>
          </div>
        </div>
      ))}
      <button
        onClick={() => saveList(key, [...lists[key], { id: newId(), name: "", text: "" }])}
        className="flex h-[21px] w-full items-center border-t border-black px-2 text-[11px] font-bold text-[#0f766e] transition-colors hover:text-[#0c5e57]"
      >
        Add
      </button>
    </>
  );
  // `twoCols`: the space after the name split into two equal columns, the new one first
  // and the details as before, far right (Medicines).
  const listBlock = (key, withLink = false, twoCols = false) => (
    <>
      {listRows(key).map((m, idx) => {
        const oldLink = withLink && !m.link && isWebAddress(m.text);
        const link = withLink ? (m.link ?? (oldLink ? m.text : "")) : "";
        const details = oldLink ? "" : m.text || "";
        const setDetails = (t) => editItem(key, m.id, oldLink ? { text: t, link: m.text } : { text: t });
        const setLink = (v) => editItem(key, m.id, oldLink ? { link: v, text: "" } : { link: v });
        return (
          <div key={m.id} {...dropProps(key, idx, (from, to) => saveList(key, moved(lists[key], from, to)))}>
          {marker(key, idx)}
          <div className="flex items-stretch border-t border-black">
            {/* With a link: the name, then a short (link) right after it. With an address
                it opens the shop, and the pencil after it changes the address. Without one, a grey
                (add link) opens the same short box. Enter or a click away saves; Esc cancels. */}
            <span className="flex w-1/4 min-w-[160px] shrink-0 items-start gap-1 px-2 pt-[3px] pb-[2px]">
              <input
                value={m.name || ""}
                onChange={(e) => editItem(key, m.id, { name: e.target.value })}
                style={withLink ? { fieldSizing: "content" } : undefined}
                className={`${withLink ? "min-w-[2ch] max-w-full" : "w-full"} bg-transparent py-0 text-[11px] leading-[15px] text-neutral-900 outline-none`}
              />
              {withLink && m.id !== "blank" && (editingLink === m.id ? (
                <input
                  autoFocus
                  value={linkDraft}
                  placeholder="paste the link"
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setLinkDraft(e.target.value)}
                  onBlur={(e) => { setLink(e.currentTarget.value.trim()); setEditingLink(null); }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    // Esc puts the old address back before leaving, so nothing changes.
                    if (e.key === "Escape") { e.currentTarget.value = link; e.currentTarget.blur(); }
                  }}
                  className="w-[15ch] min-w-0 shrink border border-neutral-400 bg-white px-1 py-0 text-[11px] leading-[15px] text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-[#0f766e]"
                />
              ) : isWebAddress(link) ? (
                <>
                  <a href={link.trim()} target="_blank" rel="noreferrer" title={link.trim()} className="shrink-0 text-[11px] leading-[15px] text-[#0f766e] hover:text-[#0c5e57]">
                    (link)
                  </a>
                  <button onClick={() => { setLinkDraft(link); setEditingLink(m.id); }} title="Change the link" className="flex h-[15px] shrink-0 items-center text-neutral-400 hover:text-neutral-900">
                    <Pencil size={10} />
                  </button>
                </>
              ) : (
                <button onClick={() => { setLinkDraft(""); setEditingLink(m.id); }} title="Add a link" className="shrink-0 text-[11px] leading-[15px] text-neutral-400 hover:text-neutral-700">
                  (add link)
                </button>
              ))}
            </span>
            {twoCols && (
              <span className="flex min-w-0 flex-1 basis-0 items-start border-l border-black px-2 pt-[3px] pb-[2px]">
                <GrowText value={m.col2 || ""} onChange={(t) => editItem(key, m.id, { col2: t })} rows={1} />
              </span>
            )}
            <span className="flex min-w-0 flex-1 basis-0 items-start border-l border-black px-2 pt-[3px] pb-[2px]">
              <GrowText value={details} onChange={setDetails} rows={1} />
            </span>
            {/* The grip always sits just left of the bin. */}
            <span className="flex shrink-0 items-start gap-2 px-2 pt-[5px] pb-[4px]">
              {grip(key, idx, m.id !== "blank")}
              {m.id !== "blank" ? (
                <button onClick={() => setListConfirm({ key, id: m.id })} title="Remove" className="text-neutral-900 hover:text-[#C1440E]">
                  <Trash2 size={11} />
                </button>
              ) : (
                <span className="w-[11px]" />
              )}
            </span>
          </div>
          </div>
        );
      })}
      <button
        onClick={() => saveList(key, [...lists[key], { id: newId(), name: "", text: "", ...(withLink ? { link: "" } : {}) }])}
        className="flex h-[21px] w-full items-center border-t border-black px-2 text-[11px] font-bold text-[#0f766e] transition-colors hover:text-[#0c5e57]"
      >
        Add
      </button>
    </>
  );
  const saveNotes = (next) => {
    setNotes(next);
    supabase
      .from("admin_docs")
      .upsert({ id: NOTES_ID, data: { foundational: next, ...lists, nutrition }, updated_at: new Date().toISOString() })
      .then(({ error }) => setErr(error ? error.message : ""));
  };
  // Never an empty section: a blank entry stands ready until the first is typed.
  const noteRows = notes.length ? notes : [{ id: "blank", title: "", text: "", open: false }];
  const editNote = (id, fields) =>
    saveNotes(notes.length ? notes.map((n) => (n.id === id ? { ...n, ...fields } : n)) : [{ id: newId(), title: "", text: "", open: false, ...fields }]);


  // Nothing is drawn until the saved table is in, so the whole page appears at once
  // rather than its bars first and the rest a moment later.
  // A plain text copy of the whole HW page, section by section, top to bottom.
  const downloadBackup = () => {
    const out = [`FINESTATE – HW – ${backupStamp()}`, ""];
    const section = (name) => out.push("", "=".repeat(40), name.toUpperCase(), "=".repeat(40));
    const indent = (text, by = "    ") => String(text || "").split("\n").forEach((l) => out.push(by + l));
    section("Foundational");
    notes.forEach((n) => {
      out.push("", `- ${n.title || "(untitled)"}`);
      indent(n.html != null ? htmlToLines(n.html) : n.text);
      (n.chat || []).forEach((m) => indent(`${m.role === "user" ? "You" : "Claude"}: ${m.content}`));
    });
    const named = (key, title) => {
      section(title);
      (lists[key] || []).forEach((m) => {
        out.push(`- ${m.name || ""}${m.link ? ` (${m.link})` : ""}`);
        if (m.col2) indent(m.col2);
        if (m.text) indent(m.text);
      });
    };
    const lines = (key, title) => {
      section(title);
      (lists[key] || []).forEach((m) => out.push(`- ${m.text || ""}${m.col2 ? ` | ${m.col2}` : ""}`));
    };
    named("medicines", "Medicines");
    named("supplements", "Supplements");
    section("Nutrition");
    DAYS.forEach(([day, name, group]) => {
      out.push("", name);
      rowsOfDay(day).forEach((r) => out.push(`- ${r.label}: ${mealWords(mealOf(day, group, r.key))}`));
    });
    out.push("", "Considerations");
    indent(nutrition.considerations);
    section("Fitness");
    (lists.fitnessGroups || []).forEach((g) => {
      out.push("", g.title || "(untitled)");
      (g.week || []).forEach((w) => out.push(`- ${w.day}${w.mins ? ` (${w.mins})` : ""}: ${w.text || ""}${w.text2 ? ` | ${w.text2}` : ""}${w.text3 ? ` | ${w.text3}` : ""}${w.minsR || w.textR ? ` || ${w.minsR ? `(${w.minsR}) ` : ""}${w.textR || ""}` : ""}`));
      if (g.kind === "list") (g.rows || []).forEach((r) => out.push(`- ${r.text || ""}`));
      else if (!g.week) (g.rows || []).forEach((r) => out.push(`- ${r.a || ""}${r.b ? ` | ${r.b}` : ""}`));
    });
    section("Monitoring");
    (lists.monitoring || []).forEach((m) => out.push(`- Focus: ${m.focus || ""} | Planning: ${m.planning || ""} | Situation: ${m.situation || ""}`));
    named("diagnostics", "Diagnostics");
    named("labs", "Labs");
    lines("procedureTracking", "Procedures tracking");
    lines("vaccinations", "Vaccinations");
    lines("insurance", "Insurance");
    downloadText("HW", out);
  };

  if (!notesLoaded) return <div className="w-full" />;

  return (
    <div className="w-full overflow-x-auto">
      {/* The HW table, in the Monthly page's style: grey bands between sections. */}
      <div spellCheck className="w-full min-w-[760px] overflow-hidden border border-black bg-white shadow-sm">
        <div className="h-[10px]" style={{ backgroundColor: GAP_BG }} />
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Foundational", "Foundational")}
          <button onClick={downloadBackup} title="Download a backup of this page" className="ml-auto text-neutral-900 hover:text-[#9c7c33]">
            <Download size={12} strokeWidth={2.5} />
          </button>
        </div>
        {/* Each entry is one line: a title typed on the left; a click anywhere else on
            the line, or its arrow, opens the notes underneath on the faint pink. */}
        {notesLoaded &&
          noteRows.map((n, idx) => (
            <div key={n.id} {...dropProps("foundational", idx, (from, to) => saveNotes(moved(notes, from, to)))}>
              {marker("foundational", idx)}
              <div
                // Only one entry open at a time: opening one shuts the others.
                onClick={() => (notes.length ? saveNotes(notes.map((x) => ({ ...x, open: x.id === n.id ? !x.open : false }))) : editNote(n.id, { open: !n.open }))}
                className="flex h-[21px] cursor-pointer select-none items-center gap-2 border-t border-black px-2"
              >
                <input
                  value={n.title || ""}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => editNote(n.id, { title: e.target.value })}
                  // Only as wide as its words, so a click just after them opens the line.
                  size={Math.max((n.title || "").length + 1, 6)}
                  className="bg-transparent py-0 text-[11px] leading-none text-neutral-900 outline-none"
                />
                <span className="flex-1" />
                <ChevronDown size={12} className={`shrink-0 text-neutral-900 transition-transform ${n.open ? "rotate-180" : ""}`} />
                {/* The grip always sits just left of the bin. */}
                {grip("foundational", idx, n.id !== "blank")}
                {n.id !== "blank" && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setNoteConfirm(n.id); }}
                    title="Remove"
                    className="shrink-0 text-neutral-900 hover:text-[#C1440E]"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
              {n.open && (
                <div className="border-t border-black px-2 py-1.5" style={{ backgroundColor: "#FBEFEC" }}>
                  <RichNotes
                    key={n.id}
                    html={n.html ?? plainToHtml(n.text)}
                    onChange={(html) => editNote(n.id, { html })}
                  />
                  {/^g(od)?$/i.test((n.title || "").trim()) && (
                    <BibleChat chat={n.chat || []} onChange={(chat) => editNote(n.id, { chat })} />
                  )}
                </div>
              )}
            </div>
          ))}
        <button
          onClick={() => saveNotes([...notes, { id: newId(), title: "", text: "", open: false }])}
          className="flex h-[21px] w-full items-center border-t border-black px-2 text-[11px] font-bold text-[#0f766e] transition-colors hover:text-[#0c5e57]"
        >
          Add
        </button>
        {/* The grey band between sections, then the next section. */}
        <div className="h-[10px] border-t border-black" style={{ backgroundColor: GAP_BG }} />
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Medicines", "Medicines")}
        </div>
        {notesLoaded && listBlock("medicines", false, true)}
        {/* Supplements belong with medicines: its own bar, no grey band before it. */}
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Supplements", "Supplements")}
        </div>
        {notesLoaded && listBlock("supplements", true)}
        {/* Nutrition: no grey band before it. */}
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Nutrition", "Nutrition")}
          {/* Opens every day at once, or closes them all. */}
          <button
            onClick={() => setOpenDays(allOpen ? [] : ALL_NUTRITION)}
            title={allOpen ? "Close all" : "Open all"}
            className="ml-auto text-neutral-900 hover:text-[#9c7c33]"
          >
            <ChevronDown size={14} strokeWidth={2.75} className={`transition-transform ${allOpen ? "rotate-180" : ""}`} />
          </button>
        </div>
        {/* Seven lines, Monday to Sunday, like Foundational. A click opens a day's meals
            underneath on the faint pink; today is open to start. Considerations closes the
            list the same way. */}
        {notesLoaded &&
          [...DAYS, ["considerations", "Considerations"]].map(([day, name, group]) => {
            const open = openDays.includes(day);
            return (
              <div key={day}>
                <div
                  onClick={() => toggleDay(day)}
                  // Today's line sits on the pink, so it stands out from the other days.
                  className={`flex h-[21px] cursor-pointer select-none items-center gap-2 border-t border-black px-2 ${day === todayKey ? "bg-[#FBEFEC]" : ""}`}
                >
                  {/* Days as three letters in a fixed width, so the = marks line up exactly. */}
                  {editLabel(`day-${day}`, day === "considerations" ? name : name.slice(0, 3), "text-[11px] leading-none text-neutral-900", day === "considerations" ? "" : day === "fri" ? undefined : "w-[24px] shrink-0")}
                  {/* Friday alone has its own meals: its orange circle copies Monday's in, in one click. */}
                  {day === "fri" && (
                    <button
                      onClick={(e) => { e.stopPropagation(); copyMonday(day); }}
                      title="Copy Monday's meals into Friday"
                      className="-ml-1 h-[7px] w-[7px] shrink-0 rounded-full bg-[#E07B00] hover:opacity-80"
                    />
                  )}
                  <span className="flex-1" />
                  <ChevronDown size={12} className={`shrink-0 text-neutral-900 transition-transform ${open ? "rotate-180" : ""}`} />
                </div>
                {open && (
                  <div className="border-t border-black px-2 py-1.5" style={{ backgroundColor: "#FBEFEC" }}>
                    {/* A thin framed grid on the pink: Meal or Extra on the left, what it is on the
                        right. (A second, amber set was tried and set aside; its text stays saved.) */}
                    {/* The day's lines: each a label (Meal, Extra, or anything you type) and what
                        it is; lines can be added under the frame and binned. */}
                    {/* Two tables a day: Home on top, Dubai under it, each with its own title bar and Add. */}
                    {(day === "considerations" ? [["consider", undefined, null]] : day === "fri" ? [[day, group, null]] : OWN_DAYS.includes(day) ? [[day, group, "Home"], [`${day}@dubai`, undefined, "Dubai"]] : [["mon", "weekdays", "Home"], ["mon@dubai", undefined, "Dubai"]]).map(([dk, gp, title], ti) => (
                    <div key={dk} className={ti ? "mt-3" : ""}>
                    <div className="border border-neutral-400">
                      {/* Considerations is one table with no title bar, and no Dubai. */}
                      {title && <div className="flex h-[21px] items-center border-b border-neutral-400 px-1.5 text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900" style={{ backgroundColor: "#F4D3CA" }}>
                        {title}
                        {/* Any day but Monday can take Monday's meals, Home and Dubai both. */}
                        {false && (
                          <button
                            onClick={() => setListConfirm({ msg: `Make ${name} the same as Monday?`, ok: "Copy", run: () => copyMonday(day) })}
                            className="ml-auto text-[10px] font-normal normal-case tracking-normal text-[#0f766e] underline underline-offset-2 hover:text-[#0c5e57]"
                          >
                            Copy Monday
                          </button>
                        )}
                      </div>}
                      {rowsOfDay(dk).map((r, mi) => (
                        <div key={r.id} {...dropProps(`nut-${dk}`, mi, (from, to) => saveDayRows(dk, moved(rowsOfDay(dk), from, to)))}>
                        {marker(`nut-${dk}`, mi)}
                        {/* A line labelled "In consideration" stands out: red text on a slightly deeper pink. */}
                        <div className={`flex items-stretch ${mi ? "border-t border-neutral-400" : ""} ${/^\s*in consideration/i.test(r.label || "") ? "bg-[#F4D3CA] [&_textarea]:text-[#C1440E] [&_.meal-box]:text-[#C1440E]" : ""}`}>
                          {/* A wider label that wraps, so a longer name grows the line rather than hiding.
                              Considerations has no label: one long line, then the tools. */}
                          {dk !== "consider" && <div className="w-[100px] shrink-0 border-r border-neutral-400 px-1.5 pt-[3px] pb-[2px]">
                            <GrowText value={r.label || ""} onChange={(t) => saveDayRows(dk, rowsOfDay(dk).map((x) => (x.id === r.id ? { ...x, label: t } : x)))} rows={1} />
                          </div>}
                          <div className="min-w-0 flex-1 px-1.5 pt-[3px] pb-[2px]">
                            <MealText boxRef={(el) => { mealBoxes.current[`${day}-${dk}-${r.key}`] = el; }} value={mealOf(dk, gp, r.key)} onChange={(t) => saveDayMeal(dk, r.key, t)} />
                          </div>
                          {/* The red square, then the grip, then the bin. */}
                          <span className="flex shrink-0 items-start gap-1.5 border-l border-neutral-400 px-1.5 pt-[5px] pb-[4px]">
                            {/* Highlight words in this line, then press: they turn red, or back to black if red. */}
                            <button
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => toggleRed(mealBoxes.current[`${day}-${dk}-${r.key}`], (html) => saveDayMeal(dk, r.key, html))}
                              title="Turn the highlighted words red, or back to black"
                              className="flex h-[11px] w-[11px] shrink-0 items-center justify-center"
                            >
                              <span className="block h-[9px] w-[9px] rounded-[1px] hover:opacity-70" style={{ backgroundColor: INK_RED }} />
                            </button>
                            {grip(`nut-${dk}`, mi, true)}
                            <button onClick={() => setListConfirm({ run: () => saveDayRows(dk, rowsOfDay(dk).filter((x) => x.id !== r.id)) })} title="Remove" className="shrink-0 text-neutral-900 hover:text-[#C1440E]">
                              <Trash2 size={11} />
                            </button>
                          </span>
                        </div>
                        </div>
                      ))}
                      {marker(`nut-${dk}`, rowsOfDay(dk).length)}
                    </div>
                    <button
                      onClick={() => { const key = newId(); saveDayRows(dk, [...rowsOfDay(dk), { id: key, label: "", key }]); }}
                      className="mt-1 flex items-center pl-[7px] text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]"
                    >
                      Add
                    </button>
                    </div>
                    ))}
                  </div>
                )}
                {/* The old Considerations text box is set aside: the lines above replace it. Its text stays saved. */}
                {false && open && day === "considerations" && (
                  <div className="flex items-start gap-2 border-t border-black px-2 py-1 [&_textarea]:text-[#C1440E]" style={{ backgroundColor: "#F4D3CA" }}>
                    <div className="min-w-0 flex-1">
                      <GrowText value={nutrition.considerations || ""} onChange={(t) => saveConsiderations(t)} rows={2} bullets boxRef={considerationsBox} spell />
                    </div>
                    <button
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={toggleBullet}
                      title="Bullet the line the cursor is on"
                      className="shrink-0 text-neutral-900 hover:text-[#9c7c33]"
                    >
                      <List size={14} strokeWidth={2.75} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        {/* Fitness+Lk follows straight on, no grey band before it. */}
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Fitness+Lk", "Fitness+Lk")}
        </div>
        {notesLoaded && fitnessBlock()}
        {/* The grey band, then Monitoring: Focus, Planning and Situation side by side. */}
        <div className="h-[10px] border-t border-black" style={{ backgroundColor: GAP_BG }} />
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Monitoring", "Monitoring")}
        </div>
        {notesLoaded && columnsBlock("monitoring", [["focus", "Focus"], ["planning", "Planning"], ["situation", "Situation"]])}
        {/* Testing, straight after Monitoring, with Diagnostics under it: a title and its
            full Dropbox path on each line. */}
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Testing", "Testing")}
        </div>
        {/* One level down from Testing, so the lighter shade. */}
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: HEADER_BG }}>
          {editLabel("Diagnostics", "Diagnostics")}
        </div>
        {notesLoaded && listBlock("diagnostics")}
        {/* Labs, the same as Diagnostics: one level under Testing. */}
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: HEADER_BG }}>
          {editLabel("Labs", "Labs")}
        </div>
        {notesLoaded && listBlock("labs")}
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Procedures tracking", "Procedures tracking")}
        </div>
        {notesLoaded && lineBlock("procedureTracking")}
        {/* Vaccinations, under Labs: single-column lines for now. */}
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Vaccinations", "Vaccinations")}
        </div>
        {notesLoaded && lineBlock("vaccinations")}
        {/* The grey band, then Insurance: single-column lines, like Vaccinations. */}
        <div className="h-[10px] border-t border-black" style={{ backgroundColor: GAP_BG }} />
        <div className="flex h-[21px] items-center border-t border-black px-2" style={{ backgroundColor: BAR_BG }}>
          {editLabel("Insurance", "Insurance")}
        </div>
        {notesLoaded && lineBlock("insurance")}
        {/* The grey band closes the table, as it opens it. */}
        <div className="h-[10px] border-t border-black" style={{ backgroundColor: GAP_BG }} />
      </div>

      {err && <p className="pt-2 text-[11px] font-semibold text-[#C1440E]">{err}</p>}

      {listConfirm != null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setListConfirm(null)}>
          <div className="w-full max-w-sm border-[5px] bg-white p-6 text-center shadow-2xl" style={{ borderColor: "#C1440E" }} onClick={(e) => e.stopPropagation()}>
            <p className="text-[14px] font-bold uppercase tracking-[0.06em] text-neutral-900 [overflow-wrap:anywhere]">{listConfirm.msg || "Delete this?"}</p>
            <div className="mt-5 flex justify-center gap-3 text-[12px] font-bold uppercase tracking-wide">
              <button
                onClick={() => { if (listConfirm.run) listConfirm.run(); else saveList(listConfirm.key, lists[listConfirm.key].filter((x) => x.id !== listConfirm.id)); setListConfirm(null); }}
                className="border-2 px-5 py-1.5 text-white transition-opacity hover:opacity-80"
                style={{ backgroundColor: "#C1440E", borderColor: "#C1440E" }}
              >
                {listConfirm.ok || "Delete"}
              </button>
              <button onClick={() => setListConfirm(null)} className="border-2 px-5 py-1.5 transition-opacity hover:opacity-70" style={{ borderColor: "#C1440E", color: "#C1440E" }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {noteConfirm != null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setNoteConfirm(null)}>
          <div className="w-full max-w-sm border-[5px] bg-white p-6 text-center shadow-2xl" style={{ borderColor: "#C1440E" }} onClick={(e) => e.stopPropagation()}>
            <p className="text-[14px] font-bold uppercase tracking-[0.06em] text-neutral-900 [overflow-wrap:anywhere]">Delete this?</p>
            <div className="mt-5 flex justify-center gap-3 text-[12px] font-bold uppercase tracking-wide">
              <button
                onClick={() => { saveNotes(notes.filter((x) => x.id !== noteConfirm)); setNoteConfirm(null); }}
                className="border-2 px-5 py-1.5 text-white transition-opacity hover:opacity-80"
                style={{ backgroundColor: "#C1440E", borderColor: "#C1440E" }}
              >
                Delete
              </button>
              <button onClick={() => setNoteConfirm(null)} className="border-2 px-5 py-1.5 transition-opacity hover:opacity-70" style={{ borderColor: "#C1440E", color: "#C1440E" }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

// Add a row or a section under this line, or bin it. Shown on hover only, so the
// table stays clean to read.
// A whole web address, and the site it belongs to, read as "amazon.de".
const isWebAddress = (v) => /^https?:\/\/\S+$/i.test(String(v || "").trim());
const siteName = (v) => {
  try { return new URL(String(v).trim()).hostname.replace(/^www\./, ""); } catch { return String(v); }
};

// A conversation with Claude for Bible questions, under the G entry, and for fashion tips,
// under the Clothes line in Looks. Every question and answer is saved with its entry in
// Supabase, so it is all there next time.
function BibleChat({ chat, onChange, topic = "bible" }) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ask = async () => {
    const question = draft.trim();
    if (!question || busy) return;
    const asked = [...chat, { role: "user", content: question }];
    onChange(asked);
    setDraft("");
    setBusy(true);
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      // A dropped connection is tried once more by itself before giving up.
      const send = () => fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data?.session?.access_token || ""}` },
        body: JSON.stringify({ messages: asked, topic }),
      });
      let r;
      try { r = await send(); } catch {
        await new Promise((ok) => setTimeout(ok, 1500));
        try { r = await send(); } catch { throw new Error("The connection dropped before Claude answered. Please ask again."); }
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Claude could not answer.");
      onChange([...asked, { role: "assistant", content: j.reply }]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    // One white box holds it all: the conversation, then the line to type on. Enter sends,
    // the line empties at once, and the answer appears in the box when it is ready.
    <div className="relative mt-2 border border-black bg-white px-2 py-1">
      {/* Always there, so both chat boxes look the same, empty or not. */}
      <button
        onClick={() => onChange([])}
        // A tiny frame tucked into the box's top right corner, sharing its border.
        className="absolute -right-px -top-px border border-black bg-white px-1.5 text-[10px] leading-[14px] text-neutral-900 hover:text-[#C1440E]"
      >
        Clear
      </button>
      {chat.map((m, i) => (
        // Your questions in bold black; Claude's answers in a strong deep blue, a touch heavier, so they read easily.
        <p key={i} className={`mb-1.5 whitespace-pre-wrap text-[11px] leading-[16px] ${m.role === "user" ? "pr-12 font-bold text-neutral-900" : "font-medium text-[#1e3a8a]"}`}>
          {m.role === "user" ? m.content : linkify(m.content)}
        </p>
      ))}
      {busy && <p className="mb-1.5 text-[11px] italic text-neutral-500">Claude is thinking…</p>}
      {error && <p className="mb-1.5 text-[11px] font-semibold text-[#C1440E]">{error}</p>}
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } }}
        rows={2}
        className={`block w-full resize-none bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none ${chat.length ? "" : "pr-12"}`}
      />
    </div>
  );
}

// Web addresses in an answer become underlined links that open in a new tab.
const linkify = (t) =>
  String(t || "").split(/(https?:\/\/[^\s)\]]+)/g).map((part, k) =>
    /^https?:\/\//.test(part) ? (
      <a key={k} href={part.replace(/[.,;:]+$/, "")} target="_blank" rel="noreferrer" className="break-all underline">
        {part}
      </a>
    ) : (
      part
    )
  );

// Notes written before formatting arrived were plain text; they show the same, line by line.
const plainToHtml = (t) =>
  String(t || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>");

// The Daily page's editing bar over formatted notes: bold, red, bullets and indent, each
// acting on whatever is selected. Uncontrolled, so the cursor never jumps while typing.
const INK_RED = "#B01E2F";
function RichNotes({ html, onChange }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerHTML !== (html || "")) el.innerHTML = html || "";
  }, [html]);
  const run = (cmd, arg) => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false, arg);
    onChange(el.innerHTML);
  };
  // Two colour buttons: one turns the highlighted words red, the other black.
  const red = () => run("foreColor", INK_RED);
  const black = () => run("foreColor", "#171717");
  const btn = "flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]";
  const keep = (e) => e.preventDefault();
  return (
    <>
      <div className="-mx-2 mb-1.5 flex items-center gap-1 border-b border-[#C1440E] px-2 pb-1">
        <button onMouseDown={keep} onClick={() => run("bold")} title="Bold the highlighted words" className="-m-1 flex h-6 w-6 items-center justify-center rounded text-neutral-900 hover:bg-black/5">
          <span className="flex h-3 w-3 -translate-y-px items-center justify-center text-[17px] font-black leading-none">B</span>
        </button>
        <button onMouseDown={keep} onClick={red} title="Turn the highlighted words red" className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5">
          <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: INK_RED }} />
        </button>
        <button onMouseDown={keep} onClick={black} title="Turn the highlighted words black" className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5">
          <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: "#171717" }} />
        </button>
        <button onMouseDown={keep} onClick={() => run("insertUnorderedList")} title="Bullet the selected lines" className={btn}><List size={14} strokeWidth={2.75} /></button>
        <button onMouseDown={keep} onClick={() => run("outdent")} title="Decrease indent" className={btn}><ChevronsLeft size={14} strokeWidth={2.75} /></button>
        <button onMouseDown={keep} onClick={() => run("indent")} title="Increase indent" className={btn}><ChevronsRight size={14} strokeWidth={2.75} /></button>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={(e) => onChange(e.currentTarget.innerHTML)}
        className="rich-line block min-h-[30px] w-full whitespace-pre-wrap break-words text-[11px] leading-[15px] text-neutral-900 outline-none"
      />
    </>
  );
}

// Notes that grow with what is typed, so nothing is ever cut off or scrolls inside.
// `bullets`: a line started with "- " becomes a bullet, Enter starts the next one, and
// Enter on an empty bullet ends the list.
// `spell`: the browser underlines misspelt words (on everywhere in the new table).
// Words that always show in red in a Nutrition line written before colours could be set.
const RED_WORDS = ["and Al Natura bread"];
const escapeHtml = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// A meal line is kept as formatted text. One saved before that was plain words: it reads
// the same, with the red words above already red, and can be changed from there.
const mealHtml = (v) => {
  const t = String(v || "");
  if (/<[a-z/][^>]*>/i.test(t)) return t;
  const re = new RegExp(RED_WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
  let out = "";
  let last = 0;
  for (const m of t.matchAll(re)) {
    out += escapeHtml(t.slice(last, m.index)) + `<span style="color: ${INK_RED};">${escapeHtml(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  return (out + escapeHtml(t.slice(last))).replace(/\r?\n/g, "<br>");
};
// The words of a meal line alone, colours aside, for the backup and spotting an empty day.
const mealWords = (v) => {
  const t = String(v || "");
  return /<[a-z/][^>]*>/i.test(t) ? htmlToLines(t) : t;
};
// Highlighted words in a box turn red, or back to black if they are red already.
const toggleRed = (el, save) => {
  const sel = window.getSelection();
  if (!el || !sel || !sel.rangeCount || sel.isCollapsed || !el.contains(sel.anchorNode)) return;
  document.execCommand("styleWithCSS", false, true);
  const now = String(document.queryCommandValue("foreColor") || "").replace(/\s/g, "");
  const isRed = now === "rgb(176,30,47)" || now === "rgb(193,68,14)";
  document.execCommand("foreColor", false, isRed ? "#171717" : INK_RED);
  save(el.innerHTML);
};
// Pasted words keep their red and black, and nothing else from where they came: no fonts,
// sizes or other colours, and only the words themselves are ever put in the box.
const pastedMealHtml = (source) => {
  const doc = new DOMParser().parseFromString(source, "text/html");
  const SKIP = ["HEAD", "META", "SCRIPT", "STYLE", "TITLE"];
  const BLOCK = ["DIV", "LI", "P", "TR"];
  let out = "";
  const walk = (node, red) => {
    node.childNodes.forEach((n) => {
      if (n.nodeType === 3) {
        // Windows wraps copied words in line breaks of its own: those are not words, and in
        // this box they would show as an indent.
        if (!/\S/.test(n.textContent) && /[\r\n]/.test(n.textContent)) return;
        const t = n.textContent.replace(/\r?\n/g, " ");
        if (t) out += `<span style="color: ${red ? INK_RED : "#171717"};">${escapeHtml(t)}</span>`;
      } else if (n.nodeType === 1 && !SKIP.includes(n.tagName)) {
        if (n.tagName === "BR") { out += "<br>"; return; }
        const own = n.style?.color || n.getAttribute("color");
        walk(n, own ? inkOf(own) === "red" : red);
        if (BLOCK.includes(n.tagName) && n.nextSibling) out += "<br>";
      }
    });
  };
  walk(doc.body, false);
  return out.replace(/^(<br>)+|(<br>)+$/g, "");
};
// A colour as a meal line reads it: both of the page's reds are red, the text colour is black.
const inkOf = (c) => {
  const probe = document.createElement("span");
  probe.style.color = c;
  const rgb = probe.style.color.replace(/\s/g, "");
  if (rgb === "rgb(176,30,47)" || rgb === "rgb(193,68,14)") return "red";
  return !rgb || rgb === "rgb(23,23,23)" ? "black" : rgb;
};
// What a meal line says and how it is coloured, for comparing days: the same words in
// different colours do not match. The colour of a space never shows, so it does not count.
const mealMatchKey = (v) => {
  // Opened with <body> so a starting space is kept: the reader drops one before the body.
  const doc = new DOMParser().parseFromString(`<body>${mealHtml(v)}`, "text/html");
  let out = "";
  let last = "black";
  const walk = (node, ink) => {
    node.childNodes.forEach((n) => {
      if (n.nodeType === 3) {
        for (const ch of n.textContent) {
          if (/\S/.test(ch) && ink !== last) { out += `\u0001${ink}\u0001`; last = ink; }
          out += ch;
        }
      } else if (n.nodeType === 1) {
        if (n.tagName === "BR") { out += "\n"; return; }
        const own = n.style?.color || n.getAttribute("color");
        walk(n, own ? inkOf(own) : ink);
        if (/^(DIV|LI|P)$/.test(n.tagName)) out += "\n";
      }
    });
  };
  walk(doc.body, "black");
  // A space at the start shows, so it counts. Anything after the last word never shows.
  return out.replace(/ /g, " ").trimEnd();
};
// A meal line you type in like any other, whose words can be coloured. It never rewrites
// itself while the caret is in it, so typing never jumps.
function MealText({ value, onChange, boxRef }) {
  const ref = useRef(null);
  const html = mealHtml(value);
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerHTML !== html) el.innerHTML = html;
  }, [html]);
  return (
    <div
      ref={(el) => { ref.current = el; boxRef?.(el); }}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      onInput={(e) => onChange(e.currentTarget.innerHTML)}
      // Pasted words keep their red and black, without another page's fonts or other colours.
      onPaste={(e) => {
        e.preventDefault();
        const source = e.clipboardData.getData("text/html");
        if (source) document.execCommand("insertHTML", false, pastedMealHtml(source));
        else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
      }}
      // Enter starts a new line inside the same box, as before.
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); document.execCommand("insertLineBreak"); } }}
      className="meal-box min-h-[15px] whitespace-pre-wrap break-words text-[11px] leading-[15px] text-neutral-900 outline-none"
    />
  );
}

// oneLine: Enter does not start a new line, and a stray line break left at the end is not shown.
function GrowText({ value: raw, onChange, rows = 2, autoFocus = false, bullets = false, boxRef = null, spell = true, oneLine = false }) {
  const value = oneLine ? String(raw || "").replace(/\n+$/, "") : raw;
  const ref = useRef(null);
  if (boxRef) boxRef.current = ref.current;
  const onKeyDown = (e) => {
    if (oneLine && e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); return; }
    if (!bullets || e.key !== "Enter" || e.shiftKey) return;
    const el = e.currentTarget;
    const at = el.selectionStart;
    const lineStart = value.lastIndexOf("\n", at - 1) + 1;
    const line = value.slice(lineStart, at);
    if (!line.startsWith("• ")) return;
    e.preventDefault();
    // An empty bullet: Enter takes it away and the list ends there.
    const next = line === "• " ? value.slice(0, lineStart) + value.slice(at) : value.slice(0, at) + "\n• " + value.slice(el.selectionEnd);
    const caret = line === "• " ? lineStart : at + 3;
    onChange(next);
    requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = caret; });
  };
  useEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }
  }, [value]);
  // Measured again when the box changes width, so a line never stays taller than its text.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let w = el.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (el.offsetWidth === w) return;
      w = el.offsetWidth;
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <textarea
      ref={(el) => { ref.current = el; if (boxRef) boxRef.current = el; }}
      value={value}
      onChange={(e) => onChange(bullets ? e.target.value.replace(/(^|\n)- /g, "$1• ") : e.target.value)}
      onKeyDown={onKeyDown}
      rows={rows}
      autoFocus={autoFocus}
      spellCheck={spell}
      className="block w-full resize-none bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none"
    />
  );
}

