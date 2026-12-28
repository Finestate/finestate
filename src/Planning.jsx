import { Fragment, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Plus, Minus, Pin, Play, Trash2, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, List, ChevronsRight, ChevronsLeft, X, GripVertical, Calendar, Download, ListPlus } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";
import { DatePicker, parseDate } from "./LegalDocuments.jsx";

// Meetings: dated ones soonest first (by date, then time), then any still waiting for a date,
// then the ticked reminders at the bottom (in the order dragged).
const meetRank = (m) => (m.permanent ? 2 : parseDate(m.date) ? 0 : 1);
const meetTime = (m) => {
  const d = parseDate(m.date);
  if (!d) return 0;
  const [h, mi] = String(m.time || "").split(":").map(Number);
  return Date.UTC(d.y, d.m, d.d, Number.isFinite(h) ? h : 0, Number.isFinite(mi) ? mi : 0);
};
const sortMeetings = (list) => list.slice().sort((a, b) => meetRank(a) - meetRank(b) || (meetRank(a) === 0 ? meetTime(a) - meetTime(b) : 0));

// The code typed straight after a meeting's name: month letter, day, weekday letter, time.
// 25 NOV 2026 (a Wednesday) at 15:00 reads N25W15; at 15:30 it reads N25W1530.
const whenCode = (date, time) => {
  const d = parseDate(date);
  if (!d) return "";
  const day = "SMTWTFS"[new Date(d.y, d.m, d.d).getDay()];
  const [h, mi] = String(time || "").split(":");
  // Morning hours without the leading 0: 9, not 09.
  const t = h == null || h === "" ? "" : `${Number(h)}${mi && mi !== "00" ? mi : ""}`;
  return `${"JFMAMJJASOND"[d.m]}${d.d}${day}${t}`;
};

// A meeting's date and time: the Legal page calendar first, then the hour and the minutes
// in five minute steps, in the same style. Each click saves at once, and the box stays open
// to adjust until it is closed (the X, or a click outside). The date at its top goes back to the calendar.
// Shows the code (N25W1815) when set, or a calendar mark when not.
function MeetWhen({ date, time, onChange }) {
  const [anchor, setAnchor] = useState(null);
  const [picked, setPicked] = useState(null); // the day chosen, showing its time
  const orig = useRef(null); // what it held when opened, put back if the box is bailed out of
  const btn = useRef(null);
  const open = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const height = 240;
    const top = r.bottom + 4 + height > window.innerHeight ? Math.max(4, r.top - 4 - height) : r.bottom + 4;
    setAnchor({ top, left: Math.min(r.left, window.innerWidth - 236) });
    setPicked(null);
    orig.current = { date: date || "", time: time || "" };
  };
  const close = () => { setAnchor(null); setPicked(null); };
  // The X: nothing picked this time is kept.
  const bail = () => { if (orig.current) onChange(orig.current.date, orig.current.time); close(); };
  const code = whenCode(date, time);
  const [curH, curM] = String(time || "").split(":");
  const pill = (on) => `h-6 rounded text-[11px] transition-colors ${on ? "font-bold text-white" : "text-neutral-700 hover:bg-white"}`;
  const on = { backgroundColor: "#9c7c33" };
  return (
    <>
      <button ref={btn} type="button" onClick={() => (anchor ? close() : open())} title="Pick a date and time" className="flex h-[15px] shrink-0 items-center whitespace-nowrap leading-[15px] hover:opacity-70">
        {code || <Calendar size={11} className="text-neutral-400" />}
      </button>
      {/* A day picked keeps the time already set. */}
      {anchor && !picked && <DatePicker bg={SETUP_BG} markToday mondayFirst value={date} anchor={anchor} onClose={close} onPick={(v) => { setPicked(v); onChange(v, time || ""); }} onClear={() => { onChange("", ""); close(); }} />}
      {anchor && picked && (
        <>
          {/* Only Set (keep) or the X (bail out) closes it: a click outside does nothing. */}
          <div className="fixed inset-0 z-[70]" />
          <div className="fixed z-[80] w-56 rounded-lg border border-neutral-200 p-2 shadow-xl" style={{ top: anchor.top, left: anchor.left, backgroundColor: SETUP_BG }}>
            <div className="flex items-center justify-between border-b border-neutral-200 px-1 pb-1.5">
              <button type="button" onClick={() => setPicked(null)} title="Back to the calendar" className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-neutral-700 hover:text-[#9c7c33]"><ChevronLeft size={13} strokeWidth={2.5} className="text-[#9c7c33]" />{picked}</button>
              <RedX onClick={bail} />
            </div>
            {/* Thin lines part the day, the hours and the minutes. */}
            <div className="grid grid-cols-6 gap-0.5 border-b border-neutral-200 py-1.5">
              {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")).map((h) => (
                <button key={h} type="button" onClick={() => onChange(picked, `${h}:${curM || "00"}`)} className={pill(curH === h)} style={curH === h ? on : undefined}>{Number(h)}</button>
              ))}
            </div>
            <div className="grid grid-cols-6 gap-0.5 border-b border-neutral-200 py-1.5">
              {Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0")).map((x) => (
                <button key={x} type="button" onClick={() => onChange(picked, `${curH || "09"}:${x}`)} className={pill(curH != null && curH !== "" && (curM || "00") === x)} style={curH && (curM || "00") === x ? on : undefined}>:{x}</button>
              ))}
            </div>
            {/* No time: the date alone, with any time cleared. Set closes it; each pick is already saved. */}
            <div className="flex items-center justify-between pt-1.5">
              <button type="button" onClick={() => onChange(picked, "")} className={`rounded px-2 leading-[17px] ${pill(!curH)}`} style={!curH ? on : undefined}>No time</button>
              <button type="button" onClick={close} className="rounded px-3 text-[11px] font-bold leading-[17px] text-white hover:opacity-80" style={{ backgroundColor: "#9c7c33" }}>Set</button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

// The meeting setup boxes share one soft tint, so they stand apart from the page.
const SETUP_BG = "#FFF1D6";
// Close: a red ring with a red X, on no fill.
const RedX = ({ onClick }) => (
  <button type="button" onClick={onClick} title="Close" className="box-border flex aspect-square h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#C1440E] bg-transparent p-0 leading-none text-[#C1440E] hover:opacity-70">
    <X size={9} strokeWidth={3} className="block" />
  </button>
);

// How a meeting reads, all written together: name, location, then its date and time code.
const meetLabel = (m) => `${m.name || ""}${m.location || ""}${m.permanent ? "" : whenCode(m.date, m.time)}`;

// The + opens this little table: name, location, date and time, and a tick for a recurring one.
// Clicking a meeting opens it again to change it.
function MeetForm({ anchor, init, onSave, onClose }) {
  const [f, setF] = useState(() => ({ name: "", location: "", date: "", time: "", permanent: false, ...init }));
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = () => { if (String(f.name).trim()) onSave({ ...f, name: f.name.trim(), location: String(f.location || "").trim() }); };
  const keys = (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } if (e.key === "Escape") onClose(); };
  // It grows with what is typed, so it slides up whenever it would run off the foot of the screen.
  const box = useRef(null);
  const [top, setTop] = useState(anchor.top);
  useEffect(() => {
    if (box.current) setTop(Math.max(4, Math.min(anchor.top, window.innerHeight - 4 - box.current.offsetHeight)));
  }, [f, anchor.top]);
  const row = "grid min-h-[21px] grid-cols-[86px_minmax(0,1fr)] items-start border-b border-neutral-200 py-[2px]";
  const label = "whitespace-nowrap text-[11px] font-bold leading-[15px] text-neutral-500";
  // A long entry runs on to the next line, so all of it always shows.
  const field = (k, first) => (
    <span className="flex min-w-0 rounded-sm bg-white px-1 text-[11px] font-semibold leading-[15px] text-neutral-700">
      <AutoTextarea
        autoFocus={first}
        onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
        value={f[k] || ""}
        wrap="[overflow-wrap:anywhere]"
        onChange={(e) => set(k, e.target.value.replace(/\r?\n/g, " "))}
        onKeyDown={keys}
        className="whitespace-pre-wrap bg-transparent leading-[15px] outline-none [overflow-wrap:anywhere]"
      />
    </span>
  );
  return (
    <>
      {/* Only Save or the X closes it: a click outside keeps everything typed. */}
      <div className="fixed inset-0 z-[60]" />
      <div ref={box} className="fixed z-[65] max-h-[calc(100vh-8px)] w-80 overflow-y-auto rounded-lg border border-neutral-200 px-2 pb-2 pt-1 shadow-xl" style={{ top, left: anchor.left, backgroundColor: SETUP_BG }}>
        <div className="flex h-[21px] items-center justify-between border-b border-neutral-200">
          <span className="text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-700">Meeting</span>
          <RedX onClick={onClose} />
        </div>
        <div className={row}><span className={label}>Name</span>{field("name", true)}</div>
        <div className={row}><span className={label}>Location</span>{field("location", false)}</div>
        {!f.permanent && (
          <div className={row}><span className={label}>Date and time</span><span className="flex text-[11px] font-semibold text-neutral-700"><MeetWhen date={f.date} time={f.time} onChange={(d, t) => setF((x) => ({ ...x, date: d, time: t }))} /></span></div>
        )}
        <div className={row}>
          <span className={label}>Recurring</span>
          <input type="checkbox" checked={!!f.permanent} onChange={(e) => set("permanent", e.target.checked)} className="mt-[2px] block h-[10px] w-[10px] cursor-pointer" style={{ accentColor: "#C1440E" }} />
        </div>
        {/* What it will read as on the list. */}
        <div className="whitespace-pre-wrap pt-1 text-[11px] font-semibold leading-[15px] [overflow-wrap:anywhere] text-neutral-700">{meetLabel(f) || " "}</div>
        <div className="flex justify-end gap-1.5 pt-1">
          <button type="button" onClick={save} disabled={!String(f.name).trim()} className="rounded px-2 text-[11px] font-bold leading-[17px] text-white disabled:opacity-40" style={{ backgroundColor: "#9c7c33" }}>Save</button>
        </div>
      </div>
    </>
  );
}

// Blank editable table – exact dimensions/fonts of the Silxops MD-area table.
// Rows are header / subheader / text. Colours step brightest → lowest (title → header → sub-header).
// Same ramp as the Costs table: darkest gold on the main title bars, then down.
const BAR_BG = "#F2C46D";     // main title bar – darkest
const HEADER_BG = "#FFE4B3";  // one step down
const SUBHEAD_BG = HEADER_BG; // sub-titles sit one shade below a main header
const GOLD = "#9c7c33";
const ROWS_KEY = "finestate.planning.rows";
const TITLE_KEY = "finestate.planning.title";
const TODO_LINES_KEY = "finestate.planning.todoLines";
const TODO_OPEN_KEY = "finestate.planning.todoOpen";
const MEETINGS_KEY = "finestate.planning.meetings";
const TODO_ANCHOR_KEY = "finestate.planning.todoAnchor";
const POINTS_KEY = "finestate.planning.points";
const COLLAPSED_KEY = "finestate.planning.collapsed";
const TWOCOL_KEY = "personal-order"; // row id in the private admin_docs table
const NOTES_KEY = "finestate.planning.notes"; // department notes, one per company board
const PLAN_KEY = "planning"; // the whole page, kept in the private admin_docs table

// The lists that sit under the daily area, side by side, under one folding bar.
// The gold Hyper-prios box: its frame is painted inside the text's own height, so it sits
// 2px slimmer than a real border would make it, still even above and below.
const GOLD_LINE = "linear-gradient(#C9A24A,#C9A24A)";
const GOLD_BOX = {
  background: `${GOLD_LINE} top / 100% 1px no-repeat, ${GOLD_LINE} bottom / 100% 1px no-repeat, ${GOLD_LINE} left / 1px 100% no-repeat, ${GOLD_LINE} right / 1px 100% no-repeat, #FFF3D6`,
};
// The fixed boxes in Master's notes, top to bottom.
const NOTE_BOXES = [["temp", "Temp regrouping"], ["master", "Master"], ["silx", "Silx"], ["says", "Says"], ["servefast", "Servefast"], ["fin", "Finestate"]];
const TWOCOLS = [["errands", "General list"], ["hf", "HF list"]];
const PERSONAL_ID = "personal-order";
// A tick lives on one day line. Older saves ticked the list itself, and those count
// as ticks on the first line.
const isPicked = (r, lineIdx) => (r?.pick ? !!r.pick[lineIdx] : lineIdx === 0 && !!r?.picked);

// Two identical checklist lines under the Daily routine heading: today, and the
// next day being planned while today is still in front of you.
// These fixed points are maintained here in code – ask for changes when they shift.
const TODO_CORE = [
  { code: "A-HEIEDR" },
  { code: "B-SIDR" },
  { code: "C-SYDR" },
  { code: "D-SFDR" },
];

const TODO_REST = [
  { code: "G (textaudiorecordaitalkwritegrammarongo)" },
  { code: "W (perhetab)" },
  { code: "M (twicedaily)" },
  { code: "SC (CCEDB)" },
  { code: "Safetyaudit" },
  { code: "Ycfoodmd ()" },
  { code: "Hydrateheavily" },
  { code: "Mailcheck" },
  { code: "Gardening" },
  { code: "Houseimprovementsseebelow" },
  { code: "Garbagerun" },
  { code: "Personalitemsandofficecleanadminfilesbasketbinders" },
  { code: "Financesexcelsppocketmoneycoins" },
  { code: "Photosoffalldevicestodropbox" },
  { code: "Groom" },
  { code: "Deepgroom" },
  { code: "Haircut" },
  { code: "Socialyfastlft" },
  { code: "Martinvisit" },
  { code: "Defensemuaythaigrappling" },
  { code: "Cmeditatetalkshometherresearchther" },
  { code: "Passportsexpirychecks" },
  { code: "Dxbrentpay" },
  { code: "Csupplementscheck" },
  { code: "Medssupplementstakeandprep" },
  { code: "Setupfornextday" },
  { code: "Errandsprios ()" },
  { code: "Sleepeight" },
];

const TODO_ITEMS = [...TODO_CORE, ...TODO_REST];

// Spacing before a bracket is whatever was typed, never touched here.

// Points that gained brackets to type into after they were first saved.
const FILLABLE = ["Ycfoodmd"];
const addBrackets = (s) => (FILLABLE.includes(String(s || "").trim()) ? `${String(s).trim()} ()` : s);
const fixCode = (s) => addBrackets(s);

const emptyLine = () => ({ codes: [], meetings: [], fills: {} });
// Older saves held a bare array of codes.
const normaliseLine = (l) =>
  Array.isArray(l) ? { codes: l, meetings: [], fills: {} } : { codes: l?.codes || [], meetings: l?.meetings || [], fills: l?.fills || {}, extras: l?.extras || {}, ...(l?.reviewall ? { reviewall: true } : {}), ...(l?.pins?.length ? { pins: l.pins } : {}) };

// Insert options: the bottom of the table can start a new section, a section's own
// add bar only offers the two row kinds that live inside it.
const ALL_TYPES = [["Header", "header"], ["Row", "text"]];
const SECTION_TYPES = [["Header", "header"], ["Row", "text"]];

let _idc = 0;
const newId = () => "p" + Date.now().toString(36) + "-" + (_idc++);
// An open sub list is saved as board-line-pointId. The point's id holds a dash of its own,
// so the board and the line are the first two parts.
const subLineOf = (key) => key.split("-").slice(0, 2).join("-");

// Each visual line needs its own block element, otherwise the browser cannot
// bullet or indent one line at a time.
const toBlocks = (html) => {
  const h = String(html || "");
  // Already in blocks (anything typed since rich editing): leave it alone, or the
  // empty-line markers get split apart and blank lines vanish on refresh.
  if (/<(div|p|ul|ol|li|blockquote)\b/i.test(h)) return h;
  if (!/<br\s*\/?>/i.test(h)) return h;
  return h.split(/<br\s*\/?>/i).map((part) => `<div>${part.trim() ? part : "<br>"}</div>`).join("");
};

const escapeHtml = (s) =>
  String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// A row of rich text. Uncontrolled on purpose: React never rewrites the markup while
// you type, so the caret stays put and part-line bold survives.
// `plainBack`: no words carry a background of their own. Text pasted from elsewhere brings
// one, and what is typed beside it picks it up, showing as white around the words.
const clearBacks = (el) => {
  el.querySelectorAll('[style*="background"]').forEach((x) => {
    x.style.background = "";
    if (!x.getAttribute("style")) x.removeAttribute("style");
  });
};
// No outside fonts: any font, size, spacing or height brought in from elsewhere is dropped,
// so every word shows in the site's own font. Bold and the red and black inks stay.
const clearFonts = (el) => {
  el.querySelectorAll("[style]").forEach((x) => {
    ["font-family", "font-size", "line-height", "letter-spacing", "font-style", "font-variant", "text-transform"].forEach((p) => x.style.removeProperty(p));
    if (!x.getAttribute("style")) x.removeAttribute("style");
  });
  el.querySelectorAll("font[face], font[size]").forEach((x) => { x.removeAttribute("face"); x.removeAttribute("size"); });
};
// Pasting always brings the words only, as plain text, never their look.
const pastePlain = (e) => {
  e.preventDefault();
  const t = e.clipboardData?.getData("text/plain") || "";
  document.execCommand("insertText", false, t);
};
function RichLine({ html, onInput, onFocus, onEnter, innerRef, className, plainBack = false }) {
  const ref = useRef(null);
  // Follows text that arrives after the first render, such as a load from storage,
  // but never rewrites itself while the caret is in it.
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerHTML !== (html || "")) el.innerHTML = html || "";
    if (el && plainBack) clearBacks(el);
    if (el) clearFonts(el);
  }, [html, plainBack]);
  return (
    <div
      ref={(el) => { ref.current = el; if (innerRef) innerRef(el); }}
      contentEditable
      suppressContentEditableWarning
      onPaste={pastePlain}
      onInput={(e) => { if (plainBack) clearBacks(e.currentTarget); clearFonts(e.currentTarget); onInput(e.currentTarget.innerHTML); }}
      onFocus={onFocus}
      className={className}
    />
  );
}

// Text between a point's brackets. It hugs its words exactly – no padding either
// side – and stays uncontrolled so the caret never jumps while typing.
// A column title that looks like plain text. A click lets it be retyped; Enter or a click
// away keeps it. Left empty, it goes back to its usual name.
function EditTitle({ text, onSave }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }, [on]);
  return (
    <span
      ref={ref}
      contentEditable={on}
      suppressContentEditableWarning
      spellCheck={false}
      onClick={(e) => { e.stopPropagation(); if (!on) setOn(true); }}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === "Escape") { e.currentTarget.textContent = text; e.currentTarget.blur(); }
      }}
      onBlur={(e) => { setOn(false); const t = e.currentTarget.textContent.trim(); if (t !== text) onSave(t); }}
      className={`outline-none ${on ? "cursor-text" : "cursor-pointer"}`}
    >
      {text}
    </span>
  );
}

function FillText({ text, onChange }) {
  const ref = useRef(null);
  // Follows changes made elsewhere, such as ticking a personal order line, but
  // never rewrites itself while the caret is in it.
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.textContent !== (text || "")) el.textContent = text || "";
  }, [text]);
  return (
    <span
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      onInput={(e) => onChange(e.currentTarget.textContent)}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
      className="inline-block min-w-[1px] whitespace-pre text-[#B01E2F] outline-none"
    />
  );
}

// Rich notes saved as HTML, read back as plain lines for a backup file.
const htmlToLines = (html) => {
  const box = document.createElement("textarea");
  box.innerHTML = String(html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "");
  return box.value.replace(/\n{3,}/g, "\n\n").trim();
};
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// Put the caret at the end of an editable span.
const focusEnd = (el) => {
  if (!el) return;
  el.focus();
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(false);
  const s = window.getSelection();
  s.removeAllRanges();
  s.addRange(r);
};

// A personal order line. Uncontrolled so the caret stays put, and it wraps onto as
// many lines as the words need – nothing is ever cut off.
function WrapLine({ text, onChange, className }) {
  const ref = useRef(null);
  // Follows text that arrives later, such as a load from Supabase, but never
  // rewrites itself while the caret is in it.
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.textContent !== (text || "")) el.textContent = text || "";
  }, [text]);
  return (
    <span
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      onInput={(e) => onChange(e.currentTarget.textContent)}
      // Tab steps a line in, rather than jumping out of the field.
      onKeyDown={(e) => {
        if (e.key !== "Tab") return;
        e.preventDefault();
        document.execCommand("insertText", false, "    ");
        onChange(e.currentTarget.textContent);
      }}
      className={className}
    />
  );
}

