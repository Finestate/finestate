import { useEffect, useRef, useState } from "react";
import { Bookmark, Download, GripVertical, Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "./lib/supabaseClient.js";
import { backupStamp, downloadText } from "./backup.js";

// The bookmarks that used to live in Chrome. They hold private links (sheets, drives,
// logins), so they live in Supabase, never in this public repo. Each opens in a new tab.
const DOC_ID = "bookmarks";
const BAR_BG = "#F2C46D";
const head = "text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900";

// Reads a Chrome bookmarks export: every folder that holds links becomes a section, and
// Chrome's "____" divider lines split a section into groups. Script links are left out.
function parseChrome(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const sections = [];
  const walk = (dl, name) => {
    const groups = [[]];
    // Placed before its subfolders, so the sections keep Chrome's order.
    const section = { name, groups };
    sections.push(section);
    for (const dt of dl.querySelectorAll(":scope > dt")) {
      const h3 = dt.querySelector(":scope > h3");
      const a = dt.querySelector(":scope > a");
      if (h3) {
        const sub = dt.querySelector(":scope > dl");
        if (sub) walk(sub, h3.textContent.trim());
      } else if (a) {
        const href = a.getAttribute("href") || "";
        const title = a.textContent.trim();
        if (href === "about:blank" || /^_+$/.test(title)) {
          if (groups[groups.length - 1].length) groups.push([]);
        } else if (/^https?:/i.test(href)) {
          groups[groups.length - 1].push({ title: title || href, href });
        }
      }
    }
    section.groups = groups.filter((g) => g.length);
  };
  const top = doc.querySelector("dl");
  if (top) walk(top, "Bookmarks");
  return sections.filter((s) => s.groups.length);
}

// One column for the whole list: every later column's boxes follow on under the first's last box,
// in order. Nothing is dropped.
const oneCol = (d) => {
  const secs = (d && d.sections) || [];
  if (secs.length <= 1) return d || { sections: [] };
  return { ...d, sections: [{ ...secs[0], groups: secs.flatMap((x) => x.groups || []) }] };
};

const hostOf = (href) => {
  try { return new URL(href).hostname; } catch { return ""; }
};

export default function Bookmarks({ backupRun } = {}) {
  const [data, setData] = useState(null); // { sections: [...] }
  const [err, setErr] = useState("");
  const fileRef = useRef(null);
  const [adding, setAdding] = useState(null); // the add popup: { title, href, col }
  const [confirm, setConfirm] = useState(null);

  const save = (next) => {
    setData(next);
    supabase.from("admin_docs").upsert({ id: DOC_ID, data: next, updated_at: new Date().toISOString() })
      .then(({ error }) => { if (error) setErr(error.message); });
  };
  // A new link goes to the foot of the chosen column. A link typed without http gets https.
  const addLink = () => {
    const d = adding || {};
    const si = d.col ?? 0;
    const title = (d.title || "").trim();
    let href = (d.href || "").trim();
    if (!href) return;
    if (!/^https?:\/\//i.test(href)) href = "https://" + href;
    const sections = data.sections.map((s, i) => {
      if (i !== si) return s;
      const groups = s.groups.length ? s.groups.map((g) => g.slice()) : [[]];
      groups[groups.length - 1].push({ title: title || href, href });
      return { ...s, groups };
    });
    save({ ...data, sections });
    setAdding(null);
  };
  // Editing one link in place: its name and its address.
  const [editing, setEditing] = useState(null); // { si, gi, bi, title, href }
  // The green plus on a row opens a blank link right under it, ready to type into.
  // Left without an address, the blank goes away again; nothing is saved till then.
  const dropBlank = (e) => setData((d) => ({ ...d, sections: d.sections.map((sec, i) => (i !== e.si ? sec : { ...sec, groups: sec.groups.map((g, j) => (j !== e.gi ? g : g.filter((_, k) => k !== e.bi))) })) }));
  const addBelow = (si, gi, bi) => {
    if (editing?.fresh) dropBlank(editing);
    setData((d) => ({ ...d, sections: d.sections.map((sec, i) => (i !== si ? sec : { ...sec, groups: sec.groups.map((g, j) => (j !== gi ? g : [...g.slice(0, bi + 1), { title: "", href: "" }, ...g.slice(bi + 1)])) })) }));
    setEditing({ si, gi, bi: bi + 1, title: "", href: "", fresh: true });
  };
  const cancelEdit = () => { if (editing?.fresh) dropBlank(editing); setEditing(null); };
  const saveEdit = () => {
    const e = editing;
    setEditing(null);
    if (!e) return;
    let href = e.href.trim();
    if (!href) { if (e.fresh) dropBlank(e); return; }
    if (!/^https?:\/\//i.test(href)) href = "https://" + href;
    const title = e.title.trim() || href;
    const sections = data.sections.map((sec, i) =>
      i !== e.si ? sec : { ...sec, groups: sec.groups.map((g, j) => (j !== e.gi ? g : g.map((b, k) => (k === e.bi ? { ...b, title, href } : b)))) }
    );
    save({ ...data, sections });
  };
  // Moving a link by its grip: to any place in any column, a red line shows where.
  const [drag, setDrag] = useState(null); // { si, gi, bi }
  const [dropAt, setDropAt] = useState(null); // { si, gi, bi } – lands before that spot
  // Moving a whole box by the grip on its frame: to any place in either column.
  const [dragBox, setDragBox] = useState(null); // { si, gi }
  const [dropBox, setDropBox] = useState(null); // { si, gi } – lands before that box
  const moveBox = () => {
    const from = dragBox;
    const to = dropBox;
    setDragBox(null);
    setDropBox(null);
    if (!from || !to) return;
    const sections = data.sections.map((sec) => ({ ...sec, groups: sec.groups.slice() }));
    const [box] = sections[from.si].groups.splice(from.gi, 1);
    let at = to.gi;
    if (from.si === to.si && from.gi < to.gi) at -= 1;
    sections[to.si].groups.splice(at, 0, box);
    save({ ...data, sections });
  };
  const moveLink = () => {
    const from = drag;
    const to = dropAt;
    setDrag(null);
    setDropAt(null);
    if (!from || !to) return;
    const sections = data.sections.map((sec) => ({ ...sec, groups: sec.groups.map((g) => g.slice()) }));
    const [link] = sections[from.si].groups[from.gi].splice(from.bi, 1);
    let at = to.bi;
    if (from.si === to.si && from.gi === to.gi && from.bi < to.bi) at -= 1;
    sections[to.si].groups[to.gi].splice(at, 0, link);
    // A box emptied by the move stays, ready for other links; its X removes it.
    save({ ...data, sections });
  };
  // A new, empty red box at the foot of a column, to drag links into.
  const addBox = (si) => save({ ...data, sections: data.sections.map((s, i) => (i === si ? { ...s, groups: [...s.groups, []] } : s)) });
  const removeBox = (si, gi) => save({ ...data, sections: data.sections.map((s, i) => (i === si ? { ...s, groups: s.groups.filter((_, j) => j !== gi) } : s)) });
  const removeLink = (si, gi, bi) => {
    const sections = data.sections.map((s, i) =>
      i !== si ? s : { ...s, groups: s.groups.map((g, j) => (j !== gi ? g : g.filter((_, k) => k !== bi))) }
    );
    save({ ...data, sections });
  };

  useEffect(() => {
    supabase
      .from("admin_docs")
      .select("data")
      .eq("id", DOC_ID)
      .maybeSingle()
      .then(({ data: row, error }) => {
        if (error) setErr(error.message);
        const d = row?.data || { sections: [] };
        const one = oneCol(d);
        setData(one);
        // Saved once in its one-column form, so the merge sticks.
        if (one !== d) supabase.from("admin_docs").upsert({ id: DOC_ID, data: one, updated_at: new Date().toISOString() }).then(({ error: e2 }) => { if (e2) setErr(e2.message); });
      });
  }, []);

  const importFile = async (file) => {
    if (!file) return;
    try {
      const sections = parseChrome(await file.text());
      if (!sections.length) throw new Error("No links were found in that file.");
      const next = oneCol({ sections });
      const { error } = await supabase.from("admin_docs").upsert({ id: DOC_ID, data: next, updated_at: new Date().toISOString() });
      if (error) throw error;
      setData(next);
      setErr("");
    } catch (e) {
      setErr(e.message || "Could not read that file.");
    }
  };

  // A plain text copy of every bookmark: column by column, a blank line between groups.
  const downloadBackup = () => {
    const out = [`FINESTATE – BOOKMARKS – ${backupStamp()}`];
    data.sections.forEach((s, si) => {
      out.push("", "=".repeat(40), `COLUMN ${si + 1}`, "=".repeat(40));
      s.groups.forEach((g, gi) => {
        if (gi) out.push("");
        g.forEach((b) => out.push(`${b.title} – ${b.href}`));
      });
    });
    downloadText("Bookmarks", out);
  };

  // Backup all (the download icon at the top): once this page's data is in, save its backup.
  useEffect(() => {
    if (!backupRun || !(!!data)) return;
    const t = setTimeout(() => { if (backupRun.fired) return; backupRun.fired = true; try { downloadBackup(); } finally { backupRun(); } }, 800);
    return () => clearTimeout(t);
  }, [backupRun, !!data]);

  if (!data) return null;
  const empty = !data.sections.length;

  return (
    <div className="w-full">
      <div className="w-full border border-black bg-white shadow-sm">
        {/* Title: the page's own mark and its name. */}
        <div className="flex h-[21px] items-center gap-1.5 border-b border-black px-2" style={{ backgroundColor: BAR_BG }}>
          <span className="text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900">Bookmarks</span>
          <span className="flex-1" />
          {!empty && (
            <button onClick={downloadBackup} title="Download a backup of all bookmarks" className="text-neutral-900 hover:text-[#9c7c33]">
              <Download size={12} strokeWidth={2.5} />
            </button>
          )}
          {/* Only while the page is empty: importing again would replace everything. */}
          {empty && (
            <button
              onClick={() => fileRef.current?.click()}
              className="text-[11px] font-semibold text-[#0f766e] underline underline-offset-2 hover:text-[#0c5e57]"
            >
              Import from Chrome
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".html,text/html"
            className="hidden"
            onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ""; }}
          />
        </div>

        {empty && (
          <p className="px-2 py-1 text-[11px] italic text-neutral-500">
            No bookmarks yet. Click Import from Chrome and pick the bookmarks file you exported.
          </p>
        )}

        {/* One column per Chrome folder, side by side, links listed down in Chrome's order. */}
        {!empty && (
        <div className="grid items-stretch" style={{ gridTemplateColumns: `repeat(${data.sections.length}, minmax(0, 1fr))` }}>
        {data.sections.map((s, si) => (
          <div key={si} className={`flex flex-col ${si > 0 ? "border-l border-black" : ""}`}>
            {s.groups.map((g, gi) => (
              <div key={gi}>
              {dragBox && dropBox && dropBox.si === si && dropBox.gi === gi && <div className="mx-2 mt-2 h-[2px] bg-[#C1440E]" />}
              <div
                // Each group of links sits in its own thin red frame, with a little space around it.
                className={`relative m-2 flex flex-col gap-1 border border-[#C1440E] p-1.5 ${dragBox && dragBox.si === si && dragBox.gi === gi ? "opacity-40" : ""}`}
                onDragOver={(e) => {
                  if (dragBox) {
                    e.preventDefault();
                    const box = e.currentTarget.getBoundingClientRect();
                    setDropBox({ si, gi: e.clientY < box.top + box.height / 2 ? gi : gi + 1 });
                    return;
                  }
                  if (drag) { e.preventDefault(); if (e.target === e.currentTarget) setDropAt({ si, gi, bi: g.length }); }
                }}
                onDrop={(e) => { e.preventDefault(); if (dragBox) moveBox(); else moveLink(); }}
              >
                {/* The box's own grip sits on its top frame, at the right. */}
                <span
                  draggable
                  onDragStart={(e) => { e.stopPropagation(); setDragBox({ si, gi }); }}
                  onDragEnd={() => { setDragBox(null); setDropBox(null); }}
                  title="Drag to move this box"
                  className="absolute -top-[7px] right-2 flex cursor-grab items-center bg-white px-0.5 text-[#C1440E] active:cursor-grabbing"
                >
                  <GripVertical size={12} />
                </span>
                {g.map((b, bi) => {
                  const isEdit = editing && editing.si === si && editing.gi === gi && editing.bi === bi;
                  const marked = drag && dropAt && dropAt.si === si && dropAt.gi === gi;
                  return (
                  <div key={bi}>
                  {marked && dropAt.bi === bi && <div className="h-[2px] w-full bg-[#C1440E]" />}
                  <div
                    className={`flex items-center gap-1.5 border px-1.5 ${isEdit ? "border-[#E3C98F] bg-[#FFF8E6]" : "border-neutral-300 bg-white"} ${drag && drag.si === si && drag.gi === gi && drag.bi === bi ? "opacity-40" : ""}`}
                    onDragOver={(e) => {
                      if (!drag) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const box = e.currentTarget.getBoundingClientRect();
                      setDropAt({ si, gi, bi: e.clientY < box.top + box.height / 2 ? bi : bi + 1 });
                    }}
                  >
                    {isEdit ? (
                      <>
                        {[["title", "flex-1 basis-0"], ["href", "flex-1 basis-0"]].map(([f, w]) => (
                          <input
                            key={f}
                            autoFocus={f === "title"}
                            value={editing[f]}
                            onChange={(e) => setEditing({ ...editing, [f]: e.target.value })}
                            onKeyDown={(e) => { if (e.key === "Enter") saveEdit(); if (e.key === "Escape") cancelEdit(); }}
                            placeholder={f === "title" ? "Name" : "Link"}
                            className={`${w} my-[2px] h-[15px] min-w-0 rounded-sm bg-white px-1 text-[11px] leading-[15px] text-neutral-900 outline-none ring-1 ring-[#E3C98F] placeholder:text-neutral-400 focus:ring-[#9c7c33]`}
                          />
                        ))}
                        <button onClick={saveEdit} className="h-[15px] shrink-0 rounded-sm bg-[#0f766e] px-1.5 text-[10px] font-bold uppercase leading-[15px] text-white hover:bg-[#0c5e57]">Save</button>
                        <button onClick={cancelEdit} title="Cancel" className="shrink-0 text-neutral-400 hover:text-neutral-900"><X size={11} /></button>
                      </>
                    ) : (
                    <a
                      href={b.href}
                      target="_blank"
                      rel="noreferrer"
                      title={b.href}
                      className="group/link flex min-w-0 flex-1 items-center gap-1.5 text-[11px] font-medium leading-[19px] text-neutral-900"
                    >
                      {/* The site's own little logo, so each link is known at a glance. */}
                      <img
                        src={`https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(hostOf(b.href))}`}
                        alt=""
                        loading="lazy"
                        className="h-3 w-3 shrink-0"
                        onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
                      />
                      <span className="truncate underline decoration-neutral-300 underline-offset-[3px] group-hover/link:text-[#A33A52] group-hover/link:decoration-[#C8506A]">
                        {b.title}
                      </span>
                    </a>
                    )}
                    {!isEdit && (
                    <button onClick={() => addBelow(si, gi, bi)} title="Add a link below this one" className="shrink-0 text-[#0f766e] hover:text-[#0c5e57]">
                      <Plus size={11} strokeWidth={3} />
                    </button>
                    )}
                    {!isEdit && (
                    <button
                      onClick={() => setEditing({ si, gi, bi, title: b.title, href: b.href })}
                      title="Edit this link"
                      className="shrink-0 text-[#9c7c33] hover:text-[#6f5620]"
                    >
                      <Pencil size={11} />
                    </button>
                    )}
                    <span
                      draggable
                      onDragStart={() => setDrag({ si, gi, bi })}
                      onDragEnd={() => { setDrag(null); setDropAt(null); }}
                      title="Drag to move"
                      className="shrink-0 cursor-grab text-[#9c7c33] active:cursor-grabbing"
                    >
                      <GripVertical size={11} />
                    </span>
                    <button
                      onClick={() => setConfirm({ run: () => removeLink(si, gi, bi), question: `Delete ${b.title}?` })}
                      title="Delete this link"
                      className="shrink-0 text-[#9c7c33] hover:text-[#6f5620]"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                  </div>
                  );
                })}
                {drag && dropAt && dropAt.si === si && dropAt.gi === gi && dropAt.bi === g.length && <div className="h-[2px] w-full bg-[#C1440E]" />}
                {/* An empty box says what it is for, and can be taken away. */}
                {g.length === 0 && (
                  <div
                    onDragOver={(e) => { if (drag) { e.preventDefault(); setDropAt({ si, gi, bi: 0 }); } }}
                    className="flex h-[19px] items-center justify-between text-[11px] text-neutral-400"
                  >
                    <button onClick={() => addBelow(si, gi, -1)} title="Add a link" className="flex items-center gap-1 text-[#0f766e] hover:text-[#0c5e57]">
                      <Plus size={11} strokeWidth={3} />Add a link
                    </button>
                    <button onClick={() => removeBox(si, gi)} title="Remove this empty box" className="text-neutral-400 hover:text-[#C1440E]">
                      <X size={11} />
                    </button>
                  </div>
                )}
              </div>
              </div>
            ))}
            {dragBox && dropBox && dropBox.si === si && dropBox.gi === s.groups.length && <div className="mx-2 h-[2px] bg-[#C1440E]" />}
            <button
              onDragOver={(e) => { if (dragBox) { e.preventDefault(); setDropBox({ si, gi: s.groups.length }); } }}
              onDrop={(e) => { e.preventDefault(); if (dragBox) moveBox(); }}
              onClick={() => addBox(si)}
              className="mx-2 mb-2 mt-auto flex items-center gap-[2px] text-[11px] font-bold text-[#0f766e] hover:text-[#0c5e57]"
            >
              <Plus size={11} strokeWidth={3} />New box
            </button>
          </div>
        ))}
        </div>
        )}
      </div>
      {err && <p className="pt-2 text-[11px] font-semibold text-[#C1440E]">{err}</p>}

      {/* Adding a bookmark: its name, its link, and which column it goes in. */}
      {adding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setAdding(null)}>
          <div className="flex w-full max-w-sm flex-col gap-2 border border-black bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <p className="flex items-center justify-center gap-1.5 pb-1 text-[12px] font-bold uppercase tracking-[0.06em] text-neutral-900">
              New bookmark <Bookmark size={12} strokeWidth={2.5} className="fill-current" />
            </p>
            {[["title", "Name"], ["href", "Link"]].map(([f, ph]) => (
              <input
                key={f}
                autoFocus={f === "title"}
                value={adding[f]}
                placeholder={ph}
                onChange={(e) => setAdding({ ...adding, [f]: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter") addLink(); if (e.key === "Escape") setAdding(null); }}
                className="h-[24px] w-full border border-neutral-400 bg-white px-2 text-[11px] text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-[#0f766e]"
              />
            ))}
            {/* One bar per column; the chosen one is filled. */}
            <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${data.sections.length}, minmax(0, 1fr))` }}>
              {data.sections.map((sec, i) => (
                <button
                  key={i}
                  onClick={() => setAdding({ ...adding, col: i })}
                  className={`h-[24px] border text-[11px] font-bold uppercase tracking-wide ${
                    adding.col === i ? "border-[#9c7c33] bg-[#F2C46D] text-neutral-900" : "border-neutral-400 bg-white text-neutral-500 hover:border-neutral-600"
                  }`}
                >
                  Column {i + 1}
                </button>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-2 gap-1.5 text-[11px] font-bold uppercase tracking-wide">
              <button onClick={addLink} disabled={!adding.href.trim()} className="h-[24px] border border-[#0f766e] bg-[#0f766e] text-white hover:bg-[#0c5e57] disabled:opacity-40">
                Add
              </button>
              <button onClick={() => setAdding(null)} className="h-[24px] border border-neutral-500 bg-white text-neutral-700 hover:border-neutral-900">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* The warning: a heavy red frame, the question in bold, a solid button to go ahead. */}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={() => setConfirm(null)}>
          <div className="w-full max-w-sm border-[5px] bg-white p-6 text-center shadow-2xl" style={{ borderColor: "#C1440E" }} onClick={(e) => e.stopPropagation()}>
            <p className="text-[14px] font-bold uppercase tracking-[0.06em] text-neutral-900 [overflow-wrap:anywhere]">{confirm.question}</p>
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
