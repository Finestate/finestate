import { Fragment, useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import { ask } from "./funnel/api.js";
import { GROUPS as BUILT_IN } from "../api/_ai-updates.js";

// AI guides > AI updates: what Claude can do, in three groups, alphabetical inside each.
// A click on a row marks the whole row. Lifted from the old Silx page and corrected.
const SECTION = "#FFE4B3"; // the group bands
const COLUMNS = "#FBF3E4"; // the column-header rows
const PINK = "#F9DCD0"; // the chosen row
const RED = "#C1440E";
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const dayOf = (t) => { const d = new Date(t); return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };

const cols = "207px minmax(0,1fr) minmax(0,1fr)";
const cell = "border-r border-black px-1.5 py-[1px] text-[11px] leading-[15px]";
const head = "border-b border-r border-black px-1.5 py-[1px] text-[11px] font-bold uppercase leading-[15px] text-neutral-900";

let held = null;
export default function AiUpdates({ barBg }) {
  const [pick, setPick] = useState(null);
  const [d, setD] = useState(held || { at: null, groups: BUILT_IN });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (!held) ask("aiupd").then((x) => { held = x; setD(x); }).catch(() => {}); }, []);
  // The refresh icon: Claude checks the latest Claude releases and updates, adds or removes rows.
  const refresh = () => {
    setBusy(true); setErr("");
    ask("aiupd", {}).then((x) => { held = x; setD(x); }).catch((e) => setErr(e.message)).finally(() => setBusy(false));
  };
  return (
    <div className="w-full">
      <div className="flex items-center gap-1.5 border-b border-black px-1.5 py-[1px]" style={{ backgroundColor: barBg }}>
        {/* Title, then the date (or UPDATING PLEASE WAIT while it runs), then the refresh icon. */}
        <span className="text-[11px] font-bold uppercase leading-[15px] text-neutral-900">AI updates{busy ? " (updating please wait)" : d.at ? ` (${dayOf(d.at)})` : ""}</span>
        <button onClick={refresh} disabled={busy} title="Check the latest Claude releases and update the table" className="text-[#C1440E] hover:opacity-70">
          <RotateCw size={11} strokeWidth={2.5} className={busy ? "animate-spin" : ""} />
        </button>
      </div>
      {err && <div className="border-b border-black px-1.5 py-[1px] text-[11px] leading-[15px] text-[#C1440E]">{err}</div>}
      {d.groups.map((g, gi) => (
        <Fragment key={g.name}>
          <div className="border-b border-black px-1.5 py-[1px] text-[11px] font-bold uppercase leading-[15px] text-neutral-900" style={{ backgroundColor: SECTION }}>{g.name}</div>
          <div className="grid" style={{ gridTemplateColumns: cols, backgroundColor: COLUMNS }}>
            <span className={head}>Feature</span>
            <span className={head}>Details</span>
            <span className={head + " border-r-0"}>Videos</span>
          </div>
          {[...g.items].sort((a, b) => a.head.localeCompare(b.head)).map((x, xi) => {
            const on = pick === x.id;
            return (
              <div
                key={x.id}
                onClick={() => setPick(on ? null : x.id)}
                className={`grid cursor-pointer ${gi === d.groups.length - 1 && xi === g.items.length - 1 ? "" : "border-b border-black"}`}
                style={{ gridTemplateColumns: cols, backgroundColor: on ? PINK : "#fff", color: on ? RED : "#171717" }}
              >
                <span className={cell + " font-semibold"}>{x.head}</span>
                <span className={cell}>{x.text}</span>
                {/* Anthropic's own clips on it, one per line. */}
                <span className={cell + " border-r-0"}>
                  {(x.vids || []).map(([t, v]) => (
                    <a key={v} href={"https://www.youtube.com/watch?v=" + v} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="block truncate underline hover:opacity-70">{t}</a>
                  ))}
                </span>
              </div>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}