// The daily group: one top bar, then a board per company underneath, each with its
// own pair of mirrored day lines, meetings and points.
const BOARDS = [
  ["master", "Prep"],
  ["silx", "Silx"],
  ["says", "Says"],
  ["servefast", "Servefast"],
  // HEIE's own board, at the foot: Prios, Non-prios and a notes field.
  ["fin", "Finestate"],
];
// Boards whose dropdown is Prios, Non-prios and notes: no hyper-prios.
const SINGLE_BOARDS = ["fin"];
// Ticked lines write themselves into the Errandsprios brackets. Set to false to switch it off entirely.
// Off: On plate and HF order no longer have tick boxes, so nothing writes into those brackets.
const ERRANDS_AUTOFILL = false;
// Errands+Reminders entries always end in a space and brackets.
const ERRAND_BRK = /\s\([^)]*\)\s*$/;
const withBrk = (c) => c.replace(/\s*\(?\s*\)?\s*$/, "") + " ()";
// Every ticked line in Errands prios or H+F order feeds the brackets, joined by a dash, no
// spaces. Unticking takes it back out; the line itself stays in its list.
// The errands brackets hold just the ticked lines ("seebelow" now sits in the point's own name).
const bracketText = (lists, lineIdx) => tickedText(lists, lineIdx);
const tickedText = (lists, lineIdx) =>
  TWOCOLS.flatMap(([k]) => (lists[k] || []).filter((r) => isPicked(r, lineIdx)).map((r) => String(r.text || "").trim()))
    .filter(Boolean)
    .join("-");
// Boards whose first column is Hyper-prios only, no Regular prios.
const HYPER_ONLY = ["silx", "says", "servefast", "fin"];
// Which point groups a dropdown column holds, top to bottom.
// Says Media splits each column into its brands: Says Media itself, then Says, then Dubai
// Says. Dubai Says keeps the points it always had (the original groups).
// The Says Media and Says sections are set aside: only Dubai Says shows. Their entries stay saved.
const BRAND_GROUPS = { says: { core: ["hyper"], rest: ["rest"] } };
// Whether a group has a box in the dropdown; a set aside one stays off the day line too.
const isShown = (b, g) => !BRAND_GROUPS[b] || [...BRAND_GROUPS[b].core, ...BRAND_GROUPS[b].rest].includes(g);
const BRAND_LABELS = { mediaHyper: "Says Media", mediaRest: "Says Media", saysHyper: "Says", saysRest: "Says", hyper: "Dubai Says", rest: "Dubai Says" };
const HYPER_GROUPS = ["mediaHyper", "saysHyper", "hyper"];
// Says Media ticks each section on its own: the same name in Says Media, Says and Dubai Says
// is three separate ticks. Elsewhere a tick is just the point's name.
const SECTION_OF = { mediaHyper: "SM", mediaRest: "SM", saysHyper: "SY", saysRest: "SY", hyper: "DS", rest: "DS" };
const tickKey = (b, g, code) => (BRAND_GROUPS[b] && SECTION_OF[g] ? `${SECTION_OF[g]}|${code}` : code);
// The Says Media day line: one row per section, each with its short tag, prios first.
const BRAND_ROWS = [["DS", ["hyper", "rest"]]];
// "errand": Finestate's own Errands column, between Meetings and Y.
const REST_GROUPS = ["errand", "mediaRest", "saysRest", "rest"];
const colGroups = (b, col) => col === "errand" ? ["errand"] :
  BRAND_GROUPS[b] ? BRAND_GROUPS[b][col] :
  col === "rest" ? ["rest"] : b === "master" ? ["core"] : HYPER_ONLY.includes(b) ? ["hyper"] : ["hyper", "core"];
// They were first called "Daily master" and so on; saved rows are renamed on load.
const OLD_LABELS = { "DAILY MASTER": "Prep", "MASTER": "Prep", "HEIE": "Finestate" };
// Only Prep carries a bar now; the company boards hang underneath it unlabelled.
const OLD_BARS = ["DAILY SILX", "DAILY SAYS", "DAILY SERVEFAST", "SILX", "SAYS", "SERVEFAST"];
const DAILY_GROUP = "Daily";
// What an empty day line shows, so the four boards still read apart at a glance.
const BOARD_TAGS = { master: "Master", silx: "Silx", says: "Says", servefast: "Servefast", fin: "Finestate" };
// A solid burgundy for the marks on a meeting, so they read clearly.
const MEETING_ICON = "#7B1E3A";
// The faintest wash of the table red, behind every pair of day lines.
const DAY_BG = "#FBEFEC";
// The Notes dropdown at the top of Today: its own light shade, and a column per business.
const NOTES_BG = "#EEF7EE";
const TODAY_NOTES = [["master", "Master"], ["silx", "Silx"], ["says", "Says"], ["servefast", "Servefast"], ["heie", "Finestate"]];
// Only Master plans meetings; the company boards are just their two point columns.
const MEETING_BOARDS = ["master"];
// On a company day line only the short code shows: "FI (financials)" reads as FI.
const shortCode = (c) => String(c || "").split("(")[0].trim();
// What was in its brackets: "FI (financials)" gives financials.
const codeBrackets = (c) => String(c || "").match(/\((.*)\)/)?.[1].trim() || "";
// A short code that shows what was in its brackets in a small box while hovered. The hover
// is kept in here, and the box is fixed to the screen, so it is never cut off by the table.
function CodeHint({ hint, onClick, title, className, children }) {
  const [at, setAt] = useState(null);
  const show = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    // Right beside the letters, on their line; on the left of them if the screen runs out.
    const flip = r.right + 324 > window.innerWidth;
    setAt({ left: flip ? r.left - 4 : r.right + 4, top: r.top + r.height / 2, flip });
  };
  return (
    <span
      onClick={onClick}
      onMouseEnter={hint ? show : undefined}
      onMouseLeave={hint ? () => setAt(null) : undefined}
      title={hint ? undefined : title}
      className={className}
    >
      {children}
      {/* Hung off the page itself: the day line's hover shade would otherwise throw it out of place. */}
      {at && createPortal(
        <span
          className="pointer-events-none z-[90] max-w-[320px] rounded bg-neutral-900 px-1.5 py-0.5 text-[11px] font-semibold leading-[15px] text-white"
          style={{ position: "fixed", left: at.left, top: at.top, transform: at.flip ? "translate(-100%, -50%)" : "translateY(-50%)" }}
        >
          {hint}
        </span>,
        document.body
      )}
    </span>
  );
}
const shortLine = (prios, rest) =>
  [prios.length ? `(${prios.map(shortCode).join("-")})` : "", rest.map(shortCode).join("-")]
    .filter(Boolean)
    .join("-");
// What the two point columns are called on each board, blank where they need no label.
const GROUP_LABELS = {
  master: ["", ""],
  silx: ["Prios", "Non-prios"],
  says: ["Prios", "Non-prios"],
  servefast: ["Prios", "Non-prios"],
  fin: ["Prios", "Non-prios"],
};
// Points a board starts with, taken from the site it came from.
const BOARD_SEEDS = {
  silx: {
    core: ["FI (finances)", "CS (clientservices)", "YU (youandteamclientupdates)", "BD (businessdevelopment)", "TM (talentmanagement)", "OW (operationswebsite)"],
    rest: [
      "EU (emaillistupdates)", "CR (creativerefresh)", "WS (workflownewmonthsetups)", "OP (organictrafficpurchases)",
      "RE (reporting)", "TB (thirdpartybilling)", "SS (samirsalary)", "FR (freelancerinvoicesubmissionreminder)",
      "AP (accountspayablesilxsays)", "AR (accountsreceivable)", "CP (creditcardpayment)", "IN (invoicing)",
      "NM (newmonthsetup)", "VA (vat)", "MF (monthlyfinancials)", "MP (mdpayment)", "DS (dibtoswissquote)",
      "DM (dibtomortgagepayment)", "FU (financialworksheetupdates)", "NY (newtaxyearsetup)", "TF (taxfilings)",
    ],
  },
  says: {
    core: [
      "RE (contentpeoplecantwaittowatchworkonbusinessnotinit)", "FI (financials)",
      "SC (dropboxdesktopbookmarkswhatasappemailsdepartmentnotessaysopsf)", "TM (teammeets)",
      "PR (production)", "OW (operationswebsite)", "MA (marcomms)", "SA (sales)",
      "HR (dubaisateamsofficesstudios)", "LE (licensespermitslawyers)",
    ],
    rest: [],
  },
};
const DAILY_SECTIONS = [BOARDS[0][1]];
const boardOf = (r) => {
  const t = String(r?.text || "").trim().toUpperCase();
  const hit = BOARDS.find(([, label]) => label.toUpperCase() === (t === "HEIE" ? "FINESTATE" : t));
  return hit ? hit[0] : null;
};
// Master keeps the original storage keys so nothing already saved moves.
const keyFor = (base, b) => (b === "master" ? base : `${base}.${b}`);
const readJson = (key, fallback) => {
  try { const p = JSON.parse(localStorage.getItem(key) || "null"); return p == null ? fallback : p; } catch { return fallback; }
};
const loadBoards = () => {
  const out = {};
  for (const [b] of BOARDS) {
    const savedLines = readJson(keyFor(TODO_LINES_KEY, b), null);
    // Every board keeps the house spacing: one space before an opening bracket.
    const styleCode = fixCode;
    const lines = Array.isArray(savedLines) && savedLines.length === 2
      ? savedLines.map(normaliseLine).map((l) => ({
          ...l,
          codes: l.codes.map(styleCode),
          // Anything typed in brackets follows its code to the new spelling.
          fills: Object.fromEntries(Object.entries(l.fills || {}).map(([c, v]) => [styleCode(c), v])),
        }))
      : [emptyLine(), emptyLine()];
    const style = styleCode;
    const savedPoints = readJson(keyFor(POINTS_KEY, b), null);
    const points = savedPoints && Array.isArray(savedPoints.core) && Array.isArray(savedPoints.rest)
      ? { core: savedPoints.core.map((x) => ({ ...x, code: style(x.code) })), rest: savedPoints.rest.map((x) => ({ ...x, code: style(x.code) })) }
      // A board arrives with the points its site already used, where I have them.
      : b === "master"
        ? { core: TODO_CORE.map((it) => ({ id: newId(), code: it.code })), rest: TODO_REST.map((it) => ({ id: newId(), code: it.code })) }
        : BOARD_SEEDS[b]
          ? { core: BOARD_SEEDS[b].core.map((c) => ({ id: newId(), code: style(c) })), rest: BOARD_SEEDS[b].rest.map((c) => ({ id: newId(), code: style(c) })) }
          : { core: [], rest: [] };
    const meetings = readJson(keyFor(MEETINGS_KEY, b), []);
    let open = null;
    try { const v = localStorage.getItem(keyFor(TODO_OPEN_KEY, b)); open = v == null || v === "" ? null : Number(v); } catch {}
    let notes = "";
    try { notes = localStorage.getItem(keyFor(NOTES_KEY, b)) || ""; } catch {}
    out[b] = { lines, points, meetings: Array.isArray(meetings) ? meetings : [], open, notes };
  }
  return out;
};
// The Daily bar keeps its place at the top; the four board headings follow it in
// order, and any blank filler row left from an earlier layout is dropped.
const withDailySections = (rawList) => {
  const nameOf = (r) => String(r?.text || "").trim().toUpperCase();
  const list = rawList.map((r) =>
    r.type !== "text" && OLD_LABELS[nameOf(r)] ? { ...r, text: OLD_LABELS[nameOf(r)] } : r
  );
  const isBoardHead = (r) => r && r.type !== "text" && DAILY_SECTIONS.some((n) => n.toUpperCase() === nameOf(r));
  const isDailyHead = (r) => r && r.type !== "text" && nameOf(r) === DAILY_GROUP.toUpperCase();
  // Anything the old layout inserted under a board heading was a placeholder.
  const strippedBars = list.filter((r) => r.type === "text" || !OLD_BARS.includes(nameOf(r)));
  const cleaned = strippedBars.filter((r, i) => {
    if (r.type !== "text") return true;
    const prev = strippedBars[i - 1];
    return !(isBoardHead(prev) && !String(r.text || "").trim() && !String(r.html || "").replace(/<[^>]*>/g, "").trim());
  });
  let out = cleaned;
  // The old Daily heading carried the checklist; it becomes the group bar.
  let dailyIdx = out.findIndex(isDailyHead);
  if (dailyIdx < 0) {
    let anchorId = null;
    try { anchorId = localStorage.getItem(TODO_ANCHOR_KEY); } catch {}
    dailyIdx = out.findIndex((r) => r.id === anchorId);
    if (dailyIdx < 0) {
      out = [{ id: newId(), type: "header", text: DAILY_GROUP }, ...out];
      dailyIdx = 0;
    } else {
      out = out.map((r, i) => (i === dailyIdx ? { ...r, text: DAILY_GROUP } : r));
    }
  }
  // Each board heading sits under the Daily bar, in board order.
  let at = dailyIdx + 1;
  for (const label of DAILY_SECTIONS) {
    const found = out.findIndex((r) => r.type !== "text" && nameOf(r) === label.toUpperCase());
    if (found < 0) {
      out = [...out.slice(0, at), { id: newId(), type: "header", text: label }, ...out.slice(at)];
    }
    at = out.findIndex((r) => r.type !== "text" && nameOf(r) === label.toUpperCase()) + 1;
  }
  // Department notes live at the foot of each board's dropdown now, so any leftover
  // heading in the table goes, its lines having been moved across.
  for (let i = out.length - 1; i >= 0; i--) {
    const r = out[i];
    if (r.type === "text" || !/^DEPARTMENT ?NOTES$/.test(nameOf(r))) continue;
    let end = i + 1;
    while (end < out.length && out[end].type === "text") end++;
    out = [...out.slice(0, i), ...out.slice(end)];
  }
  // Sorting notes has moved out of this table; the empty heading goes with it, but
  // only while nothing is written under it.
  const sortIdx = out.findIndex((r) => r.type !== "text" && /sorting/i.test(String(r.text || "")));
  if (sortIdx >= 0) {
    let end = sortIdx + 1;
    while (end < out.length && !isBoardHead(out[end]) && !isDailyHead(out[end])) end++;
    const written = out
      .slice(sortIdx + 1, end)
      .some((r) => String(r.text || "").trim() || String(r.html || "").replace(/<[^>]*>/g, "").trim());
    if (!written) out = [...out.slice(0, sortIdx), ...out.slice(end)];
  }
  return out;
};

// A box as tall as its words. A hidden copy of the text sits in the same spot and sets
// the height, so it always grows a line when the words wrap, whatever the width.
// boxRef hands the box itself to whoever needs to focus it.
// A bullet takes the colour of the words on its line: all red, a red bullet, all black, a black one.
// Mixed lines keep the plain text colour.
function tintBullets(el) {
  if (!el) return;
  el.querySelectorAll("li").forEach((li) => {
    li.style.color = "";
    const colours = new Set();
    const walk = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      // Only this line's own words, not a list stepped in under it.
      if (n.parentElement.closest("li") !== li) continue;
      colours.add(getComputedStyle(n.parentElement).color);
    }
    const one = colours.size === 1 ? [...colours][0] : null;
    if (one && one !== getComputedStyle(li).color) li.style.color = one;
    if (!li.getAttribute("style")) li.removeAttribute("style");
  });
}

function AutoTextarea({ value, boxRef, className = "", wrap = "break-all", fit = false, ...props }) {
  return (
    // `fit`: only as wide as its words, so something can sit right after them.
    <span className={`grid ${fit ? "min-w-[6px]" : "min-w-0 flex-1"}`}>
      <span aria-hidden className={`invisible col-start-1 row-start-1 whitespace-pre-wrap ${wrap} leading-[15px]`}>
        {String(value || "") + "​"}
      </span>
      <textarea ref={boxRef} value={value} rows={1} {...(fit ? { cols: 1 } : {})} {...props} className={`col-start-1 row-start-1 h-full w-full resize-none overflow-hidden p-0 ${className}`} />
    </span>
  );
}

// How far a checklist point or list line is stepped in. Older saves only knew in or
// out (`sub`), so an indented one from before reads as one step.
const MAX_LEVEL = 4;
const levelOf = (x) => (Number.isFinite(x?.level) ? x.level : x?.sub ? 1 : 0);
// A line and everything stepped in under it travel together, so a group head never
// leaves its group behind. `to` is the gap it is dropped into, counted before the move.
const blockEnd = (list, from) => {
  const lv = levelOf(list[from]);
  let end = from + 1;
  while (end < list.length && levelOf(list[end]) > lv) end++;
  return end;
};
const moveBlock = (list, from, to) => {
  const end = blockEnd(list, from);
  if (to >= from && to <= end) return list; // dropped onto itself
  const block = list.slice(from, end);
  const rest = [...list.slice(0, from), ...list.slice(end)];
  rest.splice(to > from ? to - block.length : to, 0, ...block);
  return rest;
};
// A line with stepped-in lines right under it heads a group: it can be closed and
// opened, and closing it hides everything under it until the next line at its level.
const isHead = (list, i) => i + 1 < list.length && levelOf(list[i + 1]) > levelOf(list[i]);
const hiddenRows = (list) => {
  const hidden = new Set();
  let closedAt = null;
  list.forEach((r, i) => {
    if (closedAt != null && levelOf(r) > closedAt) { hidden.add(r.id); return; }
    closedAt = null;
    if (r.closed && isHead(list, i)) closedAt = levelOf(r);
  });
  return hidden;
};
// Only the SC (CCEDB) point has the notes dropdown and the trimmable red letters.
const hasNotes = (p) => /^SC\s*\(CCEDB/i.test(String(p?.code || "").trim());
// A small text box that grows with its text. A line starting "- " becomes a bullet,
// and Enter on a bullet starts the next one.
function BulletBox({ value, onChange }) {
  const onKeyDown = (e) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    const el = e.currentTarget;
    const at = el.selectionStart;
    const lineStart = value.lastIndexOf("\n", at - 1) + 1;
    const line = value.slice(lineStart, at);
    if (!line.startsWith("• ")) return;
    e.preventDefault();
    const next = line === "• " ? value.slice(0, lineStart) + value.slice(at) : value.slice(0, at) + "\n• " + value.slice(el.selectionEnd);
    const caret = line === "• " ? lineStart : at + 3;
    onChange(next);
    requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = caret; });
  };
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/(^|\n)- /g, "$1• "))}
      onKeyDown={onKeyDown}
      rows={2}
      placeholder="- for a bullet"
      spellCheck
      ref={(el) => { if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; } }}
      className="block w-full resize-none overflow-hidden rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-[11px] leading-[15px] text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-neutral-400"
    />
  );
}
const stepLevel = (x, d) => {
  const level = Math.max(0, Math.min(MAX_LEVEL, levelOf(x) + d));
  return { ...x, level, sub: level > 0 };
};
// Deleting a line only ever deletes that line: whatever was stepped in under it steps
// out by one, so it stands on its own rather than joining the group above.
const removeOnly = (list, id) => {
  const at = list.findIndex((r) => r.id === id);
  if (at < 0) return list;
  const end = blockEnd(list, at);
  return [...list.slice(0, at), ...list.slice(at + 1, end).map((r) => stepLevel(r, -1)), ...list.slice(end)];
};

