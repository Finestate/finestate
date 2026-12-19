import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { ask } from "./api.js";
import { FRAME, INK, LINE, ORANGE } from "./theme.js";

// The ETFs you track. Picking one is a way of naming a basket of companies
// without typing the companies. For now the picks are only saved: turning them
// into companies to watch for in the headlines is still to come.
//
// Grouped by industry, because that is how the news arrives, with the broad
// and the growth and income ones at the end.
export default function Stocks({ picked = [], onPick, onClose }) {
  const [groups, setGroups] = useState(null);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    ask("etfs")
      .then((data) => setGroups(data.groups || []))
      .catch(() => setGroups([]));
  }, []);

  const on = new Set(picked);

  function toggle(ticker) {
    onPick(on.has(ticker) ? picked.filter((t) => t !== ticker) : [...picked, ticker]);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6"
      style={{ backgroundColor: "rgba(43,43,43,0.25)" }}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md h-[85vh] sm:h-auto sm:max-h-[70vh] flex flex-col bg-white overflow-hidden"
        style={{ border: `1px solid ${FRAME}` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="shrink-0 flex items-center px-3 h-10 sm:h-7 text-[12px] sm:text-[11.5px] font-bold tracking-[0.07em]"
          style={{ borderBottom: `1px solid ${LINE}`, color: ORANGE }}
        >
          <span className="flex-1">STOCKS {picked.length ? `· ${picked.length}` : ""}</span>
          <button
            onClick={onClose}
            className="opacity-50 hover:opacity-100"
            style={{ color: INK }}
            aria-label="Close"
          >
            <X size={16} className="sm:hidden" />
            <X size={11} className="hidden sm:block" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2">
          {groups === null ? (
            <p className="text-[12px] opacity-40" style={{ color: INK }}>
              Loading…
            </p>
          ) : (
            groups.map((g, i) => (
              <div key={g.group} className={i ? "mt-2.5" : ""}>
                <p
                  className="text-[9.5px] font-bold uppercase tracking-[0.09em] opacity-40 pb-0.5"
                  style={{ color: INK, borderBottom: `1px solid ${LINE}` }}
                >
                  {g.group}
                </p>
                {g.funds.map((f) => {
                  const live = on.has(f.ticker);
                  return (
                    <button
                      key={f.ticker}
                      type="button"
                      onClick={() => toggle(f.ticker)}
                      className="w-full flex items-baseline gap-2 text-left py-1.5 sm:py-[3px] transition-colors hover:bg-[#FFF9EC]"
                    >
                      <span
                        className="shrink-0 w-11 text-[11px] font-bold tabular-nums tracking-[0.03em]"
                        style={{ color: live ? ORANGE : INK, opacity: live ? 1 : 0.45 }}
                      >
                        {f.ticker}
                      </span>
                      <span
                        className="min-w-0 flex-1 truncate text-[12px] sm:text-[11.5px]"
                        style={{ color: INK, opacity: live ? 1 : 0.55 }}
                      >
                        {f.name}
                      </span>
                      <span
                        className="shrink-0 w-3 h-3 rounded-sm"
                        style={{
                          border: `1px solid ${live ? ORANGE : LINE}`,
                          backgroundColor: live ? ORANGE : "transparent",
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div
          className="shrink-0 flex items-center px-3 h-10 sm:h-7 text-[10px] leading-[1.3] opacity-45"
          style={{ borderTop: `1px solid ${LINE}`, color: INK }}
        >
          {picked.length
            ? `${picked.length} ${picked.length === 1 ? "fund" : "funds"} picked`
            : "Pick the funds you follow"}
        </div>
      </div>
    </div>
  );
}