export default function Planning({ backupRun } = {}) {
  const [title, setTitle] = useState(() => { try { return localStorage.getItem(TITLE_KEY) || "Planning"; } catch { return "Planning"; } });
  const [rows, setRows] = useState(() => {
    try {
      const p = JSON.parse(localStorage.getItem(ROWS_KEY) || "null");
      // Nothing saved yet: draw the table itself, Daily bar and the four boards.
      if (!Array.isArray(p)) return withDailySections([]);
      // Text rows written before rich editing carry their words in `text`, and every
      // visual line becomes its own block so it can be bulleted or indented alone.
      const list = p.map((r) =>
        r.type !== "text"
          ? r
          : { ...r, html: toBlocks(r.html == null ? escapeHtml(r.text).replace(/\n/g, "<br>") : r.html) }
      );
      return withDailySections(list);
    } catch { return []; }
  });
  const [addMenu, setAddMenu] = useState(null); // row index whose insert menu is open, or "end"
  // One board per daily heading: Master keeps the original saves, the company ones
  // start empty and are stored beside them.
  const [boards, setBoards] = useState(loadBoards);
  // The meeting table open from a +, or from clicking a meeting: { b, id (none when new), anchor }.
  const [meetForm, setMeetForm] = useState(null);
  const openMeetForm = (e, b, id = null) => {
    const r = e.currentTarget.getBoundingClientRect();
    const height = 170;
    const top = r.bottom + 4 + height > window.innerHeight ? Math.max(4, r.top - 4 - height) : r.bottom + 4;
    setMeetForm({ b, id, anchor: { top, left: Math.max(4, Math.min(r.left, window.innerWidth - 328)) } });
  };
  // What is being dragged: a box from the picker, or a name already on a line.
  const [drag, setDrag] = useState(null);
  const [editing, setEditing] = useState(null); // meeting being typed in, so dragging steps aside
  // The last day line clicked (open or shut) stands out in green; kept across a refresh.
  const [picked, setPickedRaw] = useState(() => { try { return localStorage.getItem("planning-picked-line") || ""; } catch { return ""; } });
  const setPicked = (v) => { setPickedRaw(v); try { localStorage.setItem("planning-picked-line", v); } catch {} };
  const [inFill, setInFill] = useState(null); // a meeting whose brackets the pointer is over, so dragging steps aside
  const [todoAnchor, setTodoAnchor] = useState(() => { try { return localStorage.getItem(TODO_ANCHOR_KEY) || null; } catch { return null; } });
  // Errands prios and H+F order: plain lists, each line typed, moved or binned.
  // These hold door codes and names, so they live in Supabase, never in this public repo.
  // Whether the Notes dropdown at the top of Today is open, kept in this browser.
  const [notesOpen, setNotesOpenRaw] = useState(() => { try { return localStorage.getItem("planning-today-notes-open") === "1"; } catch { return false; } });
  const setNotesOpen = (v) => { setNotesOpenRaw(v); try { localStorage.setItem("planning-today-notes-open", v ? "1" : "0"); } catch {} };
  const [cols, setCols] = useState({ errands: [], hf: [], notes: "", scratch: "", control: "", quicks: [], temp: "", toplines: [], todayNotes: {}, boxNotes: {}, titles: {}, reds: {} });
  useEffect(() => {
    supabase
      .from("admin_docs")
      .select("data")
      .eq("id", TWOCOL_KEY)
      .maybeSingle()
      .then(({ data }) => {
        const d = data?.data;
        // A column added later starts empty rather than undefined.
        if (d) setCols({ errands: d.errands || [], hf: d.hf || [], notes: d.notes || "", scratch: d.scratch || "", control: d.control || "", quicks: d.quicks || [], temp: d.temp || "", toplines: Array.isArray(d.toplines) ? d.toplines : [{ id: newId(), text: "" }], todayNotes: d.todayNotes || {}, boxNotes: d.boxNotes || {}, titles: d.titles || {}, reds: d.reds || {}, todoMoved: !!d.todoMoved, todoBackup: Array.isArray(d.todoBackup) ? d.todoBackup : [] });
        setColsReady(true);
      });
  }, []);
  const [colsReady, setColsReady] = useState(false);
  const saveCols = (next) => {
    setCols(next);
    supabase.from("admin_docs").upsert({ id: TWOCOL_KEY, data: next, updated_at: new Date().toISOString() }).then(() => {});
  };
  // A column can show all its text in red: the little square at its top right flips it.
  // The square is red while the text is black, and black while the text is red.
  const isRed = (k) => !!cols.reds?.[k];
  // Inline, it sits straight after a column title, centred on it; otherwise in the top right corner.
  const inkToggle = (k, inline = false) => (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); saveCols({ ...cols, reds: { ...(cols.reds || {}), [k]: !isRed(k) } }); }}
      title={isRed(k) ? "Turn this column black" : "Turn this column red"}
      className={`${inline ? "ml-[6px] shrink-0 self-center" : "absolute right-[3px] top-[3px] z-[1]"} block h-[8px] w-[8px] rounded-full hover:opacity-70`}
      style={{ backgroundColor: isRed(k) ? INK_BLACK : INK_RED }}
    />
  );
  const addColRow = (k, sub = false) => saveCols({ ...cols, [k]: [...cols[k], { id: newId(), text: "", sub }] });
  // The + on a line puts a fresh line straight under it, at the same step in.
  const addColRowAfter = (k, id) => {
    const list = cols[k].slice();
    const at = list.findIndex((r) => r.id === id);
    const row = { id: newId(), text: "" };
    if (Number.isFinite(list[at]?.level)) row.level = list[at].level; else if (list[at]?.sub) row.sub = true;
    list.splice(at + 1, 0, row);
    saveCols({ ...cols, [k]: list });
  };
  // Retyping a ticked line updates the Errandsprios brackets on every day line it is ticked on.
  const setColRow = (k, id, text) => {
    const next = { ...cols, [k]: cols[k].map((r) => (r.id === id ? { ...r, text } : r)) };
    saveCols(next);
    const row = cols[k].find((r) => r.id === id);
    const lines = boards.master.lines.map((_, i) => i).filter((i) => isPicked(row, i));
    if (lines.length) syncErrands(next, lines);
  };
  const removeColRow = (k, id) => saveCols({ ...cols, [k]: removeOnly(cols[k], id) });
  // Expand all / Collapse all for a list: if any group in it is shut, open them all;
  // otherwise shut every group head.
  const anyShut = (list) => list.some((r, i) => isHead(list, i) && r.closed);
  const hasHeads = (list) => list.some((_, i) => isHead(list, i));
  const setAllShut = (list, shut) => list.map((r, i) => (isHead(list, i) ? { ...r, closed: shut } : r));
  const foldAllCol = (k) => saveCols({ ...cols, [k]: setAllShut(cols[k], !anyShut(cols[k])) });
  const foldAllPoints = (b, groups) => {
    const pts = boards[b].points;
    const shut = !groups.some((g) => anyShut(pts[g] || []));
    savePoints(b, { ...pts, ...Object.fromEntries(groups.map((g) => [g, setAllShut(pts[g] || [], shut)])) });
  };
  // The small underlined link itself, shown only where a list has groups to fold. Its
  // right edge lines up with the bins inside the boxes below (their padding and frame).
  const foldLink = (shutNow, onClick) => (
    <button onClick={onClick} className="ml-auto pr-[7px] text-[10px] font-normal normal-case tracking-normal text-[#0f766e] underline underline-offset-2 hover:text-[#0c5e57]">
      {shutNow ? "Expand all" : "Collapse all"}
    </button>
  );
  const toggleColClosed = (k, id) => saveCols({ ...cols, [k]: cols[k].map((r) => (r.id === id ? { ...r, closed: !r.closed } : r)) });
  const stepColRow = (k, id, d) => saveCols({ ...cols, [k]: cols[k].map((r) => (r.id === id ? stepLevel(r, d) : r)) });
  // Ticked lines write themselves into the Errandsprios brackets on today's line,
  // joined by a dash with no spaces, in the red the brackets already use.
  // `lineIdx` is one day line, or a list of them to update together.
  const syncErrands = (next, lineIdx = 0) => {
    if (!ERRANDS_AUTOFILL) return;
    const which = Array.isArray(lineIdx) ? lineIdx : [lineIdx];
    const master = boards.master;
    // Whatever the point is called now, it is the one about errands with brackets.
    const code = [...master.points.core, ...(master.points.errand || []), ...master.points.rest]
      .map((p) => String(p.code).trim())
      .find((c) => /errands/i.test(c) && /\(\s*\)$/.test(c));
    if (!code) return;
    const textFor = (li) => bracketText(next, li);
    // It lands on the day line whose picker is open, not always today's.
    saveLines("master", master.lines.map((l, i) => {
      if (!which.includes(i)) return l;
      const codes = l.codes.includes(code) ? l.codes : [...l.codes, code];
      return { ...l, codes, fills: { ...(l.fills || {}), [code]: textFor(i) } };
    }));
  };
  // The lists themselves are shared between the two day lines, but a tick belongs to
  // the line it was made on, so each day carries its own errands.
  const toggleColPick = (k, id, lineIdx) => {
    const next = {
      ...cols,
      [k]: cols[k].map((r) =>
        r.id === id ? { ...r, picked: undefined, pick: { ...(r.pick || {}), [lineIdx]: !isPicked(r, lineIdx) } } : r
      ),
    };
    saveCols(next);
    syncErrands(next, lineIdx);
  };
  // Drag and drop moves a line to where it was dropped, not by a step.
  // `to` is the gap it lands in, before the move; a group head brings its group along.
  const moveColRow = (k, from, to) => {
    if (from == null || to == null) return;
    saveCols({ ...cols, [k]: moveBlock(cols[k], from, to) });
  };
  const [dragC, setDragC] = useState(null); // personal order line being dragged inside its column
  const [dropAt, setDropAt] = useState(null); // where that line would land: { col, index }
  const [flash, setFlash] = useState(null); // column whose add button just fired
  // Drop the dragged line where the marker sits, counting the gap it leaves behind.
  const dropColRow = (k) => {
    if (dropAt?.col === k) {
      if (dragC?.col === k) moveColRow(k, dragC.index, dropAt.index);
      else if (dragC) moveAcross(dragC.col, dragC.index, k, dropAt.index);
      else if (dragP?.board === "master") moveAcross(dragP.group, dragP.index, k, dropAt.index);
    }
    endRowDrag();
  };
  const endRowDrag = () => {
    setDragC(null);
    setDropAt(null);
    setDragP(null);
    setDropP(null);
  };
  // Finestate's middle three columns swap lines: the long list, Errands prios and H+F order.
  // A line brings everything stepped in under it, and keeps its ticks on each day line.
  const moveAcross = async (from, index, to, at) => {
    if (!cloudReady.current || from === to) return;
    const master = boards.master;
    const pts = master.points;
    const fromPoints = from === "rest";
    const toPoints = to === "rest";
    const src = fromPoints ? pts.rest : cols[from];
    const end = blockEnd(src, index);
    const block = src.slice(index, end);
    // The errands point holds the brackets the ticks write into, so it stays in the long list.
    const isBrackets = (c) => /errands/i.test(c) && /\(\s*\)$/.test(c);
    if (fromPoints && block.some((p) => isBrackets(String(p.code).trim()))) return;
    const moved = block.map((r) => {
      if (fromPoints) {
        const { code, ...rest } = r;
        const pick = {};
        master.lines.forEach((l, i) => { if (l.codes.includes(code)) pick[i] = true; });
        return { ...rest, text: code, pick };
      }
      if (toPoints) {
        const { text, pick, picked, ...rest } = r;
        return { ...rest, code: String(text || "").replace(/\r?\n/g, " ") };
      }
      return r;
    });
    const left = [...src.slice(0, index), ...src.slice(end)];
    const dest = (toPoints ? pts.rest : cols[to]).slice();
    dest.splice(at, 0, ...moved);
    const nextCols = { ...cols };
    if (!fromPoints) nextCols[from] = left;
    if (!toPoints) nextCols[to] = dest;
    if (fromPoints || toPoints) {
      const nextPts = { ...pts, rest: toPoints ? dest : left };
      const bracket = ERRANDS_AUTOFILL ? [...nextPts.core, ...(nextPts.errand || []), ...nextPts.rest].map((p) => String(p.code).trim()).find(isBrackets) : null;
      const lines = master.lines.map((l, i) => {
        let codes = l.codes;
        const fills = { ...(l.fills || {}) };
        const extras = { ...(l.extras || {}) };
        if (fromPoints) {
          block.forEach((p) => {
            if (!codes.includes(p.code)) return;
            codes = codes.filter((c) => c !== p.code);
            delete fills[p.code];
            delete extras[p.code];
          });
        } else {
          block.forEach((r, ri) => {
            if (isPicked(r, i) && moved[ri].code && !codes.includes(moved[ri].code)) codes = [...codes, moved[ri].code];
          });
        }
        // A ticked line going in or out of the two lists changes what the brackets say.
        if (bracket && (fromPoints ? moved : block).some((r) => isPicked(r, i))) {
          if (fromPoints && !codes.includes(bracket)) codes = [...codes, bracket];
          if (codes.includes(bracket)) fills[bracket] = bracketText(nextCols, i);
        }
        return { ...l, codes, fills, extras };
      });
      if (fromPoints) {
        // It only leaves the long list once its new home has it saved.
        const { error } = await supabase.from("admin_docs").upsert({ id: TWOCOL_KEY, data: nextCols, updated_at: new Date().toISOString() });
        if (error) { setPlanErr(`Not moved: ${error.message}`); return; }
        setCols(nextCols);
        patchBoard("master", { points: nextPts, lines });
        return;
      }
      patchBoard("master", { points: nextPts, lines });
    }
    saveCols(nextCols);
  };
  const [dragP, setDragP] = useState(null); // point box being dragged inside its group
  const [dropP, setDropP] = useState(null); // where that point would land: { board, group, index }
  const [dropL, setDropL] = useState(null); // where a meeting dragged along a day line would land: { board, lineIdx, index }
  const [dragS, setDragS] = useState(null); // a sub list line being dragged: { id of its point, index }
  const [dropS, setDropS] = useState(null); // where it would land
  // A sub list being set up: one blank line, saved only once something is typed into it.
  const [subDraft, setSubDraft] = useState(null); // { pid: the point's id, id: the line's id to be }
  const [dropM, setDropM] = useState(null); // where a picker meeting would land: { board, index }
  // Both use the same rule as the personal order lines: land on the marker, counting
  // the gap the dragged box leaves behind.
  // A point can also be dragged into the other group of its column, as from Regular
  // prios up into Hyper-prios.
  const pointDragging = (b) => dragP?.board === b || (b === "master" && !!dragC);
  const rowDragging = !!dragC || dragP?.board === "master";
  const dropPoint = (b) => {
    if (dragC && b === "master" && dropP?.board === b) {
      moveAcross(dragC.col, dragC.index, dropP.group, dropP.index);
    } else if (dragP?.board === b && dropP?.board === b) {
      if (dragP.group === dropP.group) {
        movePoint(b, dropP.group, dragP.index, dropP.index);
      } else {
        // Into the other group of the column: the line goes with everything under it.
        const pts = boards[b].points;
        const src = pts[dragP.group] || [];
        const end = blockEnd(src, dragP.index);
        const block = src.slice(dragP.index, end);
        const from = [...src.slice(0, dragP.index), ...src.slice(end)];
        const to = (pts[dropP.group] || []).slice();
        to.splice(dropP.index, 0, ...block);
        savePoints(b, { ...pts, [dragP.group]: from, [dropP.group]: to });
        // On Says Media a point moved to another section takes its ticks with it.
        const remap = Object.fromEntries(block.filter((x) => x.code).map((x) => [tickKey(b, dragP.group, x.code), tickKey(b, dropP.group, x.code)]).filter(([a, c]) => a !== c));
        if (Object.keys(remap).length) saveLines(b, boards[b].lines.map((l) => ({ ...l, codes: l.codes.map((c) => remap[c] || c) })));
      }
    }
    endRowDrag();
  };
  const dropPoolMeeting = (b) => {
    if (drag?.from === "pool" && drag.board === b && dropM?.board === b) {
      moveMeeting(b, drag.index, dropM.index > drag.index ? dropM.index - 1 : dropM.index);
    }
    setDrag(null);
    setDropM(null);
  };
  const [activeRow, setActiveRow] = useState(null); // row the ribbon acts on
  const [confirm, setConfirm] = useState(null); // delete waiting on Yes or Cancel
  // Headings folded shut, remembered across refreshes and visits.
  const [collapsed, setCollapsed] = useState(() => { try { const p = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || "null"); return Array.isArray(p) ? p : []; } catch { return []; } });
  // `question` names what is about to go, where it helps avoid a slip.
  const ask = (run, question) => setConfirm({ run, question });


  // Everything on this page is mirrored into Supabase under one row, so it belongs to
  // the account rather than to whichever browser it was typed in.
  const cloudReady = useRef(false);
  const cloudTimer = useRef(null);
  const [planReady, setPlanReady] = useState(false); // the account copy has been read
  const [planErr, setPlanErr] = useState("");
  const pending = useRef(null); // a save waiting out the pause, so leaving the page can send it
  const writePlan = (next) => {
    pending.current = null;
    const now = new Date().toISOString();
    const data = { ...next, movedFromBrowser: true };
    // The page itself, and a full copy for today beside it. Each day keeps its own
    // copy, so any earlier day can be brought back whatever happens to the page.
    return supabase
      .from("admin_docs")
      .upsert([
        { id: PLAN_KEY, data, updated_at: now },
        { id: `${PLAN_KEY}-backup-${now.slice(0, 10)}`, data, updated_at: now },
      ])
      .then(({ error }) => setPlanErr(error ? `Not saved: ${error.message}` : ""));
  };
  const keepInCloud = (next) => {
    if (!cloudReady.current) return;
    pending.current = next;
    clearTimeout(cloudTimer.current);
    cloudTimer.current = setTimeout(() => writePlan(next), 800);
  };
  // A change made in the last moment before the tab is closed or hidden still goes.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden" && pending.current) {
        clearTimeout(cloudTimer.current);
        writePlan(pending.current);
      }
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const noteRefs = useRef({}); // board -> its department notes element, for the ribbon
  const homeSpot = useRef({}); // meeting id -> where it sat in the picker before it went up
  const lineRefs = useRef({}); // row id -> its editable element, for the ribbon
  // Every save goes to the account copy in Supabase, and only there.
  const snapshot = (over = {}) => ({ rows, boards, collapsed, title, ...over });
  const persistRows = (next) => {
    setRows(next);
    keepInCloud(snapshot({ rows: next }));
  };
  const saveTitle = (val) => { setTitle(val); keepInCloud(snapshot({ title: val })); };

  // Planning used to live in the browser and was copied up to the account. It now
  // lives in Supabase only. The first browser opened after the change still holds
  // what you last saw, so that copy goes up once, and the account is marked as moved.
  // From then on every browser reads the account copy, and an older copy sitting in
  // another browser is never taken up over it. Nothing is shown or saved until
  // Supabase has answered, so a fresh browser can never write over the page.
  useEffect(() => {
    let savedHere = false;
    try { savedHere = localStorage.getItem(ROWS_KEY) != null; } catch {}
    supabase
      .from("admin_docs")
      .select("data")
      .eq("id", PLAN_KEY)
      .maybeSingle()
      .then(async ({ data, error }) => {
        if (error) {
          setPlanErr(`Could not load Planning, so nothing will be saved: ${error.message}`);
          return;
        }
        const d = data?.data;
        const hasCloud = d && (Array.isArray(d.rows) ? d.rows.length : 0) + Object.keys(d.boards || {}).length > 0;
        const takeBrowser = savedHere && !d?.movedFromBrowser;
        if (takeBrowser) {
          // Both copies are set aside first, each under its own name.
          const now = new Date().toISOString();
          const { error: e } = await supabase.from("admin_docs").upsert([
            ...(d ? [{ id: `${PLAN_KEY}-backup-account-before-move`, data: d, updated_at: now }] : []),
            { id: `${PLAN_KEY}-backup-browser-before-move`, data: { rows, boards, collapsed, title }, updated_at: now },
          ]);
          if (e) {
            setPlanErr(`Could not back up Planning, so nothing will be saved: ${e.message}`);
            return;
          }
          cloudReady.current = true;
          await writePlan({ rows, boards, collapsed, title });
        } else {
          if (hasCloud) {
            // The account copy goes through the same tidy up as ever, so renamed and
            // retired bars follow it; a board added since keeps its starting points.
            if (Array.isArray(d.rows)) setRows(withDailySections(d.rows));
            if (d.boards) setBoards((prev) => ({ ...prev, ...d.boards }));
            if (Array.isArray(d.collapsed)) setCollapsed(d.collapsed);
            if (d.title) setTitle(d.title);
          }
          cloudReady.current = true;
        }
        setPlanReady(true);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const update = (i, text) => persistRows(rows.map((r, idx) => (idx === i ? { ...r, text } : r)));
  const remove = (i) => persistRows(rows.filter((_, idx) => idx !== i));
  const moveRow = (i, d) => { const j = i + d; if (j < 0 || j >= rows.length) return; const next = rows.slice(); [next[i], next[j]] = [next[j], next[i]]; persistRows(next); };
  const toggleFlag = (i, key) => persistRows(rows.map((r, idx) => (idx === i ? { ...r, [key]: !r[key] } : r)));
  const updateHtml = (i, html) => persistRows(rows.map((r, idx) => (idx === i ? { ...r, html } : r)));
  // Enter starts a fresh row, so indent and bullets stay per line like in Word.
  const newRowAfter = (i, r) => {
    const row = { id: newId(), type: "text", text: "", html: "", indent: r.indent || 0, bullet: !!r.bullet };
    persistRows([...rows.slice(0, i + 1), row, ...rows.slice(i + 1)]);
    setActiveRow(row.id);
    setTimeout(() => lineRefs.current[row.id]?.focus(), 0);
  };
  // Word style: the ribbon runs the browser's own command on whatever is selected,
  // so bold hits the highlighted words and bullets or indent hit those lines only.
  const applyCmd = (i, cmd) => {
    const r = rows[i];
    const el = r && lineRefs.current[r.id];
    if (!el) return;
    el.focus();
    document.execCommand(cmd);
    tintBullets(el);
    updateHtml(i, el.innerHTML);
  };
  // Two colour buttons: one turns the highlighted words red, the other black.
  const INK_RED = "#B01E2F";
  const INK_BLACK = "#171717";
  const applyRed = (i, color = INK_RED) => {
    const r = rows[i];
    const el = r && lineRefs.current[r.id];
    if (!el) return;
    el.focus();
    document.execCommand("foreColor", false, color);
    tintBullets(el);
    updateHtml(i, el.innerHTML);
  };
  const bump = (i, d) => persistRows(rows.map((r, idx) => (idx === i ? { ...r, indent: Math.max(0, Math.min(6, (r.indent || 0) + d)) } : r)));
  const insertAt = (i, type) => { persistRows([...rows.slice(0, i), { id: newId(), type, text: "" }, ...rows.slice(i)]); setAddMenu(null); };


  // Every board writes to its own saves; Master keeps the original keys.
  const patchBoard = (b, fields) =>
    setBoards((prev) => {
      const next = { ...prev, [b]: { ...prev[b], ...fields } };
      keepInCloud(snapshot({ boards: next }));
      return next;
    });
  const saveLines = (b, next) => patchBoard(b, { lines: next });
  // One day line open on the whole page: opening one shuts every other board's.
  const openLine = (b, idx) => {
    setBoards((prev) => {
      const next = {};
      for (const k of Object.keys(prev)) next[k] = { ...prev[k], open: k === b ? idx : null };
      keepInCloud(snapshot({ boards: next }));
      return next;
    });
  };
  const saveMeetings = (b, next) => patchBoard(b, { meetings: sortMeetings(next) });
  const savePoints = (b, next) => patchBoard(b, { points: next });
  // Servefast and HEIE keep no Regular prios: any still there join the Hyper-prios, once
  // Planning has its saved copy.
  useEffect(() => {
    if (!cloudReady.current) return;
    HYPER_ONLY.forEach((b) => {
      const pts = boards[b]?.points;
      if (pts?.core?.length) savePoints(b, { ...pts, hyper: [...(pts.hyper || []), ...pts.core], core: [] });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boards]);
  // The Lshopgroom, SISYSFMeets and Palmapharmatreatments meetings are marked once as taking brackets on the day line. The mark
  // stays with the meeting itself, so renaming it later keeps the brackets.
  useEffect(() => {
    if (!cloudReady.current) return;
    const mark = (m) => (/^\s*(lshop|sisysf|palma)/i.test(m.name || "") && !m.brackets ? { ...m, brackets: true } : m);
    Object.keys(boards).forEach((b) => {
      const bd = boards[b];
      const meetings = bd?.meetings || [];
      const lines = bd?.lines || [];
      // Bracket words belong to a meeting only while it is on that line: once it leaves,
      // they are wiped, so they can never come back with it later.
      const stale = (l) => Object.keys(l.fills || {}).filter((k) => k.startsWith("meet-") && !(l.meetings || []).some((m) => `meet-${m.id}` === k));
      const tidy = (l) => {
        const gone = stale(l);
        if (!gone.length) return l.fills;
        const fills = { ...l.fills };
        gone.forEach((k) => delete fills[k]);
        return fills;
      };
      // The list also keeps its order: dates soonest first, then undated, then reminders.
      const unsorted = sortMeetings(meetings).some((m, i) => m !== meetings[i]);
      const due = unsorted || meetings.some((m) => mark(m) !== m) || lines.some((l) => (l.meetings || []).some((m) => mark(m) !== m) || stale(l).length);
      if (due) patchBoard(b, { meetings: sortMeetings(meetings.map(mark)), lines: lines.map((l) => ({ ...l, meetings: (l.meetings || []).map(mark), fills: tidy(l) })) });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boards]);
  const saveNotes = (b, text) => patchBoard(b, { notes: text });
  // The notes ribbon: the browser's own commands, on whatever is selected there.
  // "scratch" is Master's free column, which is kept with the personal order lists.
  // "tn-…" are the four Notes columns at the top of Today, kept there too.
  // Column titles in the dropdowns, retyped on a click; kept with the lists.
  const colTitle = (key, def) => (
    <EditTitle key={key} text={cols.titles?.[key] || def} onSave={(t) => saveCols({ ...cols, titles: { ...(cols.titles || {}), [key]: t } })} />
  );
  const saveTodayNote = (k, html) => saveCols({ ...cols, todayNotes: { ...(cols.todayNotes || {}), [k]: html } });
  // Master's five note boxes. The old free field stays saved; anything left in it shows in Master.
  const boxNote = (k) => cols.boxNotes?.[k] ?? (k === "master" && htmlToLines(cols.scratch || "").trim() ? cols.scratch : "");
  const saveBoxNote = (k, html) => saveCols({ ...cols, boxNotes: { ...(cols.boxNotes || {}), [k]: html } });
  // The box last typed in: the one editing bar works on that one.
  const lastBox = useRef("bx-master");
  const keepNotes = (b, html) => (b.startsWith("bx-") ? saveBoxNote(b.slice(3), html) : b === "scratch" || b === "control" ? saveCols({ ...cols, [b]: html }) : b.startsWith("tn-") ? saveTodayNote(b.slice(3), html) : saveNotes(b, html));
  const noteCmd = (b, cmd) => {
    const el = noteRefs.current[b];
    if (!el) return;
    el.focus();
    document.execCommand(cmd);
    tintBullets(el);
    keepNotes(b, el.innerHTML);
  };
  const noteRed = (b, color = INK_RED) => {
    const el = noteRefs.current[b];
    if (!el) return;
    el.focus();
    document.execCommand("foreColor", false, color);
    tintBullets(el);
    keepNotes(b, el.innerHTML);
  };
  const patchLine = (b, idx, fields) => saveLines(b, boards[b].lines.map((l, i) => (i === idx ? { ...l, ...fields } : l)));

  const toggleTodo = (b, idx, code) => {
    const line = boards[b].lines[idx];
    const has = line.codes.includes(code);
    const fills = { ...(line.fills || {}) };
    const extras = { ...(line.extras || {}) };
    if (has) { delete fills[code]; delete extras[code]; }
    // Ticking the errands point on Master fills its brackets at once with the errand
    // lines already ticked for that day, rather than waiting for the next tick.
    if (ERRANDS_AUTOFILL && !has && b === "master" && /errands/i.test(code) && /\(\s*\)$/.test(code)) {
      fills[code] = bracketText(cols, idx);
    }
    patchLine(b, idx, { codes: has ? line.codes.filter((c) => c !== code) : [...line.codes, code], fills, extras });
  };

  // Picking a meeting moves it onto the line. A one-off also leaves the picker.
  const pickMeeting = (b, idx, m) => {
    const line = boards[b].lines[idx];
    // A meeting with no name yet stays below: on the line it would show as just its marks.
    if (!String(m.name || "").trim() && !line.meetings.some((x) => x.id === m.id)) return;
    if (line.meetings.some((x) => x.id === m.id)) {
      patchLine(b, idx, { meetings: line.meetings.filter((x) => x.id !== m.id) });
      return;
    }
    // Its brackets always start empty: words typed on an earlier day never come back with it.
    const { [`meet-${m.id}`]: _old, ...fills } = line.fills || {};
    patchLine(b, idx, { meetings: [...line.meetings, m], fills });
    if (!m.permanent) {
      // Remember where it sat, so putting it back lands it in the same place.
      homeSpot.current[m.id] = boards[b].meetings.findIndex((x) => x.id === m.id);
      saveMeetings(b, boards[b].meetings.filter((x) => x.id !== m.id));
    }
  };
  const moveInLine = (b, lineIdx, from, to) => {
    if (from == null || to == null || from === to) return;
    const arr = boards[b].lines[lineIdx].meetings.slice();
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    patchLine(b, lineIdx, { meetings: arr });
  };
  // Dropping a picker box anywhere on a line adds it to that line.
  const dropOnLine = (b, lineIdx) => {
    if (drag?.from === "pool" && drag.board === b) {
      const m = boards[b].meetings.find((x) => x.id === drag.id);
      if (m && !boards[b].lines[lineIdx].meetings.some((x) => x.id === m.id)) pickMeeting(b, lineIdx, m);
    }
    setDrag(null);
  };
  // Dragging a name off a line and into the picker puts it back in the list.
  const returnToPool = (b) => {
    if (drag?.from === "line" && drag.board === b) {
      const m = boards[b].lines[drag.lineIdx].meetings.find((x) => x.id === drag.id);
      patchLine(b, drag.lineIdx, { meetings: boards[b].lines[drag.lineIdx].meetings.filter((x) => x.id !== drag.id) });
      if (m && !boards[b].meetings.some((x) => x.id === m.id)) saveMeetings(b, [...boards[b].meetings, m]);
    }
    setDrag(null);
  };
  const moveMeeting = (b, from, to) => {
    if (from == null || to == null || from === to) return;
    const next = boards[b].meetings.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    saveMeetings(b, next);
  };
  // A renamed point carries its new wording onto any line already holding it.
  const renamePoint = (b, g, id, raw) => {
    const pts = boards[b].points;
    const old = pts[g].find((p) => p.id === id)?.code;
    // Errands+Reminders: every entry ends in " (…)", which can't be deleted. The first
    // letter typed brings the brackets, and a change that would remove them is ignored.
    let code = raw;
    if (g === "errand") {
      // Brackets are no longer forced: they can be typed or deleted freely.
    }
    savePoints(b, { ...pts, [g]: pts[g].map((p) => (p.id === id ? { ...p, code } : p)) });
    if (old && old !== code) {
      const was = tickKey(b, g, old), now = tickKey(b, g, code);
      saveLines(b, boards[b].lines.map((l) => ({ ...l, codes: l.codes.map((c) => (c === was ? now : c)) })));
    }
    return code;
  };
  // Says Media ticks saved before sections ticked apart: each becomes a tick in every
  // section holding that name (what showed before), once, after loading.
  useEffect(() => {
    if (!planReady) return;
    for (const b of Object.keys(BRAND_GROUPS)) {
      const bd = boards[b];
      if (!bd) continue;
      const groups = Object.keys(SECTION_OF);
      const keysFor = (c) => [...new Set(groups.filter((g) => (bd.points[g] || []).some((it) => it.code === c)).map((g) => tickKey(b, g, c)))];
      const plain = (c) => !/^(SM|SY|DS)\|/.test(c) && keysFor(c).length;
      if (!bd.lines.some((l) => l.codes.some(plain))) continue;
      patchBoard(b, { lines: bd.lines.map((l) => ({ ...l, codes: [...new Set(l.codes.flatMap((c) => (plain(c) ? keysFor(c) : [c])))] })) });
    }
  }, [planReady, boards.says]);
  // Once per visit, after loading.
  const bracketsCleared = useRef(false);
  useEffect(() => {
    if (!planReady || bracketsCleared.current) return;
    bracketsCleared.current = true;
    const list = boards.master?.points?.errand || [];
    // Empty brackets " ()" are taken off Reminders (filled ones stay), and the day lines follow.
    const EMPTY = /\s*\(\s*\)\s*$/;
    if (!list.some((p) => p.code && EMPTY.test(p.code))) return;
    const map = {};
    const errand = list.map((p) => { if (!p.code || !EMPTY.test(p.code)) return p; map[p.code] = p.code.replace(EMPTY, ""); return { ...p, code: map[p.code] }; });
    patchBoard("master", { points: { ...boards.master.points, errand }, lines: boards.master.lines.map((l) => ({ ...l, codes: l.codes.map((c) => map[c] || c) })) });
  }, [planReady, boards.master?.points?.errand]);
  // A point's sub list: plain lines under it, no tick boxes. They show on the day line
  // when the point is ticked and its red name is clicked.
  const saveSubs = (b, g, id, subs) =>
    savePoints(b, { ...boards[b].points, [g]: boards[b].points[g].map((p) => (p.id === id ? { ...p, subs } : p)) });
  const addSub = (b, g, it, afterId = null) => {
    const subs = (it.subs || []).slice();
    const at = afterId ? subs.findIndex((x) => x.id === afterId) + 1 : subs.length;
    const row = { id: newId(), text: "" };
    // A new line starts at the same step in as the one it is added under.
    if (at > 0 && levelOf(subs[at - 1])) row.level = levelOf(subs[at - 1]);
    subs.splice(at, 0, row);
    saveSubs(b, g, it.id, subs);
    setEditing(row.id);
  };
  // Once: every To do line moves to the end of Master's Reminders (same text, same steps in), and
  // To do is set aside. A copy of the To do lines stays saved as todoBackup.
  useEffect(() => {
    if (!planReady || !colsReady || cols.todoMoved || !boards.master) return;
    const moving = (cols.errands || []).filter((r) => String(r.text || "").trim());
    const pts = boards.master.points;
    savePoints("master", { ...pts, errand: [...(pts.errand || []), ...moving.map((r) => ({ id: newId(), code: r.text, ...(levelOf(r) ? { level: levelOf(r) } : {}) }))] });
    saveCols({ ...cols, errands: [], todoBackup: cols.errands || [], todoMoved: true });
  }, [planReady, colsReady, cols.todoMoved, !!boards.master]);
  const removePoint = (b, g, id) => {
    const pts = boards[b].points;
    const point = pts[g].find((p) => p.id === id);
    const gone = point?.code;
    // Only the row clicked goes: its sub lines stay behind as ordinary points in its place.
    const at = pts[g].findIndex((p) => p.id === id);
    const left = removeOnly(pts[g], id);
    const freed = (point?.subs || []).map((x) => ({ id: x.id, code: x.text, level: levelOf(point) }));
    savePoints(b, { ...pts, [g]: [...left.slice(0, at), ...freed, ...left.slice(at)] });
    if (gone) saveLines(b, boards[b].lines.map((l) => ({ ...l, codes: l.codes.filter((c) => c !== tickKey(b, g, gone)) })));
  };
  // A point with stepped-in points under it opens and closes like a little dropdown.
  const togglePointClosed = (b, g, id) =>
    savePoints(b, { ...boards[b].points, [g]: boards[b].points[g].map((p) => (p.id === id ? { ...p, closed: !p.closed } : p)) });
  // The SC point carries its own little dropdown of bullet notes.
  const patchPoint = (b, g, id, fields) =>
    savePoints(b, { ...boards[b].points, [g]: boards[b].points[g].map((p) => (p.id === id ? { ...p, ...fields } : p)) });
  const stepPoint = (b, g, id, d) =>
    savePoints(b, { ...boards[b].points, [g]: boards[b].points[g].map((p) => (p.id === id ? stepLevel(p, d) : p)) });
  const addPoint = (b, g) => {
    const p = { id: newId(), code: "" };
    savePoints(b, { ...boards[b].points, [g]: [...(boards[b].points[g] || []), p] });
    setEditing(p.id);
  };
  // The + on a point puts a fresh one straight under it, at the same step in, ready to type.
  const addPointAfter = (b, g, id) => {
    const list = (boards[b].points[g] || []).slice();
    const at = list.findIndex((x) => x.id === id);
    const p = { id: newId(), code: "" };
    if (Number.isFinite(list[at]?.level)) p.level = list[at].level; else if (list[at]?.sub) p.sub = true;
    list.splice(at + 1, 0, p);
    savePoints(b, { ...boards[b].points, [g]: list });
    setEditing(p.id);
  };
  // `to` is the gap it lands in, before the move; a group head brings its group along.
  const movePoint = (b, g, from, to) => {
    if (from == null || to == null) return;
    savePoints(b, { ...boards[b].points, [g]: moveBlock(boards[b].points[g], from, to) });
  };

  // Renaming reaches the picker copy and every line that already carries it, except a line
  // where that day's copy was changed by hand: it keeps its own words.
  const renameMeeting = (b, id, name) => {
    const old = boards[b].meetings.find((m) => m.id === id)?.name;
    saveMeetings(b, boards[b].meetings.map((m) => (m.id === id ? { ...m, name } : m)));
    saveLines(b, boards[b].lines.map((l) => ({ ...l, meetings: l.meetings.map((m) => (m.id === id && (old == null || m.name === old) ? { ...m, name } : m)) })));
  };
  const dropMeeting = (b, idx, id) => patchLine(b, idx, { meetings: boards[b].lines[idx].meetings.filter((x) => x.id !== id) });
  // Puts a meeting back in the picker below, into the spot it came from.
  const sendBack = (b, idx, m) => {
    patchLine(b, idx, { meetings: boards[b].lines[idx].meetings.filter((x) => x.id !== m.id) });
    if (!boards[b].meetings.some((x) => x.id === m.id)) {
      const next = boards[b].meetings.slice();
      const spot = homeSpot.current[m.id];
      next.splice(spot == null || spot < 0 ? next.length : Math.min(spot, next.length), 0, m);
      saveMeetings(b, next);
    }
  };
  // Saving the meeting table: a new one joins the list; a changed one also carries its new
  // words onto any line already holding it (except a day copy renamed by hand, which keeps its name).
  const saveMeetForm = (b, id, f) => {
    const fields = { name: f.name, location: f.location, permanent: !!f.permanent, date: f.permanent ? "" : f.date || "", time: f.permanent ? "" : f.time || "" };
    if (!id) {
      saveMeetings(b, [...boards[b].meetings, { id: newId(), ...fields }]);
    } else {
      const old = boards[b].meetings.find((m) => m.id === id)?.name;
      saveMeetings(b, boards[b].meetings.map((m) => (m.id === id ? { ...m, ...fields } : m)));
      saveLines(b, boards[b].lines.map((l) => ({ ...l, meetings: l.meetings.map((m) => (m.id === id ? { ...m, ...fields, name: old == null || m.name === old ? fields.name : m.name } : m)) })));
    }
    setMeetForm(null);
  };

  // The up arrow on the second line rolls the next day's plan into today.
  const swapLines = (b) => {
    const { lines, open } = boards[b];
    saveLines(b, [lines[1], lines[0]]);
    openLine(b, open === 0 ? 1 : open === 1 ? 0 : open);
    // The ticks in Errands prios and H+F order are kept by line position, so they
    // swap with the lines; otherwise each day would show the other day's ticks.
    if (b === "master") {
      const swapPick = (r) => ({ ...r, picked: undefined, pick: { ...(r.pick || {}), 0: isPicked(r, 1), 1: isPicked(r, 0) } });
      saveCols({ ...cols, ...Object.fromEntries(TWOCOLS.map(([k]) => [k, (cols[k] || []).map(swapPick)])) });
    }
  };

  // The heading a given row sits under, so the Daily routine section can hide its Add bar.
  const headingFor = (i) => { for (let j = i; j >= 0; j--) if (rows[j].type !== "text") return rows[j]; return null; };

  // The Daily bar heads the group; each board heading under it carries its own lines.
  const nameOf = (r) => String(r?.text || "").trim().toUpperCase();
  const isDailyGroup = (r) => !!r && r.type !== "text" && nameOf(r) === DAILY_GROUP.toUpperCase();
  const anchorIdx = rows.findIndex(isDailyGroup);
  const isTodoHeader = (r) => isDailyGroup(r) || !!boardOf(r);

  // Personal order sits under the whole daily family: the Daily bar and the four
  // boards. This is the last row of that run.
  const inDailyFamily = (r) => isTodoHeader(r);
  const personalIdx = (() => {
    let last = -1;
    rows.forEach((r, i) => { if (inDailyFamily(headingFor(i))) last = i; });
    return last;
  })();

  // Codes on a line are split by a small solid gold square rather than a dot.
  // A point ending in empty brackets, like Errandsprios (), takes free text between
  // them on the line itself. Unticking the point clears it again.
  const setFill = (b, idx, code, text) => {
    const line = boards[b].lines[idx];
    patchLine(b, idx, { fills: { ...(line.fills || {}), [code]: text } });
  };
  // Words typed at the very end of a bracket on a Finestate line, after whatever the
  // ticks put there. Kept apart from the ticks' text, so a tick never wipes them.
  const setExtra = (b, idx, code, text) => {
    const line = boards[b].lines[idx];
    patchLine(b, idx, { extras: { ...(line.extras || {}), [code]: text } });
  };
  // `own`: the Ycfoodmd sub entries. Their brackets show in red as typed in the list below,
  // and are changed only there, never on the line.
  const renderCodeLine = (b, list, colour, idx, own = []) => (
    // Plain flowing text: each point runs straight on after the square before it, like a sentence.
    // Each square is held to the word before it, so a wrapped line always starts on a word, flush left.
    <div className="text-[11px] font-semibold leading-[15px]" style={{ color: colour }}>
      {list.map((c, i) => {
        // Raised so its centre sits exactly halfway up the capitals: measured, 8px above the line foot either way.
        const square = i < list.length - 1 && <span className="mx-1.5 inline-block h-[5px] w-[5px]" style={{ backgroundColor: colour, verticalAlign: "1.5px" }} />;
        const lastGap = String(c).lastIndexOf(" ") + 1;
        const fillable = /\(\)$/.test(c);
        // Brackets filled before "seebelow" moved into the name drop it here too.
        // With the ticks gone, words they wrote earlier no longer show; typed words still do.
        const fill = ERRANDS_AUTOFILL ? String(boards[b].lines[idx]?.fills?.[c] || "").replace(/^seebelow-?/i, "") : "";
        // SC carries its letters in brackets. On the line they show in red and can be
        // trimmed as each is done; the point below keeps them all, and unticking it
        // brings them back in full next time.
        const trim = hasNotes({ code: c }) && c.match(/^(.*\()([^)]+)\)$/);
        const trimmed = boards[b].lines[idx]?.fills?.[c] ?? (trim ? trim[2] : "");
        // Any point typed with words in its brackets shows them in red, wherever it sits on the line.
        // Foodycmd's brackets are typed into right here on the line, in red, for this day only.
        // They start from what the list below holds.
        const food = !trim && /^\s*foodycmd/i.test(String(c)) && /\(.*\)\s*$/.test(String(c));
        const ownFill = !trim && !food && /\(\s*[^)\s][^)]*\)\s*$/.test(String(c)) ? codeBrackets(c) : null;
        return (
          <span key={c}>
            {food ? (
              <span>
                {String(c).split("(")[0].trim()}{" "}
                {/* The whole bracket is one easy target: a click puts the caret at the end, ready to type. */}
                <span
                  onClick={(e) => { e.stopPropagation(); if (!e.target.isContentEditable) focusEnd(e.currentTarget.querySelector("[contenteditable]")); }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  title="Click to type"
                  className="group/ff cursor-text"
                >
                  (
                  <span className="inline-block lowercase group-focus-within/ff:min-w-[3ch]">
                    <FillText key={`${b}-${idx}-${c}-food`} text={boards[b].lines[idx]?.fills?.[c] ?? codeBrackets(c)} onChange={(t) => setFill(b, idx, c, t)} />
                  </span>
                  <span className="whitespace-nowrap">){square}</span>
                </span>
              </span>
            ) : ownFill != null ? (
              // Its name, then its brackets as they read in the list below.
              <span>
                {String(c).split("(")[0].trim()} (
                <span className="lowercase" style={{ color: "#B01E2F" }}>{ownFill}</span>
                <span className="whitespace-nowrap">){square}</span>
              </span>
            ) : trim ? (
              <span className="whitespace-nowrap">
                <span className="inline-flex items-center">
                  {trim[1]}
                  <span onClick={(e) => e.stopPropagation()}>
                    <FillText key={`${b}-${idx}-${c}-trim`} text={trimmed} onChange={(t) => setFill(b, idx, c, t)} />
                  </span>
                  )
                </span>
                {square}
              </span>
            ) : fillable ? (
              // The ticks below fill the brackets. A double click puts the caret at the
              // very end, after them, to type anything else; a single click still just
              // opens the picker.
              // Plain flowing text, so a long bracket wraps like a sentence straight after
              // the opening bracket instead of being squeezed onto lines of its own.
              <span
                className="break-all"
                onDoubleClick={(e) => { e.stopPropagation(); focusEnd(e.currentTarget.querySelector("[contenteditable]")); }}
              >
                {c.slice(0, -1)}
                {/* On the line it always reads in lower case, whatever was typed below. */}
                <span className="lowercase" style={{ color: "#B01E2F" }}>{fill}</span>
                {/* The ticked errands always come first; anything typed follows after a dash. */}
                {fill && (boards[b].lines[idx]?.extras?.[c] || "").trim() && !/^\s*-/.test(boards[b].lines[idx].extras[c]) && (
                  <span style={{ color: "#B01E2F" }}>-</span>
                )}
                <span className="lowercase" onClick={(e) => e.stopPropagation()}>
                  <FillText key={`${b}-${idx}-${c}-extra`} text={boards[b].lines[idx]?.extras?.[c] || ""} onChange={(t) => setExtra(b, idx, c, t)} />
                </span>
                <span className="whitespace-nowrap">){square}</span>
              </span>
            ) : (
              <>
                {String(c).slice(0, lastGap)}
                <span className="whitespace-nowrap">{String(c).slice(lastGap)}{square}</span>
              </>
            )}
          </span>
        );
      })}
    </div>
  );

  // Today: the first line of every board, stacked here and working exactly as it does
  // in its own section, pickers and all.
  // `first`: Today opens the table (the Daily bar above it is hidden), so the frame
  // already draws the line over it.
  // A plain text copy of everything in the dropdowns (meetings, points with their
  // notes, the personal lists and the free fields), not the day lines themselves.
  const downloadBackup = () => {
    const out = [];
    const now = new Date();
    const stamp = `${String(now.getDate()).padStart(2, "0")} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
    const pad = (x) => "  ".repeat(levelOf(x));
    out.push(`FINESTATE – DAILY DROPDOWNS – ${stamp}`, "");
    BOARDS.forEach(([b, name]) => {
      const board = boards[b];
      if (!board) return;
      out.push("=".repeat(40), name.toUpperCase(), "=".repeat(40));
      if (MEETING_BOARDS.includes(b)) {
        out.push("", "Meetings");
        (board.meetings || []).forEach((m) => out.push(`- ${m.name}${m.permanent ? " (permanent)" : ""}`));
      }
      (b === "master" ? ["core", "errand", "rest"] : [...colGroups(b, "core"), ...colGroups(b, "rest")]).forEach((g) => {
        const gi = REST_GROUPS.includes(g) ? 1 : 0;
        const kind = HYPER_GROUPS.includes(g) ? "Hyper-prios" : (GROUP_LABELS[b] || [])[gi] || (g === "core" ? "Core points" : "Other points");
        const label = BRAND_GROUPS[b] ? `${kind} – ${BRAND_LABELS[g]}` : kind;
        out.push("", label);
        (board.points?.[g] || []).forEach((it) => {
          out.push(`${pad(it)}- ${it.code}`);
          if (it.notes) it.notes.split("\n").forEach((l) => out.push(`${pad(it)}    ${l}`));
          (it.subs || []).forEach((x) => out.push(`${pad(it)}    - ${x.text || ""}`));
        });
      });
      if (!MEETING_BOARDS.includes(b) && board.notes) out.push("", "Notes", htmlToLines(board.notes));
      if (MEETING_BOARDS.includes(b)) {
        TWOCOLS.forEach(([k, label]) => {
          out.push("", label);
          (cols[k] || []).forEach((r) => out.push(`${pad(r)}- ${r.text || ""}`));
        });
        NOTE_BOXES.forEach(([k, label]) => { const t = htmlToLines(boxNote(k)); if (t.trim()) out.push("", `Notes – ${label}`, t); });
      }
      out.push("");
    });
    const blob = new Blob([out.join("\r\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Finestate Daily backup ${stamp}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Backup all (the download icon at the top): once this page's data is in, save its backup.
  useEffect(() => {
    if (!backupRun || !(planReady && colsReady)) return;
    const t = setTimeout(() => { if (backupRun.fired) return; backupRun.fired = true; try { downloadBackup(); } finally { backupRun(); } }, 800);
    return () => clearTimeout(t);
  }, [backupRun, planReady && colsReady]);

  // Lines right under the Today bar: each one a full-width line to type anything into,
  // with its own dropdown of notes underneath. Added with the + on a line, binned,
  // and dragged into any order by the grip. Saved with the personal lists in Supabase.
  const [dragTop, setDragTop] = useState(null); // index of the line being dragged
  const [dropTop, setDropTop] = useState(null); // where it would land: before this index
  const topLines = cols.toplines || [];
  const saveTop = (next) => saveCols({ ...cols, toplines: next });
  const editTop = (id, fields) => saveTop(topLines.map((x) => (x.id === id ? { ...x, ...fields } : x)));
  const addTopAfter = (id) => {
    const list = topLines.slice();
    list.splice(list.findIndex((x) => x.id === id) + 1, 0, { id: newId(), text: "" });
    saveTop(list);
  };
  const dropTopLine = () => {
    if (dragTop != null && dropTop != null && dragTop !== dropTop && dragTop + 1 !== dropTop) {
      const list = topLines.slice();
      const [moved] = list.splice(dragTop, 1);
      list.splice(dropTop > dragTop ? dropTop - 1 : dropTop, 0, moved);
      saveTop(list);
    }
    setDragTop(null);
    setDropTop(null);
  };
  const renderTopLines = () => (
    <div onDragOver={(e) => e.preventDefault()} onDrop={dropTopLine}>
      {topLines.map((t, ti) => (
        <div key={t.id}>
          {dragTop != null && dropTop === ti && <div className="h-[2px] bg-[#C1440E]" />}
          <div
            onDragOver={(e) => {
              if (dragTop == null) return;
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              setDropTop(e.clientY < box.top + box.height / 2 ? ti : ti + 1);
            }}
            style={{ backgroundColor: DAY_BG }}
            className={`flex h-[21px] items-center gap-1.5 border-t border-black px-2 ${dragTop === ti ? "opacity-40" : ""}`}
          >
            {/* The words are for typing; the rest of the line, chevron included, opens
                and closes the notes. */}
            <input
              value={t.text || ""}
              onChange={(e) => editTop(t.id, { text: e.target.value })}
              style={{ fieldSizing: "content" }}
              className="min-w-[6ch] max-w-[70%] bg-transparent text-[11px] font-semibold leading-[15px] text-neutral-900 outline-none"
            />
            <button onClick={() => editTop(t.id, { open: !t.open })} title={t.open ? "Close notes" : "Open notes"} className="flex h-full flex-1 items-center justify-end text-neutral-900 hover:text-[#9c7c33]">
              <ChevronDown size={12} className={`transition-transform ${t.open ? "rotate-180" : ""}`} />
            </button>
            <button onClick={() => addTopAfter(t.id)} title="Add a line under this one" className="flex shrink-0 items-center text-[#0f766e] hover:text-[#0c5e57]">
              <Plus size={11} strokeWidth={3} />
            </button>
            <span
              draggable
              onDragStart={() => setDragTop(ti)}
              onDragEnd={() => { setDragTop(null); setDropTop(null); }}
              title="Drag to move"
              className="flex shrink-0 cursor-grab items-center text-neutral-400 active:cursor-grabbing"
            >
              <GripVertical size={11} />
            </span>
            <button onClick={() => ask(() => saveTop(topLines.filter((x) => x.id !== t.id)))} title="Remove this line" className="flex shrink-0 items-center text-neutral-900 hover:text-[#C1440E]">
              <Trash2 size={11} />
            </button>
          </div>
          {t.open && (() => {
            // The notes are single lines, each with its own bin; notes typed earlier as one
            // box arrive split into lines.
            const items = t.items || String(t.notes || "").split(/\r?\n/).filter((x) => x.trim()).map((text, k) => ({ id: `${t.id}-n${k}`, text }));
            const setItems = (next) => editTop(t.id, { items: next });
            return (
              <div className="border-t border-black px-2 py-1" style={{ backgroundColor: DAY_BG }}>
                {items.map((it, k) => (
                  <div key={it.id} className={`flex h-[21px] items-center gap-1.5 pl-4 ${k ? "border-t border-neutral-300" : ""}`}>
                    <input
                      value={it.text}
                      onChange={(e) => setItems(items.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)))}
                      className="min-w-0 flex-1 bg-transparent text-[11px] leading-[15px] text-neutral-900 outline-none"
                    />
                    <button onClick={() => setItems(items.filter((x) => x.id !== it.id))} title="Remove this note" className="flex shrink-0 items-center text-neutral-900 hover:text-[#C1440E]">
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
                <button
                  onClick={() => setItems([...items, { id: newId(), text: "" }])}
                  className="flex h-[18px] items-center gap-[2px] pl-4 text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]"
                >
                  <Plus size={11} strokeWidth={3} />Add
                </button>
              </div>
            );
          })()}
        </div>
      ))}
      {dragTop != null && dropTop === topLines.length && <div className="h-[2px] bg-[#C1440E]" />}
      {/* With every line binned, one Add brings the first back. */}
      {topLines.length === 0 && (
        <button
          onClick={() => saveTop([{ id: newId(), text: "" }])}
          style={{ backgroundColor: DAY_BG }}
          className="flex h-[21px] w-full items-center gap-[2px] border-t border-black px-2 text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]"
        >
          <Plus size={11} strokeWidth={3} />Add
        </button>
      )}
    </div>
  );

  const renderToday = (first = false) => (
    <>
      <div className={`flex h-[21px] items-center gap-2 px-2 ${first ? "" : "border-t border-black"}`} style={{ backgroundColor: BAR_BG }}>
        <span className="text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">Today</span>
        {/* Just right of Today: the mini timer. */}
        {/* The timer moved to the top strip, beside the mark. */}
        <button onClick={downloadBackup} title="Download a backup of the dropdowns" className="ml-auto text-neutral-900 hover:text-[#9c7c33]">
          <Download size={12} strokeWidth={2.5} />
        </button>
      </div>
      {/* The Notes row at the top of Today is set aside now that each dropdown has its own
          notes on the right. Its text stays saved. */}
      {false && <div
        onClick={() => setNotesOpen(!notesOpen)}
        title={notesOpen ? "Close" : "Open"}
        className="flex min-h-[20px] cursor-pointer select-none items-start border-t border-black px-2 pt-[3px] pb-[2px] hover:brightness-[0.98]"
        style={{ backgroundColor: NOTES_BG }}
      >
        {/* Styled exactly like the Master, Silx and other lines under it: the whole line is the toggle. */}
        <span style={{ color: MEETING_ICON }} className="inline-flex items-center text-[11px] font-semibold leading-[15px]">Notes</span>
      </div>}
      {false && notesOpen && (
        <div className="grid grid-cols-5 gap-1.5 border-t border-black p-1.5" style={{ backgroundColor: NOTES_BG }}>
          {TODAY_NOTES.map(([k, label]) => (
            <div key={k} className="flex min-w-0 flex-col border-[3px] border-[#C1440E] p-1.5">
              <p className="mb-1 pl-[2px] text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">{label}</p>
              <div className="mb-1 flex items-center gap-1">
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(`tn-${k}`, "bold")} title="Bold the highlighted words" className="-m-1 flex h-6 w-6 items-center justify-center rounded text-neutral-900 hover:bg-black/5">
                  <span className="flex h-3 w-3 -translate-y-px items-center justify-center text-[17px] font-black leading-none">B</span>
                </button>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteRed(`tn-${k}`)} title="Turn the highlighted words red" className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5">
                  <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: INK_RED }} />
                </button>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteRed(`tn-${k}`, INK_BLACK)} title="Turn the highlighted words black" className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5">
                  <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: INK_BLACK }} />
                </button>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(`tn-${k}`, "insertUnorderedList")} title="Bullet the selected lines" className="flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]"><List size={14} strokeWidth={2.75} /></button>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(`tn-${k}`, "outdent")} title="Decrease indent" className="flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]"><ChevronsLeft size={14} strokeWidth={2.75} /></button>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(`tn-${k}`, "indent")} title="Increase indent" className="flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]"><ChevronsRight size={14} strokeWidth={2.75} /></button>
              </div>
              <RichLine
                plainBack
                html={cols.todayNotes?.[k] || ""}
                innerRef={(el) => { noteRefs.current[`tn-${k}`] = el; }}
                onInput={(html) => saveTodayNote(k, html)}
                className="rich-line note-plain block min-h-[30px] w-full flex-1 whitespace-pre-wrap break-words text-[11px] font-medium leading-[15px] text-neutral-900 outline-none"
              />
            </div>
          ))}
        </div>
      )}
      {/* The free lines under the Today bar are set aside for now; their text stays saved. */}
      {BOARDS.map(([b]) => (
        <div key={b}>{renderTodoLines(b, 0)}</div>
      ))}
    </>
  );

  // A company day line: just the letter codes of the ticked points, dash separated,
  // as in AB-SC-FI-CU. What is in brackets shows on hover; the picker below is unchanged
  // and anything typed in brackets stays saved.
  // The hyper-prios lead, together in one small soft-gold box, same weight as the rest.
  // Reviewall: the one tickable reminder. On the day line a click opens a viewer that
  // walks the reminders one at a time. Which line has it open, and where it stands, are
  // remembered in this browser.
  const [revOpen, setRevOpenRaw] = useState(() => { try { return localStorage.getItem("daily-review-open") || null; } catch { return null; } });
  const [revAt, setRevAtRaw] = useState(() => { try { return Number(localStorage.getItem("daily-review-at")) || 0; } catch { return 0; } });
  const setRevOpen = (v) => { setRevOpenRaw(v); try { v ? localStorage.setItem("daily-review-open", v) : localStorage.removeItem("daily-review-open"); } catch {} };
  // The small play icon after Reviewall turns stepping on or off. Only while it is on does a
  // click on the line bring up the next reminder. Remembered in this browser.
  const [revArmed, setRevArmedRaw] = useState(() => { try { return localStorage.getItem("daily-review-armed") === "1"; } catch { return false; } });
  const setRevArmed = (v) => { setRevArmedRaw(v); try { localStorage.setItem("daily-review-armed", v ? "1" : "0"); } catch {} };
  const setRevAt = (n) => { setRevAtRaw(n); try { localStorage.setItem("daily-review-at", String(n)); } catch {} };
  // The reminders as the day line shows them: empty brackets left off. The pinned ones stand
  // on the line all day; Reviewall walks through the rest.
  const reminders = (line, pinned) => (boards.master?.points?.errand || []).filter((p) => (line.pins || []).includes(p.id) === pinned).map((p) => String(p.code || "").replace(/\s*\(\s*\)\s*$/, "").trim()).filter(Boolean);
  // Which sub lists are open on the day lines. Remembered in this browser.
  const [subOpen, setSubOpenRaw] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem("daily-sub-open") || "[]");
      if (!Array.isArray(v)) return [];
      // Older saves could hold several on one day line: the last one opened stays.
      const byLine = new Map(v.map((k) => [subLineOf(k), k]));
      return [...byLine.values()];
    } catch { return []; }
  });
  const toggleSubOpen = (key) => {
    // Only one list shows on a day line: opening one shuts whichever was open there.
    const others = subOpen.filter((k) => subLineOf(k) !== subLineOf(key));
    const next = subOpen.includes(key) ? others : [...others, key];
    setSubOpenRaw(next);
    try { localStorage.setItem("daily-sub-open", JSON.stringify(next)); } catch {}
  };
  const subsOf = (it) => (it?.subs || []).filter((x) => String(x.text || "").trim());
  const allPoints = (b) => { const pts = boards[b].points; return [...HYPER_GROUPS, "core", ...REST_GROUPS].flatMap((g) => pts[g] || []); };
  // `gs`: on Says Media, only that section's groups, so a shared name finds its own point.
  const renderShortLine = (b, codes, idx, gs) => {
    const hyper = new Set(HYPER_GROUPS.filter((g) => !gs || gs.includes(g)).flatMap((g) => boards[b].points[g] || []).map((it) => it.code));
    const items = codes.map((c) => ({ c, s: shortCode(c) })).filter((x) => x.s);
    const word = (x, k) => {
      const it = (gs ? gs.flatMap((g) => boards[b].points[g] || []) : allPoints(b)).find((p) => p.code === x.c);
      const key = `${b}-${idx}-${it?.id}`;
      return (
        <Fragment key={x.c}>
          {k > 0 && "-"}
          {subsOf(it).length ? (
            // A name with a sub list is purple, and a click opens or closes the list under the line.
            <CodeHint
              hint={codeBrackets(x.c)}
              onClick={(e) => { e.stopPropagation(); toggleSubOpen(key); }}
              title={subOpen.includes(key) ? "Close the sub list" : "Open the sub list"}
              // The one whose list is open is white on purple, with no padding, so it takes exactly the space it always did.
              className={subOpen.includes(key) ? "cursor-pointer bg-[#9D00FF] text-white" : "cursor-pointer text-[#9D00FF]"}
            >
              {x.s}
            </CodeHint>
          ) : codeBrackets(x.c) ? <CodeHint hint={codeBrackets(x.c)}>{x.s}</CodeHint> : x.s}
        </Fragment>
      );
    };
    const top = items.filter((x) => hyper.has(x.c));
    const rest = items.filter((x) => !hyper.has(x.c));
    return (
      // All one run of text, so the full names wrap like a sentence; the gold box follows onto each line it reaches.
      // Wider line spacing so two wrapped lines of box never touch; the negative margin keeps a single line as slim as ever.
      // The box hangs out 4px to the left (its border and padding) on every line it reaches, so its
      // words start on the same edge as every plain line.
      <div className="-my-[2px] break-words text-[11px] font-semibold leading-[19px] text-neutral-900">
        {top.length > 0 && (
          <span className="-ml-1 px-1 pt-px [-webkit-box-decoration-break:clone] [box-decoration-break:clone]" style={GOLD_BOX}>{top.map(word)}</span>
        )}
        {top.length > 0 && rest.length > 0 && "-"}
        {rest.map(word)}
      </div>
    );
  };

  // Plain function, not a component: a nested component would remount on every
  // keystroke and throw the caret to the end of the field.
  // `only` picks one of the two day lines: 0 is today, 1 is the day being planned.
  const renderTodoLines = (b, only) => (
    // Today's lines sit on the faint pink wash; the day being planned stays white.
    <div className="border-t border-black" style={{ backgroundColor: only === 0 ? DAY_BG : "#FFFFFF" }}>
      {boards[b].lines.map((line, idx) => {
        if (only != null && idx !== only) return null;
        const open = boards[b].open === idx;
        const { meetings, points } = boards[b];
        // Selected points keep their group on the line: meetings, core codes, then the rest.
        const coreCodes = [...HYPER_GROUPS, "core"].filter((g) => isShown(b, g)).flatMap((g) => (points[g] || []).filter((it) => String(it.code || "").trim() && line.codes.includes(tickKey(b, g, it.code)))).map((it) => it.code);
        // Reminders are pinned, not ticked, so ticks they held from before are left out.
        const pinned = b === "master" ? reminders(line, true) : [];
        const restCodes = REST_GROUPS.filter((g) => g !== "errand" && isShown(b, g)).flatMap((g) => (points[g] || []).filter((it) => String(it.code || "").trim() && line.codes.includes(tickKey(b, g, it.code)))).map((it) => it.code);
        return (
          // A heavy rule between today and the next day, so the two never blur.
          // Only the pair needs a rule between them; a single line already sits under
          // the wrapper's own line.
          <div key={idx} className={idx === 0 || only != null ? "" : "border-t border-black"}>
            {/* The whole line is the toggle – no chevron. */}
            <div
              onClick={() => { setPicked(`${b}-${idx}`); openLine(b, open ? null : idx); }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => dropOnLine(b, idx)}
              title="Choose to-dos"
              style={picked === `${b}-${idx}` ? { backgroundColor: "#CDEFD3" } : undefined}
              className="flex min-h-[20px] cursor-pointer items-start hover:brightness-[0.98]"
            >
              {/* Meetings lead, the core codes sit under them, then the long list. */}
              <div className="flex flex-1 flex-col gap-0 px-2 pt-[3px] pb-[2px]">
                {line.meetings.some((m) => String(m.name || "").trim() || String(boards[b].meetings.find((x) => x.id === m.id)?.name || "").trim()) && (
                  <div className="order-1 flex flex-wrap items-center gap-x-2 gap-y-0 leading-[16px]">
                    {line.meetings.map((m, mi) => {
                      // A meeting with no name here or in the list below shows nothing but its marks, so it is left out.
                      if (!String(m.name || "").trim() && !String(boards[b].meetings.find((x) => x.id === m.id)?.name || "").trim()) return null;
                      // A permanent meeting is changed on the line for this day only: the copy in the
                      // dropdown list keeps its name. Its edit is keyed to the line, as both lines can carry it.
                      const perm = m.permanent || boards[b].meetings.some((x) => x.id === m.id && x.permanent);
                      const editKey = perm ? `${idx}:${m.id}` : m.id;
                      return (
                      <span
                        key={m.id}
                        draggable={editing !== editKey && inFill !== m.id}
                        // A double click renames it here. A one-off is renamed everywhere; a permanent
                        // one only on this line, for this day.
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditing(editKey);
                        }}
                        onDragStart={(e) => { e.stopPropagation(); setDrag({ from: "line", board: b, lineIdx: idx, index: mi, id: m.id }); }}
                        onDragEnd={() => { setDrag(null); setDropL(null); }}
                        // Over the left half it lands before this meeting, over the right half after it.
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (drag?.from !== "line" || drag.board !== b || drag.lineIdx !== idx) return;
                          const box = e.currentTarget.getBoundingClientRect();
                          const at = e.clientX < box.left + box.width / 2 ? mi : mi + 1;
                          if (dropL?.board !== b || dropL.lineIdx !== idx || dropL.index !== at) setDropL({ board: b, lineIdx: idx, index: at });
                        }}
                        onDrop={(e) => {
                          e.stopPropagation();
                          if (drag?.from === "line" && drag.board === b && drag.lineIdx === idx) {
                            const at = dropL?.board === b && dropL.lineIdx === idx ? dropL.index : mi;
                            moveInLine(b, idx, drag.index, at > drag.index ? at - 1 : at);
                          } else dropOnLine(b, idx);
                          setDrag(null);
                          setDropL(null);
                        }}
                        className={`relative inline-flex cursor-grab items-center gap-0 text-[11px] font-semibold leading-[16px] text-neutral-900 active:cursor-grabbing ${drag?.from === "line" && drag.lineIdx === idx && drag.index === mi ? "opacity-40" : ""}`}
                      >
                        {/* A red upright line shows exactly where the meeting will land. */}
                        {drag?.from === "line" && drag.board === b && drag.lineIdx === idx && dropL?.board === b && dropL.lineIdx === idx &&
                          dropL.index !== drag.index && dropL.index !== drag.index + 1 && (dropL.index === mi || dropL.index === mi + 1) &&
                          (dropL.index === mi || mi === line.meetings.length - 1) && (
                          <span className={`pointer-events-none absolute -bottom-px -top-px w-[2px] bg-[#C1440E] ${dropL.index === mi ? "-left-[5px]" : "-right-[5px]"}`} />
                        )}
                        {/* Plain text until double clicked, so the bin sits right after the words. */}
                        {editing === editKey ? (
                          <input
                            ref={(el) => { if (el && document.activeElement !== el) el.focus(); }}
                            value={m.name}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                            onChange={(e) => (perm
                              ? patchLine(b, idx, { meetings: line.meetings.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x)) })
                              : renameMeeting(b, m.id, e.target.value))}
                            onBlur={() => setEditing(null)}
                            style={{ width: `${Math.max(2, m.name.length)}ch` }}
                            className="bg-transparent text-[11px] leading-[15px] outline-none"
                          />
                        ) : (
                          <span className="mr-[3px] leading-[15px]">
                            {/* A day copy left blank falls back to its name in the list, so a meeting never shows as just its marks. */}
                            {String(m.name || "").trim() ? m.name : boards[b].meetings.find((x) => x.id === m.id)?.name || ""}
                            {/* Its location, date and time follow the name with no space: DentistMarinaN25W15. */}
                            {m.location || boards[b].meetings.find((x) => x.id === m.id)?.location || ""}
                            {!perm && whenCode(m.date, m.time)}
                          </span>
                        )}
                        {/* The Lshopgroom meeting takes brackets on the day line, to type anything into in red.
                            Known by its mark, not its name, so renaming it keeps them. */}
                        {(m.brackets || boards[b].meetings.some((x) => x.id === m.id && x.brackets)) && (
                          // The whole bracket, with a little room inside even when empty, is one easy
                          // target: a click anywhere on it puts the caret at the end, ready to type.
                          <span
                            onMouseEnter={() => setInFill(m.id)}
                            onMouseLeave={() => setInFill(null)}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!e.target.isContentEditable) focusEnd(e.currentTarget.querySelector("[contenteditable]"));
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            title="Click to type"
                            className="group/fill mr-[3px] cursor-text"
                          >
                            (
                            {/* Shut tight while empty; a little room opens only while typing in it. */}
                            <span className="inline-block group-focus-within/fill:min-w-[3ch]">
                              <FillText key={`${b}-${idx}-${m.id}-fill`} text={line.fills?.[`meet-${m.id}`] || ""} onChange={(t) => setFill(b, idx, `meet-${m.id}`, t)} />
                            </span>
                            )
                          </span>
                        )}
                        {/* The marks on a meeting share one burgundy. */}
                        <Calendar size={10} className="shrink-0" style={{ color: MEETING_ICON }} />
                        {/* Send it back down to the picker, still draggable for order. */}
                        <button
                          onClick={(e) => { e.stopPropagation(); sendBack(b, idx, m); }}
                          title="Put this back in the list below"
                          style={{ color: MEETING_ICON }}
                          className="flex shrink-0 items-center self-center leading-none transition-opacity hover:opacity-70"
                        >
                          <ChevronDown size={10} strokeWidth={3} />
                        </button>
                        <GripVertical size={10} className="shrink-0 cursor-grab" style={{ color: MEETING_ICON }} />
                        <button
                          onClick={(e) => { e.stopPropagation(); ask(() => dropMeeting(b, idx, m.id), "Delete this meeting from this day?"); }}
                          title="Remove"
                          style={{ color: MEETING_ICON }}
                          className="flex shrink-0 items-center self-center leading-none transition-opacity hover:opacity-70"
                        >
                          <Trash2 size={10} />
                        </button>
                      </span>
                      ); })}
                  </div>
                )}
                {/* Nothing showing on the line (a meeting with no name does not count): the board name stands in. */}
                {!line.meetings.some((m) => String(m.name || "").trim() || String(boards[b].meetings.find((x) => x.id === m.id)?.name || "").trim()) && coreCodes.length === 0 && restCodes.length === 0 && !pinned.length && !(b === "master" && line.reviewall) && (
                  <span style={{ color: MEETING_ICON }} className="inline-flex items-center text-[11px] font-semibold leading-[15px]">
                    {BOARD_TAGS[b]}
                  </span>
                )}
                {/* Finestate spells its points out in full; a company board shows only
                    the letter codes. */}
                {MEETING_BOARDS.includes(b) ? (
                  <>
                    {/* All the ticked points run on as one line of text, so the next one starts right after the last square. */}
                    {/* On both day lines Errands (once Ycfoodmd) sits on a row of its own, straight under the meetings. */}
                    {(() => {
                      const all = [...coreCodes, ...restCodes];
                      // Its ticked sub entries (the points stepped in under it, at any depth) follow it on that row.
                      let subs = [];
                      {
                        for (const g of ["core", "errand", "rest"]) {
                          const list = points[g] || [];
                          const at = list.findIndex((p) => /^\s*(ycfood|errands(?!\s*prios))/i.test(p.code));
                          if (at >= 0) subs = [...subs, ...list.slice(at + 1, blockEnd(list, at)).map((p) => p.code)];
                        }
                      }
                      // Everything ticked in the Errands+Reminders column shares that row, in the column's order.
                      const errandCol = (points.errand || []).map((p) => p.code).filter((c) => all.includes(c));
                      const own = [...new Set([...all.filter((c) => /^\s*(ycfood|errands(?!\s*prios))/i.test(c)), ...subs.filter((c) => all.includes(c)), ...errandCol])];
                      const rest = all.filter((c) => !own.includes(c));
                      // A fine dashed rule parts the three rows (meetings, Ycfoodmd, the rest), only
                      // where a row sits under another.
                      const hasMeet = line.meetings.some((m) => String(m.name || "").trim() || String(boards[b].meetings.find((x) => x.id === m.id)?.name || "").trim());
                      // It runs edge to edge, under the up arrow too on the line being planned.
                      const rule = `-ml-2 ${idx === 1 ? "-mr-[38px] pr-[38px]" : "-mr-2 pr-2"} mt-[2px] border-t border-dashed border-[#C97A66] pl-2 pt-[2px]`;
                      return (
                        <>
                          {/* Meetings keep the top row; everything else runs on together in one row under them. */}
                          {/* Then Y on its own row, and under it what is ticked in the third column (Reminders), each parted by the rule. */}
                          {(() => {
                            const yRow = [...own, ...rest].filter((c) => !errandCol.includes(c));
                            return (<>
                              {yRow.length > 0 && <div className={`order-2 ${hasMeet ? rule : ""}`}>{renderCodeLine(b, yRow, "#171717", idx, subs)}</div>}
                              {/* Reminders no longer tick onto the line: only Reviewall does, and a click on it opens the viewer. */}
                              {/* Reviewall in black, then the pinned reminders in the list's order, always there, then the
                                  one Reviewall is showing: each click steps on, blank first, round and round. */}
                              {b === "master" && (line.reviewall || pinned.length > 0) && (
                                <div className={`order-3 text-[11px] font-semibold leading-[15px] text-[#B01E2F] ${hasMeet || yRow.length ? rule : ""}`}>
                                  {(() => {
                                    const k = `${b}-${idx}`;
                                    const list = line.reviewall ? reminders(line, false) : [];
                                    const at = revOpen === k ? Math.min(Math.max(0, revAt), list.length) : 0;
                                    const step = (e) => {
                                      e.stopPropagation();
                                      const next = (at + 1) % (list.length + 1);
                                      setRevAt(next);
                                      setRevOpen(next ? k : null);
                                    };
                                    const shown = [...pinned, ...(at > 0 ? [list[at - 1]] : [])];
                                    return (
                                      <span onClick={line.reviewall && revArmed ? step : undefined} title={line.reviewall && revArmed ? "Next reminder" : undefined} className={line.reviewall && revArmed ? "cursor-pointer" : ""}>
                                        {line.reviewall && (
                                          <span className="text-neutral-900">
                                            Reviewall
                                            <button
                                              onClick={(e) => { e.stopPropagation(); if (revArmed) { setRevAt(0); setRevOpen(null); } setRevArmed(!revArmed); }}
                                              title={revArmed ? "Stop stepping through reminders" : "Click, then click the line to step through reminders"}
                                              className="mx-1 inline-flex align-middle hover:opacity-70"
                                            >
                                              <Play size={9} strokeWidth={2.5} fill={revArmed ? "#C1440E" : "none"} style={{ color: revArmed ? "#C1440E" : "#A3A3A3" }} />
                                            </button>
                                            {shown.length > 0 && ": "}
                                          </span>
                                        )}
                                        {shown.map((t, i) => (
                                          <Fragment key={i}>
                                            {t}
                                            {i < shown.length - 1 && <span className="mx-1.5 inline-block h-[5px] w-[5px] bg-[#B01E2F]" style={{ verticalAlign: "1.5px" }} />}
                                          </Fragment>
                                        ))}
                                      </span>
                                    );
                                  })()}
                                </div>
                              )}
                            </>);
                          })()}
                        </>
                      );
                    })()}
                  </>
                ) : BRAND_GROUPS[b] ? (
                  // Says Media: a row for each section (SM, SY, DS), parted by the same fine
                  // dashed rule as the Master line. A section with nothing ticked takes no row.
                  (() => {
                    const rule = `-ml-2 ${idx === 1 ? "-mr-[38px] pr-[38px]" : "-mr-2 pr-2"} mt-[2px] border-t border-dashed border-[#C97A66] pl-2 pt-[3px]`;
                    const rows = BRAND_ROWS.map(([tag, gs]) => [tag, gs.flatMap((g) => (points[g] || []).filter((it) => String(it.code || "").trim() && line.codes.includes(tickKey(b, g, it.code)))).map((it) => it.code), gs]).filter(([, codes]) => codes.length);
                    return rows.map(([tag, codes, gs], ri) => (
                      <div key={tag} className={`flex items-start gap-[7px] ${ri > 0 ? rule : ""}`}>
                        {/* The tag only shows with more than one section. A fixed width, so the codes all start on the same edge. */}
                        {BRAND_ROWS.length > 1 && <span className="w-[20px] shrink-0 text-[11px] font-bold leading-[15px] text-[#C1440E]">{tag}:</span>}
                        <div className="min-w-0 flex-1">{renderShortLine(b, codes, idx, gs)}</div>
                      </div>
                    ));
                  })()
                ) : (
                  (coreCodes.length > 0 || restCodes.length > 0) &&
                    renderShortLine(b, [...coreCodes, ...restCodes], idx)
                )}
              </div>

              {idx === 1 && (
                <button
                  onClick={(e) => { e.stopPropagation(); swapLines(b); }}
                  title="Make this today"
                  className="shrink-0 px-2 py-0.5 text-neutral-400 hover:text-[#9c7c33]"
                >
                  <ChevronUp size={14} />
                </button>
              )}
            </div>

            {/* Open sub lists: just the point's lines, in purple, snug under the day line with no
                gaps, on the same left edge as the words above. */}
            {(() => {
              const lists = MEETING_BOARDS.includes(b) ? [] : [...HYPER_GROUPS, "core", ...REST_GROUPS].filter((g) => isShown(b, g)).flatMap((g) => (boards[b].points[g] || []).filter((it) => line.codes.includes(tickKey(b, g, it.code)) && subsOf(it).length && subOpen.includes(`${b}-${idx}-${it.id}`)));
              return lists.length > 0 && (
                <div className="-mt-[2px] px-2 pb-[3px] text-[11px] leading-[15px]">
                  {lists.flatMap((it) => subsOf(it)).map((x) => (
                    <p key={x.id} style={levelOf(x) ? { paddingLeft: `${12 * levelOf(x)}px` } : undefined} className="whitespace-pre-wrap break-words text-[#9D00FF]">{x.text}</p>
                  ))}
                </div>
              );
            })()}
            {open && (
              // Master carries a meetings column as well; the company boards are just
              // their two point columns.
              // No background of its own, so an open picker keeps the board's colour.
              // Master: core, meetings, the long list. A company board: prios,
              // non-prios and its department notes.
              // On trial for Finestate: its core points column is set aside, so meetings (left)
              // and the long list (right) share the top row in two equal halves.
              // Master: Reminders and To do take only the height they need; any spare height falls below HF list.
              <div className={`grid ${b === "master" ? "grid-cols-5 grid-rows-[auto_auto_1fr]" : "grid-cols-2"} items-start gap-1.5 border-t border-[#C1440E] px-2 py-1.5`}>
                {MEETING_BOARDS.includes(b) && (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => { if (drag?.from === "pool") dropPoolMeeting(b); else returnToPool(b); }}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropM(null); }}
                  // Meetings come first, on the left; the core codes sit in the middle.
                  className={`${isRed(`${b}-meetings`) ? "ink-red " : ""}relative order-1 col-start-1 row-span-3 row-start-1 flex min-w-0 flex-col gap-1 self-stretch border-[3px] border-[#C1440E] p-1.5`}
                >
                  <p className="flex items-center pl-[2px] text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">{colTitle(`${b}-meetings`, "Meetings")}{inkToggle(`${b}-meetings`, true)}</p>
                  {meetings.map((m, mi) => (
                    <div key={m.id}>
                    {/* A red marker shows exactly where the meeting will land. */}
                    {drag?.from === "pool" && drag.board === b && dropM?.board === b && dropM.index === mi && (
                      <div className="mb-1 h-[2px] w-full bg-[#C1440E]" />
                    )}
                    <div
                      onDoubleClick={() => setEditing(`pool-${m.id}`)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        const box = e.currentTarget.getBoundingClientRect();
                        setDropM({ board: b, index: e.clientY < box.top + box.height / 2 ? mi : mi + 1 });
                      }}
                      onDrop={(e) => { e.stopPropagation(); dropPoolMeeting(b); }}
                      className={`flex w-full items-start gap-1.5 rounded border bg-white px-1.5 py-0.5 text-[11px] font-semibold text-neutral-700 hover:text-neutral-900 ${m.permanent ? "border-[#C1440E]" : "border-neutral-300 hover:border-neutral-400"} ${drag?.from === "pool" && drag.board === b && drag.index === mi ? "opacity-40" : ""}`}
                    >
                      {/* The name, then straight after it the date and time code (N25W15).
                          A ticked reminder has no date. */}
                      {/* Name, location, date and time all written together. Click to change them. */}
                      <button type="button" onClick={(e) => openMeetForm(e, b, m.id)} title="Change this meeting" className="ink-text min-w-0 flex-1 whitespace-pre-wrap break-all text-left leading-[15px]">
                        {meetLabel(m)}
                      </button>
                      <button onClick={(e) => openMeetForm(e, b)} title="Add a meeting" className="flex h-[15px] shrink-0 items-center text-[#0f766e] hover:text-[#0c5e57]">
                        <Plus size={11} strokeWidth={3} />
                      </button>
                      {/* Click to put it on the line above. A one off leaves this list,
                          a permanent one stays here. */}
                      <button
                        onClick={() => pickMeeting(b, idx, m)}
                        title="Put this on the line above"
                        style={{ color: MEETING_ICON }}
                        className="flex h-[15px] shrink-0 items-center transition-opacity hover:opacity-70"
                      >
                        <ChevronUp size={11} strokeWidth={3} />
                      </button>
                      {/* The box holds a text field, so dragging starts from the handle. */}
                      <span
                        draggable
                        onDragStart={() => setDrag({ from: "pool", board: b, index: mi, id: m.id })}
                        onDragEnd={() => { setDrag(null); setDropM(null); }}
                        title="Drag to move"
                        className="flex h-[15px] shrink-0 cursor-grab items-center text-neutral-400 active:cursor-grabbing"
                      >
                        <GripVertical size={11} />
                      </span>
                      <button
                        onClick={() => ask(() => saveMeetings(b, meetings.filter((x) => x.id !== m.id)))}
                        title="Remove this meeting"
                        className="flex h-[15px] shrink-0 items-center text-neutral-900 hover:text-[#C1440E]"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                    </div>
                  ))}
                  {drag?.from === "pool" && drag.board === b && dropM?.board === b && dropM.index === meetings.length && (
                    <div className="h-[2px] w-full bg-[#C1440E]" />
                  )}

                  {/* The add sits right under the last box and opens the meeting table. */}
                  <button
                    onClick={(e) => openMeetForm(e, b)}
                    title="Add a meeting"
                    className="flex h-[19px] w-full items-center justify-center rounded border border-neutral-300 bg-white px-1.5 text-[#9c7c33] hover:border-neutral-400 hover:opacity-70"
                  >
                    <Plus size={12} />
                  </button>
                  {meetForm?.b === b && (
                    <MeetForm
                      anchor={meetForm.anchor}
                      init={meetForm.id ? boards[b].meetings.find((x) => x.id === meetForm.id) : {}}
                      onClose={() => setMeetForm(null)}
                      onSave={(f) => saveMeetForm(b, meetForm.id, f)}
                    />
                  )}
                </div>
                )}

                {/* Finestate: Errands (its own column, right after Meetings), then Y. */}
                {(b === "master" ? ["errand", "rest"] : ["core", "rest"]).map((col) => { const gi = col === "core" ? 0 : 1; const tail = col === "errand" ? "errand" : "rest"; return (
                  <div key={col} className={`${col === "rest" ? "order-3" : "order-2"} ${b === "master" ? (col === "rest" ? "col-start-2 row-span-3 row-start-1" : "col-start-3 row-span-3 row-start-1") : ""} ${isRed(`${b}-${col}`) ? "ink-red" : ""} relative min-w-0 self-stretch border-[3px] border-[#C1440E] p-1.5`}>
                    {/* Purple plus, top right: opens every sub list in this box at once, then a minus shuts them all. */}
                    {HYPER_ONLY.includes(b) && (() => {
                      const gs = colGroups(b, col);
                      const withSubs = gs.flatMap((g) => (points[g] || []).filter((p) => (p.subs || []).length));
                      if (!withSubs.length) return null;
                      const allOpen = withSubs.every((p) => !p.subsClosed);
                      return (
                        <button
                          onClick={() => savePoints(b, { ...boards[b].points, ...Object.fromEntries(gs.map((g) => [g, (boards[b].points[g] || []).map((p) => ((p.subs || []).length ? { ...p, subsClosed: allOpen } : p))])) })}
                          title={allOpen ? "Close all sub lists" : "Open all sub lists"}
                          className="absolute right-1.5 top-1.5 z-10 flex h-[15px] items-center text-[#9D00FF] hover:opacity-70"
                        >
                          {allOpen ? <Minus size={12} strokeWidth={3} /> : <Plus size={12} strokeWidth={3} />}
                        </button>
                      );
                    })()}
                    <div
                      className="flex h-full flex-col gap-1"
                      onDragOver={(e) => {
                        e.preventDefault();
                        // Below the last line, a line from another column lands at the foot.
                        if (b === "master" && rowDragging && (!(points[tail] || []).length || (e.target === e.currentTarget && e.clientY >= e.currentTarget.lastElementChild.getBoundingClientRect().bottom))) {
                          setDropP({ board: b, group: tail, index: (points[tail] || []).length });
                        }
                      }}
                      onDrop={() => dropPoint(b)}
                      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropP(null); }}
                    >
                      {(() => {
                        const groups = colGroups(b, col);
                        const lists = groups.map((g) => points[g] || []);
                        // Finestate's columns carry titles, Errands and Y, like the columns beside them.
                        if (b === "master") return (
                          <p className="flex items-center pl-[2px] text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">
                            {colTitle(`${b}-${col}`, col === "errand" ? "Reminders" : "Y")}
                            {inkToggle(`${b}-${col}`, true)}
                            {lists.some(hasHeads) && foldLink(lists.some(anyShut), () => foldAllPoints(b, groups))}
                          </p>
                        );
                        if (!lists.some(hasHeads)) return null;
                        return <div className="flex h-[13px] items-center">{foldLink(lists.some(anyShut), () => foldAllPoints(b, groups))}</div>;
                      })()}
                      {(GROUP_LABELS[b] || [])[gi] && !(col === "core" && b !== "master") && (
                        <p className="flex items-center pl-[2px] text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">{colTitle(`${b}-g${gi}`, GROUP_LABELS[b][gi])}:{inkToggle(`${b}-${col}`, true)}</p>
                      )}
                      {BRAND_GROUPS[b] && col === "core" && (
                        <p className="flex items-center pl-[2px] text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">{colTitle(`${b}-hyperprios`, "Hyper-prios")}:{inkToggle(`${b}-${col}`, true)}</p>
                      )}
                      {/* A company board's Prios column holds two groups: Hyper-prios on top, then the
                          regular ones; points are dragged between them. */}
                      {/* Reviewall: the fixed first reminder, set in by the system. Not editable, no
                          brackets, and the only one in this column with a tick box. */}
                      {b === "master" && col === "errand" && (
                        <div className="flex items-start gap-1 rounded border border-neutral-300 bg-white py-0.5 pl-1 pr-1.5 text-[11px] font-semibold text-neutral-900">
                          <span className="h-[15px] w-[11px] shrink-0" />
                          <span className="flex h-[15px] shrink-0 items-center">
                            <input
                              type="checkbox"
                              checked={!!line.reviewall}
                              onChange={() => patchLine(b, idx, { reviewall: !line.reviewall })}
                              className="block h-3 w-3 cursor-pointer"
                              style={{ accentColor: GOLD, margin: 0 }}
                            />
                          </span>
                          <span className="ink-text leading-[15px]">Reviewall</span>
                        </div>
                      )}
                      {colGroups(b, col).map((g, gIdx) => {
                        const list = points[g] || [];
                        return (
                      // Each brand sits in its own thin frame, its name on a slim strip across the top.
                      // With just one brand showing there is no frame and no strip, like the other boards.
                      <div key={g} className={BRAND_GROUPS[b] && colGroups(b, col).length > 1 ? "flex flex-col gap-1 border border-[#C1440E] px-1 pb-1" : "contents"}>
                      {BRAND_GROUPS[b] ? colGroups(b, col).length > 1 && (
                        <p className="-mx-1 flex h-[20px] items-center border-b border-[#C1440E] bg-[#F9E1D8] px-1 text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-[#C1440E]">{colTitle(`${b}-${g}`, BRAND_LABELS[g])}:</p>
                      ) : col === "core" && b !== "master" && (
                        <p className="flex items-center pl-[2px] text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">{colTitle(`${b}-${g}`, g === "hyper" ? "Hyper-prios" : "Regular prios")}:{gIdx === 0 && inkToggle(`${b}-${col}`, true)}</p>
                      )}
                      {/* An empty group still takes a dragged point. */}
                      {list.length === 0 && (
                        <div
                          onDragOver={(e) => { e.preventDefault(); setDropP({ board: b, group: g, index: 0 }); }}
                          onDrop={(e) => { e.stopPropagation(); dropPoint(b); }}
                          // The empty space also takes a click to start its first point.
                          onClick={() => addPoint(b, g)}
                          title="Drag a point here, or click to add one"
                          className={`cursor-pointer h-[19px] rounded border border-dashed ${pointDragging(b) && dropP?.board === b && dropP.group === g ? "border-[#C1440E]" : "border-neutral-300"}`}
                        />
                      )}
                      {list.map((it, pi) => hiddenRows(list).has(it.id) ? null : (
                        <div key={it.id}>
                        {/* A red marker shows exactly where the point will land. */}
                        {pointDragging(b) && dropP?.board === b && dropP.group === g && dropP.index === pi && (
                          <div className="mb-1 h-[2px] w-full bg-[#C1440E]" />
                        )}
                        <div
                          onDoubleClick={() => setEditing(it.id)}
                          // A group head opens and closes with a click anywhere on its line.
                          onClick={(e) => {
                            if (!isHead(list, pi) || editing === it.id) return;
                            if (e.target.closest("button, input[type=checkbox], [draggable]")) return;
                            togglePointClosed(b, g, it.id);
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            const box = e.currentTarget.getBoundingClientRect();
                            setDropP({ board: b, group: g, index: e.clientY < box.top + box.height / 2 ? pi : pi + 1 });
                          }}
                          onDrop={(e) => { e.stopPropagation(); dropPoint(b); }}
                          // A stepped in point is the same box, shifted from the left, a step at a time.
                          style={levelOf(it) ? { marginLeft: `${20 * levelOf(it)}px` } : undefined}
                          className={`flex items-start gap-1 rounded border border-neutral-300 bg-white py-0.5 pl-1 pr-1.5 text-[11px] font-semibold text-neutral-700 hover:border-neutral-400 hover:text-neutral-900 ${dragP?.group === g && dragP.board === b && dragP.index === pi ? "opacity-40" : ""}`}
                        >
                          {/* A group head opens and closes at a click; other points keep the space. */}
                          <span className="flex h-[15px] w-[11px] shrink-0 items-center">
                            {isHead(list, pi) && (
                              <button onClick={() => togglePointClosed(b, g, it.id)} title={it.closed ? "Open" : "Close"} className="flex items-center text-neutral-900 hover:text-[#C1440E]">
                                {it.closed ? <ChevronRight size={11} strokeWidth={2.75} /> : <ChevronDown size={11} strokeWidth={2.75} />}
                              </button>
                            )}
                          </span>
                          {/* Boxed to the line height so it sits dead centre on the words. */}
                          {/* Reminders carry a pin, not a tick box: only Reviewall, at the top, is ticked.
                              Pinned, it stands on this day line until it is unpinned. */}
                          {g === "errand" && (
                            <button
                              onClick={() => patchLine(b, idx, { pins: (line.pins || []).includes(it.id) ? line.pins.filter((x) => x !== it.id) : [...(line.pins || []), it.id] })}
                              title={(line.pins || []).includes(it.id) ? "Unpin from this day" : "Pin to this day"}
                              className={`flex h-[15px] shrink-0 items-center ${(line.pins || []).includes(it.id) ? "text-[#B01E2F]" : "text-neutral-400 hover:text-[#B01E2F]"}`}
                            >
                              <Pin size={11} strokeWidth={2.5} fill={(line.pins || []).includes(it.id) ? "currentColor" : "none"} />
                            </button>
                          )}
                          {g !== "errand" && <span className="flex h-[15px] shrink-0 items-center">
                            <input
                              type="checkbox"
                              checked={line.codes.includes(tickKey(b, g, it.code))}
                              onChange={() => toggleTodo(b, idx, tickKey(b, g, it.code))}
                              className="block h-3 w-3 cursor-pointer"
                              style={{ accentColor: GOLD, margin: 0 }}
                            />
                          </span>}
                          {/* A long point runs on to the next line instead of being cut off. */}
                          <AutoTextarea
                            boxRef={(el) => { if (el && editing === it.id && document.activeElement !== el) el.focus(); }}
                            value={it.code}
                            // Foodycmd is fixed here: its brackets are typed into only on the day line above.
                            readOnly={editing !== it.id || /^\s*foodycmd/i.test(it.code)}
                            onChange={(e) => {
                              const el = e.currentTarget, pos = el.selectionStart;
                              const got = renamePoint(b, g, it.id, e.target.value.replace(/\r?\n/g, ""));
                              // Keep the cursor where the typing is when the brackets are added or kept.
                              if (g === "errand" && got !== e.target.value) requestAnimationFrame(() => { const at = got === false ? Math.max(0, pos) : pos; el.setSelectionRange(at, at); });
                            }}
                            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
                            onBlur={() => setEditing(null)}
                            className={`whitespace-pre-wrap break-all bg-transparent leading-[15px] outline-none ${editing === it.id ? "" : "pointer-events-none"}`}
                          />
                          {/* Both ways always there: each press is one step, up to four in. */}
                          <button onClick={() => addPointAfter(b, g, it.id)} title="Add a point under this one" className="flex h-[15px] shrink-0 items-center text-[#0f766e] hover:text-[#0c5e57]">
                            <Plus size={11} strokeWidth={3} />
                          </button>
                          {HYPER_ONLY.includes(b) && (
                            // With no list yet a press shows a blank line to type into (a second press hides
                            // it); once a line is typed, it only opens and closes the list.
                            <button
                              onClick={() => {
                                if ((it.subs || []).length) {
                                  savePoints(b, { ...boards[b].points, [g]: boards[b].points[g].map((p) => (p.id === it.id ? { ...p, subsClosed: !p.subsClosed } : p)) });
                                } else if (subDraft?.pid === it.id) {
                                  setSubDraft(null);
                                } else {
                                  const id = newId();
                                  setSubDraft({ pid: it.id, id });
                                  setEditing(id);
                                }
                              }}
                              title={(it.subs || []).length ? (it.subsClosed ? "Open the sub list" : "Close the sub list") : "Set up a sub list under this one"}
                              // Green until a list exists, then the same purple as its name on the day line.
                              className={`flex h-[15px] shrink-0 items-center ${(it.subs || []).length ? "text-[#9D00FF] hover:opacity-70" : "text-[#0f766e] hover:text-[#0c5e57]"}`}
                            >
                              <ListPlus size={11} strokeWidth={2.75} />
                            </button>
                          )}
                          <button onClick={() => stepPoint(b, g, it.id, -1)} title="Step out" className="flex h-[15px] shrink-0 items-center text-neutral-400 hover:text-neutral-900">
                            <ChevronsLeft size={11} />
                          </button>
                          <button onClick={() => stepPoint(b, g, it.id, 1)} title="Step in" className="flex h-[15px] shrink-0 items-center text-neutral-400 hover:text-neutral-900">
                            <ChevronsRight size={11} />
                          </button>
                          {/* The box holds a text field, so dragging starts from the handle. */}
                          <span
                            draggable
                            onDragStart={() => setDragP({ board: b, group: g, index: pi })}
                            onDragEnd={endRowDrag}
                            title="Drag to move"
                            className="flex h-[15px] shrink-0 cursor-grab items-center text-neutral-400 active:cursor-grabbing"
                          >
                            <GripVertical size={11} />
                          </span>
                          <button
                            onClick={() => ask(() => removePoint(b, g, it.id))}
                            title="Remove this point"
                            className="flex h-[15px] shrink-0 items-center text-neutral-900 hover:text-[#C1440E]"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                        {/* The sub list: stepped in one further, no tick box, just its plus, grip and bin. */}
                        {(() => {
                        const draft = !(it.subs || []).length && subDraft?.pid === it.id;
                        const subRows = draft ? [{ id: subDraft.id, text: "" }] : it.subs || [];
                        return ((subRows.length > 0 && !it.subsClosed) || draft) && (
                          // The whole list takes the drop, so letting go on the marker or a gap still lands.
                          <div
                            className="mt-1 flex flex-col gap-1"
                            style={{ marginLeft: `${20 * (levelOf(it) + 1)}px` }}
                            onDragOver={(e) => {
                              if (dragS?.id !== it.id) return;
                              e.preventDefault();
                              e.stopPropagation();
                              const rows = [...e.currentTarget.querySelectorAll("[data-sub-row]")];
                              const at = rows.findIndex((r) => { const box = r.getBoundingClientRect(); return e.clientY < box.top + box.height / 2; });
                              setDropS({ id: it.id, index: at < 0 ? rows.length : at });
                            }}
                            onDrop={(e) => {
                              if (dragS?.id !== it.id) return;
                              e.stopPropagation();
                              if (dropS?.id === it.id) {
                                const next = it.subs.slice();
                                const [row] = next.splice(dragS.index, 1);
                                next.splice(dropS.index > dragS.index ? dropS.index - 1 : dropS.index, 0, row);
                                saveSubs(b, g, it.id, next);
                              }
                              setDragS(null);
                              setDropS(null);
                            }}
                            onDragLeave={(e) => { if (dragS?.id === it.id && !e.currentTarget.contains(e.relatedTarget)) setDropS(null); }}
                          >
                            {subRows.map((x, si) => (
                              <div key={x.id}>
                                {dragS?.id === it.id && dropS?.id === it.id && dropS.index === si && <div className="mb-1 h-[2px] w-full bg-[#C1440E]" />}
                                <div
                                  data-sub-row
                                  // A stepped in line sits further right, a step at a time; nothing folds, every level shows.
                                  style={levelOf(x) ? { marginLeft: `${20 * levelOf(x)}px` } : undefined}
                                  // The blank line waiting to be typed into is a plain dashed grey: nothing is saved yet.
                                  className={`flex items-start gap-1 rounded border bg-white py-0.5 pl-1.5 pr-1.5 text-[11px] font-semibold text-[#9D00FF] ${draft ? "border-dashed border-neutral-300" : "border-[#9D00FF]"} ${dragS?.id === it.id && dragS.index === si ? "opacity-40" : ""}`}
                                >
                                  <AutoTextarea
                                    boxRef={(el) => { if (el && editing === x.id && document.activeElement !== el) el.focus(); }}
                                    value={x.text || ""}
                                    onFocus={() => setEditing(x.id)}
                                    onBlur={() => setEditing(null)}
                                    onChange={(e) => {
                                      const text = e.target.value.replace(/\r?\n/g, "");
                                      if (!draft) saveSubs(b, g, it.id, it.subs.map((y) => (y.id === x.id ? { ...y, text } : y)));
                                      // The first letter typed makes the line real, under the same id so the cursor stays.
                                      else if (text) { saveSubs(b, g, it.id, [{ id: x.id, text }]); setSubDraft(null); }
                                    }}
                                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
                                    className="whitespace-pre-wrap break-all bg-transparent leading-[15px] text-[#9D00FF] outline-none"
                                  />
                                  {draft ? (
                                    <button onClick={() => setSubDraft(null)} title="Remove this line" className="flex h-[15px] shrink-0 items-center text-neutral-400 hover:text-neutral-900">
                                      <Trash2 size={11} />
                                    </button>
                                  ) : (<>
                                  <button onClick={() => addSub(b, g, it, x.id)} title="Add a line under this one" className="flex h-[15px] shrink-0 items-center text-[#9D00FF] hover:opacity-70">
                                    <Plus size={11} strokeWidth={3} />
                                  </button>
                                  <button onClick={() => saveSubs(b, g, it.id, it.subs.map((y) => (y.id === x.id ? stepLevel(y, -1) : y)))} title="Step out" className="flex h-[15px] shrink-0 items-center text-[#9D00FF] opacity-60 hover:opacity-100">
                                    <ChevronsLeft size={11} />
                                  </button>
                                  <button onClick={() => saveSubs(b, g, it.id, it.subs.map((y) => (y.id === x.id ? stepLevel(y, 1) : y)))} title="Step in" className="flex h-[15px] shrink-0 items-center text-[#9D00FF] opacity-60 hover:opacity-100">
                                    <ChevronsRight size={11} />
                                  </button>
                                  <span
                                    draggable
                                    onDragStart={(e) => { e.stopPropagation(); setDragS({ id: it.id, index: si }); }}
                                    onDragEnd={() => { setDragS(null); setDropS(null); }}
                                    title="Drag to move"
                                    className="flex h-[15px] shrink-0 cursor-grab items-center text-[#9D00FF] active:cursor-grabbing"
                                  >
                                    <GripVertical size={11} />
                                  </span>
                                  <button onClick={() => ask(() => saveSubs(b, g, it.id, it.subs.filter((y) => y.id !== x.id)))} title="Remove this line" className="flex h-[15px] shrink-0 items-center text-[#9D00FF] hover:opacity-70">
                                    <Trash2 size={11} />
                                  </button>
                                  </>)}
                                </div>
                              </div>
                            ))}
                            {dragS?.id === it.id && dropS?.id === it.id && dropS.index === subRows.length && <div className="h-[2px] w-full bg-[#C1440E]" />}
                          </div>
                        );
                        })()}
                        </div>
                      ))}
                      {pointDragging(b) && dropP?.board === b && dropP.group === g && list.length > 0 && dropP.index === list.length && (
                        <div className="h-[2px] w-full bg-[#C1440E]" />
                      )}
                      </div>
                        );
                      })}

                    </div>
                  </div>
                ); })}
                {/* Master's personal lists sit at the very bottom of the open picker. */}
                {MEETING_BOARDS.includes(b) && renderTwoCols(idx)}
                {/* Only Master has a notes field now; the company boards' notes are kept in the data, hidden. */}
                {false && !MEETING_BOARDS.includes(b) && (
                  <div className={`${isRed(`note-${b}`) ? "ink-red " : ""}order-4 flex min-w-0 flex-col self-stretch border-[3px] border-[#C1440E] p-1.5`}>
                    {/* The tools sit in their own strip across the top of the field. */}
                    <div className="mb-1 flex items-center gap-1">
                      {/* The same ribbon as the table rows, acting on these notes. */}
                      <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(b, "bold")} title="Bold the highlighted words" className="-m-1 flex h-6 w-6 items-center justify-center rounded text-neutral-900 hover:bg-black/5">
                        <span className="flex h-3 w-3 -translate-y-px items-center justify-center text-[17px] font-black leading-none">B</span>
                      </button>
                      <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteRed(b)} title="Turn the highlighted words red" className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5">
                        <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: INK_RED }} />
                      </button>
                      <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteRed(b, INK_BLACK)} title="Turn the highlighted words black" className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5">
                        <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: INK_BLACK }} />
                      </button>
                      <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(b, "insertUnorderedList")} title="Bullet the selected lines" className="flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]"><List size={14} strokeWidth={2.75} /></button>
                      <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(b, "outdent")} title="Decrease indent" className="flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]"><ChevronsLeft size={14} strokeWidth={2.75} /></button>
                      <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(b, "indent")} title="Increase indent" className="flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]"><ChevronsRight size={14} strokeWidth={2.75} /></button>
                      {inkToggle(`note-${b}`, true)}
                    </div>
                    <RichLine
                      key={`notes-${b}`}
                      html={boards[b].notes || ""}
                      innerRef={(el) => { noteRefs.current[b] = el; }}
                      onInput={(html) => saveNotes(b, html)}
                      // Empty, it is one line tall and grows as you type.
                      className="rich-line note-plain block min-h-[15px] w-full whitespace-pre-wrap break-words text-[11px] font-medium leading-[15px] text-neutral-900 outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  // Errands quicks, prios and H+F order: the same three columns as the picker above,
  // sitting at the foot of Master's open day line.
  const renderTwoCols = (lineIdx) => (
    <>
      {/* On trial: the three lists sit in the same row as meetings and the long list, five across. */}
      <div className="contents">
        {/* General list and HF list, each in its own framed column, side by side. */}
        {/* To do (the first) is set aside: its lines moved into Reminders. HF list has its own column, right of Reminders. */}
        {TWOCOLS.filter(([k]) => k !== "errands").map(([k, label]) => { const ki = 1; const hidden = hiddenRows(cols[k]); return (
          <div key={k} className={`order-4 col-start-4 row-span-3 row-start-1 ${isRed(`two-${k}`) ? "ink-red" : ""} self-stretch relative flex min-w-0 flex-col border-[3px] border-[#C1440E] p-1.5`}>
            <p className="mb-1 flex items-center pl-[2px] text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">
              {colTitle(`two-${k}`, label)}
              {inkToggle(`two-${k}`, true)}
              {hasHeads(cols[k]) && foldLink(anyShut(cols[k]), () => foldAllCol(k))}
            </p>
            <div
              className="flex flex-1 flex-col gap-1"
              onDragOver={(e) => {
                e.preventDefault();
                // Empty, or below the last line, a line lands at the foot.
                if (rowDragging && (!cols[k].length || (e.target === e.currentTarget && e.clientY >= e.currentTarget.lastElementChild.getBoundingClientRect().bottom))) {
                  setDropAt({ col: k, index: cols[k].length });
                }
              }}
              onDrop={() => dropColRow(k)}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropAt(null); }}
            >
              {cols[k].map((r, i) => hidden.has(r.id) ? null : (
                <div key={r.id}>
                {/* A red marker shows exactly where the line will land. */}
                {rowDragging && dropAt?.col === k && dropAt.index === i && (
                  <div className="mb-1 h-[2px] w-full bg-[#C1440E]" />
                )}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    const box = e.currentTarget.getBoundingClientRect();
                    const before = e.clientY < box.top + box.height / 2;
                    setDropAt({ col: k, index: before ? i : i + 1 });
                  }}
                  onDrop={(e) => { e.stopPropagation(); dropColRow(k); }}
                  // A sub line is the same row, stepped in from the left, a step at a time.
                  style={levelOf(r) ? { marginLeft: `${20 * levelOf(r)}px` } : undefined}
                  className={`flex items-start gap-1 rounded border border-neutral-300 bg-white py-0.5 pl-1 pr-1.5 text-[11px] font-semibold text-neutral-700 hover:border-neutral-400 hover:text-neutral-900 ${dragC?.col === k && dragC.index === i ? "opacity-40" : ""}`}
                >
                  {/* A group head opens and closes at a click; other lines keep the space. */}
                  <span className="flex h-[15px] w-[11px] shrink-0 items-center">
                    {isHead(cols[k], i) && (
                      <button onClick={() => toggleColClosed(k, r.id)} title={r.closed ? "Open" : "Close"} className="flex items-center text-neutral-900 hover:text-[#C1440E]">
                        {r.closed ? <ChevronRight size={11} strokeWidth={2.75} /> : <ChevronDown size={11} strokeWidth={2.75} />}
                      </button>
                    )}
                  </span>
                  {/* On plate and HF order are plain lists now: no tick boxes. */}
                  {/* On a group head the words stay editable, and the space after them opens
                      and closes the group. */}
                  <WrapLine
                    key={r.id}
                    text={r.text}
                    onChange={(t) => setColRow(k, r.id, t)}
                    className={`min-w-0 ${isHead(cols[k], i) ? "max-w-full" : "flex-1"} whitespace-pre-wrap break-words bg-transparent leading-[15px] outline-none`}
                  />
                  {isHead(cols[k], i) && (
                    <span onClick={() => toggleColClosed(k, r.id)} title={r.closed ? "Open" : "Close"} className="h-[15px] min-w-[8px] flex-1 cursor-pointer" />
                  )}
                  {/* Both ways always there: each press is one step, up to four in. */}
                  <button onClick={() => addColRowAfter(k, r.id)} title="Add a line under this one" className="flex h-[15px] shrink-0 items-center text-[#0f766e] hover:text-[#0c5e57]">
                    <Plus size={11} strokeWidth={3} />
                  </button>
                  <button onClick={() => stepColRow(k, r.id, -1)} title="Step out" className="flex h-[15px] shrink-0 items-center text-neutral-400 hover:text-neutral-900">
                    <ChevronsLeft size={11} />
                  </button>
                  <button onClick={() => stepColRow(k, r.id, 1)} title="Step in" className="flex h-[15px] shrink-0 items-center text-neutral-400 hover:text-neutral-900">
                    <ChevronsRight size={11} />
                  </button>
                  {/* The line is typed in, so dragging starts from the handle only. */}
                  <span
                    draggable
                    onDragStart={() => setDragC({ col: k, index: i })}
                    onDragEnd={endRowDrag}
                    title="Drag to move"
                    className="flex h-[15px] shrink-0 cursor-grab items-center text-neutral-400 active:cursor-grabbing"
                  >
                    <GripVertical size={11} />
                  </span>
                  <button onClick={() => ask(() => removeColRow(k, r.id))} title="Remove this line" className="flex h-[15px] shrink-0 items-center text-neutral-900 hover:text-[#C1440E]">
                    <Trash2 size={11} />
                  </button>
                </div>
                </div>
              ))}
              {rowDragging && dropAt?.col === k && dropAt.index === cols[k].length && (
                <div className="h-[2px] w-full bg-[#C1440E]" />
              )}
              {/* While the list is empty, a click on the empty space starts its first line, as in
                  the point columns; after that, each line's own + adds under it. */}
              {cols[k].length === 0 && (
              <div
                onClick={() => { addColRow(k, false); setFlash(k); setTimeout(() => setFlash((f) => (f === k ? null : f)), 400); }}
                title="Click to add a line"
                className={`h-[19px] w-full cursor-pointer rounded border border-dashed transition-colors ${flash === k ? "border-[#C1440E]" : "border-neutral-300"}`}
              />
              )}
            </div>
          </div>
        ); })}
        {/* Master's notes on the far right: one frame with one editing bar, and five fixed boxes in it. */}
        <div className="order-5 col-start-5 row-span-3 row-start-1 flex min-w-0 flex-col gap-1.5 self-stretch">
          {/* The older notes boxes stay saved, hidden. */}
          {[["scratch", "Notes"]].map(([k, label]) => {
            const ink = `note-${k}`;
            return (
              <div key={k} className={`${isRed(ink) ? "ink-red " : ""}flex min-w-0 flex-1 flex-col border-[3px] border-[#C1440E] p-1.5`}>
                <div className="mb-1 flex items-center gap-1">
                  <span className="mr-1 text-[11px] font-bold uppercase leading-none tracking-[0.06em] text-neutral-900">{label}</span>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(lastBox.current, "bold")} title="Bold the highlighted words" className="-m-1 flex h-6 w-6 items-center justify-center rounded text-neutral-900 hover:bg-black/5">
                    <span className="flex h-3 w-3 -translate-y-px items-center justify-center text-[17px] font-black leading-none">B</span>
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteRed(lastBox.current)} title="Turn the highlighted words red" className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5">
                    <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: INK_RED }} />
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteRed(lastBox.current, INK_BLACK)} title="Turn the highlighted words black" className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5">
                    <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: INK_BLACK }} />
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(lastBox.current, "insertUnorderedList")} title="Bullet the selected lines" className="flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]"><List size={14} strokeWidth={2.75} /></button>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(lastBox.current, "outdent")} title="Decrease indent" className="flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]"><ChevronsLeft size={14} strokeWidth={2.75} /></button>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => noteCmd(lastBox.current, "indent")} title="Increase indent" className="flex h-4 w-4 items-center justify-center text-neutral-900 hover:text-[#9c7c33]"><ChevronsRight size={14} strokeWidth={2.75} /></button>
                  {inkToggle(ink, true)}
                </div>
                <div className="flex flex-col gap-[3px]">
                  {NOTE_BOXES.map(([bk, name]) => (
                    // A click anywhere in the box, its name too, starts typing in it.
                    <div
                      key={bk}
                      onMouseDown={(e) => { if (!e.target.closest("[contenteditable]")) { e.preventDefault(); focusEnd(noteRefs.current[`bx-${bk}`]); } }}
                      className="min-w-0 cursor-text border-[1.5px] border-[#B01E2F] px-1 py-[2px]"
                    >
                      <p className="ink-text text-[11px] font-bold uppercase leading-[15px] text-neutral-900">{name}:</p>
                      <RichLine
                        plainBack
                        html={boxNote(bk)}
                        innerRef={(el) => { noteRefs.current[`bx-${bk}`] = el; }}
                        onFocus={() => { lastBox.current = `bx-${bk}`; }}
                        onInput={(html) => saveBoxNote(bk, html)}
                        className="rich-line note-plain block min-h-[15px] w-full whitespace-pre-wrap break-words text-[11px] font-medium leading-[15px] text-neutral-900 outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );

  const toggleCollapse = (id) => {
    const wasClosed = collapsed.includes(id);
    // Only one section of a kind stays open: opening one folds its peers away.
    const peers = rows.filter((r) => r.id !== id && r.type === (rows.find((x) => x.id === id) || {}).type && collapsible(r)).map((r) => r.id);
    const next = wasClosed
      ? [...collapsed.filter((x) => x !== id && !peers.includes(x)), ...peers]
      : [...collapsed, id];
    setCollapsed(next);
    keepInCloud(snapshot({ collapsed: next }));
  };
  // Every heading folds, except the locked Daily routine one that carries the checklist.
  const collapsible = (r) => r.type !== "text" && !isTodoHeader(r);
  // A folded heading hides only its own rows, up to the very next heading of any kind.
  const rank = (r) => (r.type === "header" ? 1 : r.type === "subheader" ? 2 : 3);
  const hidden = (() => {
    const out = []; let until = null;
    rows.forEach((r, i) => {
      if (until !== null && r.type !== "text") until = null;
      out[i] = until !== null;
      if (until === null && collapsed.includes(r.id) && collapsible(r)) until = rank(r);
    });
    return out;
  })();

  // The ribbon works on the row that has the caret, as long as it sits in this section.
  const renderRibbon = (headerIdx) => {
    let end = headerIdx + 1;
    while (end < rows.length && rows[end].type === "text") end++;
    const target = rows.findIndex((r, k) => r.id === activeRow && k > headerIdx && k < end);
    const r = target >= 0 ? rows[target] : null;
    // Always the same black as the text, whether a row is selected or not.
    const off = "text-neutral-900";
    const on = "text-neutral-900 hover:text-[#9c7c33]";
    return (
      <div className="flex h-[21px] items-center gap-3 border-t border-black bg-neutral-50 px-2">
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyCmd(target, "bold")}
          title="Bold the highlighted words"
          className="-m-1 flex h-6 w-6 items-center justify-center rounded text-neutral-900 hover:bg-black/5"
        >
          <span className="flex h-3 w-3 -translate-y-px items-center justify-center text-[17px] font-black leading-none">B</span>
        </button>
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyRed(target)}
          title="Turn the highlighted words red"
          className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5"
        >
          <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: INK_RED }} />
        </button>
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyRed(target, INK_BLACK)}
          title="Turn the highlighted words black"
          className="-m-1 flex h-6 w-6 items-center justify-center rounded hover:bg-black/5"
        >
          <span className="block h-3 w-3 rounded-[2px]" style={{ backgroundColor: INK_BLACK }} />
        </button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => applyCmd(target, "insertUnorderedList")} title="Bullet the selected lines" className={`flex h-4 w-4 items-center justify-center ${!r ? off : on}`}><List size={15} strokeWidth={2.75} /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => applyCmd(target, "outdent")} title="Decrease indent" className={`flex h-4 w-4 items-center justify-center ${!r ? off : on}`}><ChevronsLeft size={15} strokeWidth={2.75} /></button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => applyCmd(target, "indent")} title="Increase indent" className={`flex h-4 w-4 items-center justify-center ${!r ? off : on}`}><ChevronsRight size={15} strokeWidth={2.75} /></button>
      </div>
    );
  };

  const TypeMenu = ({ at, opts = ALL_TYPES }) => (
    // Plain words in the same style as the Add bar, no boxes.
    <div className="flex h-[21px] items-center gap-4 border-t border-black bg-neutral-50 px-2 text-[11px] font-bold uppercase leading-none tracking-wide">
      {opts.map(([lbl, type]) => (
        <button key={type} onClick={() => insertAt(at, type)} className="transition-opacity hover:opacity-70" style={{ color: "#C1440E" }}>{lbl}</button>
      ))}
      <button onClick={() => setAddMenu(null)} className="transition-opacity hover:opacity-70" style={{ color: "#C1440E" }}>Cancel</button>
    </div>
  );

  // Nothing is drawn until the account copy is in, so nothing can be typed over it.
  const planNote = planErr && <p className="pb-2 text-[11px] font-semibold text-[#C1440E]">{planErr}</p>;
  if (!planReady) return <div className="w-full">{planNote || <p className="text-[11px] text-neutral-400">Loading…</p>}</div>;

  return (
    <div className="w-full">
      {planNote}
      <div spellCheck={false} className="w-full border border-black shadow-sm overflow-hidden bg-white">
        {/* With no Daily bar to hang under, the master checklist sits up here. */}
        {anchorIdx < 0 && renderTodoLines("master")}

        <div>
          {rows.map((r, i) => {
            if (hidden[i]) return null;
            // Board headings sit one shade below the Daily bar; any other heading is
            // a plain white row of notes, like Personal order.
            const board = boardOf(r);
            const dailyHead = isTodoHeader(r);
            const plainHead = r.type !== "text" && !dailyHead;
            // Prep, the master board, takes the top orange like Today; other boards one shade down.
            const bg = r.type === "text" || plainHead ? "#fff" : board && board !== "master" ? HEADER_BG : BAR_BG;
            // The heading the checklist hangs under is locked: no typing, no bin, no dragging.
            const locked = isTodoHeader(r);
            const field = locked ? (
              <span className="flex-1 text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">{r.text}</span>
            ) : r.type === "text" ? (
              // One block, formatted line by line exactly as a Word document would be.
              // min-w-0 lets the words wrap instead of the row pushing past the table.
              <div className="flex min-w-0 flex-1 items-start gap-1">
                <RichLine
                  html={r.html ?? escapeHtml(r.text)}
                  innerRef={(el) => { lineRefs.current[r.id] = el; }}
                  onFocus={() => setActiveRow(r.id)}
                  onInput={(html) => updateHtml(i, html)}
                  className="rich-line min-h-[15px] min-w-0 flex-1 whitespace-pre-wrap break-words bg-transparent py-0 text-[11px] leading-[15px] text-neutral-900 outline-none"
                />
              </div>
            ) : collapsible(r) && /^department ?notes$/i.test(nameOf(r)) ? (
              // Department notes is a fixed heading: click to fold, but never retyped.
              <span className="flex flex-1 items-center gap-1 text-[11px] font-semibold leading-[15px] text-neutral-900">
                {r.text}
              </span>
            ) : collapsible(r) ? (
              // Headings fold away on a click of the words themselves, no chevron.
              <span className="flex flex-1 items-center gap-1">
                <input
                  value={r.text}
                  onChange={(e) => update(i, e.target.value)}
                  onClick={() => plainHead && toggleCollapse(r.id)}
                  title={collapsed.includes(r.id) ? "Open" : "Close"}
                  style={{ width: `${(r.text || "").length * 1.15 + 1}ch` }}
                  className={`cursor-pointer bg-transparent py-0 text-[11px] leading-[15px] text-neutral-900 outline-none ${plainHead ? "font-semibold" : "font-bold uppercase tracking-[0.06em]"}`}
                />
                {!plainHead && (
                  <button onClick={() => toggleCollapse(r.id)} title={collapsed.includes(r.id) ? "Open" : "Close"} className="flex h-[15px] items-center text-neutral-900 hover:text-[#9c7c33]">
                    <ChevronDown size={12} className={`block transition-transform ${collapsed.includes(r.id) ? "-rotate-90" : ""}`} />
                  </button>
                )}
              </span>
            ) : (
              <input value={r.text} onChange={(e) => update(i, e.target.value)} className="flex-1 bg-transparent py-0 text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900 outline-none" />
            );
            // Hairline separators either side of a header – enough to group a section
            // without the bar turning into a thick band.
            const isHead = r.type !== "text";
            const prevHeader = i > 0 && rows[i - 1].type !== "text";
            // Exactly one line between any two bands: each band draws its own top rule
            // only. The daily block is framed in red, the rest of the table in black.
            const topBorder = i === 0 ? "" : "border-t border-black";
            const botBorder = "";
            // A section ends where the next header starts, or at the foot of the table.
            const sectionEnd =
              (i === rows.length - 1 || rows[i + 1].type !== "text") && !isTodoHeader(headingFor(i) || {});
            // The Daily bar itself is not shown; Today, which hangs under it, opens the table.
            if (isDailyGroup(r)) return <div key={r.id}>{renderToday(i === 0)}</div>;
            return (
              <div key={r.id}>
                <div
                  onClick={plainHead ? () => toggleCollapse(r.id) : undefined}
                  title={plainHead ? (collapsed.includes(r.id) ? "Open" : "Close") : undefined}
                  className={`group relative flex gap-2 ${topBorder} ${botBorder} px-2 ${plainHead ? "cursor-pointer" : ""} ${isHead ? `h-[21px] items-center py-0` : "min-h-[21px] items-start py-[3px]"}`}
                  style={{ backgroundColor: bg }}
                >
                  {field}
                  {/* A plain heading like Sortingnotes stays put: no move, no bin. */}
                  {!locked && !plainHead && (
                    <div className="flex shrink-0 items-center gap-1 leading-none">
                      <button onClick={() => moveRow(i, -1)} disabled={i === 0} title="Move up" className="text-neutral-900 hover:text-[#9c7c33] disabled:opacity-25"><ChevronUp size={12} /></button>
                      <button onClick={() => moveRow(i, 1)} disabled={i === rows.length - 1} title="Move down" className="text-neutral-900 hover:text-[#9c7c33] disabled:opacity-25"><ChevronDown size={12} /></button>
                      <button onClick={() => ask(() => remove(i))} title="Delete" className="text-neutral-900 hover:text-[#C1440E]"><Trash2 size={12} /></button>
                    </div>
                  )}
                </div>
                {/* Notes areas are plain black text, so they carry no ribbon. */}
                {isHead && !locked && !plainHead && !collapsed.includes(r.id) && renderRibbon(i)}
                {/* Straight under the Daily bar: today's line from every board. */}
                {isDailyGroup(r) && renderToday()}
                {/* A board section then carries the day being planned. */}
                {board === "master" && BOARDS.map(([b]) => <div key={b}>{renderTodoLines(b, 1)}</div>)}
                {addMenu === i && <TypeMenu at={i + 1} opts={SECTION_TYPES} />}
              </div>
            );
          })}
          {rows.length === 0 && <p className="px-2 py-2 text-[11px] italic text-neutral-400">Empty. Use Add below to start.</p>}
        </div>

        {/* The table's shape is fixed now, so there is no Add at the foot. */}

      </div>

      {/* Every bin on this page asks first. */}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setConfirm(null)}>
          <div className="w-full max-w-sm border-[5px] bg-white p-6 text-center shadow-2xl" style={{ borderColor: "#C1440E" }} onClick={(e) => e.stopPropagation()}>
            <p className="text-[14px] font-bold uppercase tracking-[0.06em] text-neutral-900 [overflow-wrap:anywhere]">{confirm.question || "Delete this?"}</p>
            <div className="mt-5 flex justify-center gap-3 text-[12px] font-bold uppercase tracking-wide">
              <button
                onClick={() => { confirm.run(); setConfirm(null); }}
                className="border-2 px-5 py-1.5 text-white transition-opacity hover:opacity-80"
                style={{ backgroundColor: "#C1440E", borderColor: "#C1440E" }}
              >
                Delete
              </button>
              <button
                onClick={() => setConfirm(null)}
                className="border-2 px-5 py-1.5 transition-opacity hover:opacity-70"
                style={{ borderColor: "#C1440E", color: "#C1440E" }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
