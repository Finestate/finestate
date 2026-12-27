import { useEffect, useState } from "react";
import { CandlestickChart, RotateCw, Rss } from "lucide-react";
import { BAR_BG, FRAME, INK, LINE, ORANGE } from "./funnel/theme.js";
import { makeModule, makePanel } from "./funnel/module.js";
import { sinceLabel } from "./funnel/since.js";
import BlockTabs from "./funnel/BlockTabs.jsx";
import { Article, Perspective } from "./funnel/Reader.jsx";
import MapBlock from "./funnel/MapBlock.jsx";
import { loadModule, onServer, saveModule } from "./funnel/store.js";

// Investing > Funnel: the news reader. The filtered headlines on the left, the story and its
// industry in the middle, and on the right the markets the reading has landed in.
const KEY = "workspace";
const BLOCKS = 2; // the list, and the one that works on it

// The workspace is held here rather than in the page, so a sweep or a perspective that
// finishes while another page is open still lands in it and is saved.
let held = null;
const watchers = new Set();
const tell = () => watchers.forEach((fn) => fn(held));
function update(fn) {
  if (!held) return;
  held = fn(held);
  saveModule(KEY, held);
  tell();
}

// What was saved, with the two blocks the page needs, or a fresh workspace.
function settle(saved) {
  const modules = saved?.modules?.length ? saved.modules : [makeModule()];
  const full = modules.map((m) => {
    const panels = [...(m.panels || [])];
    while (panels.length < BLOCKS) panels.push(makePanel());
    return { ...m, panels };
  });
  const currentId = full.some((m) => m.id === saved?.currentId) ? saved.currentId : full[0].id;
  return { ...(saved || {}), modules: full, currentId };
}

function Card({ children, className = "" }) {
  return (
    <div className={`flex flex-col overflow-hidden bg-white ${className}`} style={{ border: `1px solid ${FRAME}` }}>
      {children}
    </div>
  );
}

export default function Funnel() {
  const [space, setSpace] = useState(null);
  const [status, setStatus] = useState({});

  useEffect(() => {
    let alive = true;
    const watch = (next) => { if (alive) setSpace(next); };
    loadModule(KEY).then((saved) => {
      held = settle(saved);
      watchers.add(watch);
      tell();
    });
    return () => { alive = false; watchers.delete(watch); };
  }, []);

  const module = space?.modules.find((m) => m.id === space.currentId) || null;
  if (!module) return <div />;

  const list = module.panels[0];
  const view = list.view || {};
  const updateList = (fn) =>
    update((s) => ({
      ...s,
      modules: s.modules.map((m) => (m.id === module.id ? { ...m, panels: m.panels.map((p) => (p.id === list.id ? fn(p) : p)) } : m)),
    }));
  const setView = (patch) => updateList((p) => ({ ...p, view: { ...(p.view || {}), ...patch } }));
  const item = (list.tabs?.t1 || []).find((i) => i.id === view.readingId) || null;
  const count = (list.tabs?.t1 || []).length;
  const label = "shrink-0 text-[10px] font-bold uppercase tracking-[0.06em] text-neutral-500";

  return (
    // It fills the window under the top strip; each block scrolls inside itself.
    <div className="flex h-[calc(100vh-4.5rem)] min-h-[420px] gap-2" style={{ color: INK }}>
      <Card className="w-[30%] min-w-0">
        <div className="flex h-[21px] shrink-0 items-center gap-2 px-2" style={{ backgroundColor: BAR_BG, borderBottom: `1px solid ${LINE}` }}>
          <button onClick={() => status.openSources?.()} title="Feeds" className="shrink-0 hover:opacity-70" style={{ color: ORANGE }}>
            <Rss size={11} strokeWidth={2.5} />
          </button>
          <button onClick={() => status.openStocks?.()} title="ETFs" className="shrink-0 hover:opacity-70" style={{ color: ORANGE }}>
            <CandlestickChart size={11} strokeWidth={2.5} />
          </button>
          <button onClick={() => status.refresh?.()} disabled={status.pulling} title="Read the feeds now" className="shrink-0 hover:opacity-70 disabled:opacity-40" style={{ color: ORANGE }}>
            <RotateCw size={11} strokeWidth={2.5} className={status.pulling ? "animate-spin" : ""} />
          </button>
          <span className={label}>{status.pulling ? "Reading" : sinceLabel(list.lastPull) || "Never"}</span>
          {list.lastRead > 0 && <span className={`${label} min-w-0 !shrink truncate`}>{count} from {list.lastRead.toLocaleString("en-GB")}</span>}
          {/* Until the store is attached, the workspace is only in this browser: say so. */}
          {onServer() === false && <span className="ml-auto shrink-0 text-[10px] font-bold text-[#B01E2F]" title="The server storage is not answering, so this is only kept in this browser for now">Not stored</span>}
        </div>
        <BlockTabs
          tabs={list.tabs}
          view={view}
          onView={setView}
          autoPull
          feeds={list.feeds || []}
          onFeeds={(feeds) => updateList((p) => ({ ...p, feeds }))}
          etfs={list.etfs || []}
          onEtfs={(etfs) => updateList((p) => ({ ...p, etfs }))}
          lastPull={list.lastPull}
          onPulled={(at, read) => updateList((p) => ({ ...p, lastPull: at, lastRead: read }))}
          onReplace={(tab, stories) => updateList((p) => ({ ...p, tabs: { ...(p.tabs || {}), [tab]: stories } }))}
          onStatus={setStatus}
        />
      </Card>

      {/* The article, perspective and map columns are set aside for now: one section at a time. */}
      {false && <>
      <div className="flex w-[44%] min-w-0 flex-col gap-2">
        <Card className="h-[22rem] max-h-[55%] shrink-0">
          <Article key={item?.id || "none"} item={item} onClear={() => setView({ readingId: null, frames: [] })} />
        </Card>
        <Card className="min-h-0 flex-1">
          {/* A perspective belongs to the story it was asked for, even if another is open by the time it comes. */}
          <Perspective
            key={item?.id || "none"}
            item={item}
            frames={view.frames || []}
            onFrames={(frames, id) =>
              updateList((p) => (p.view?.readingId === id ? { ...p, view: { ...p.view, frames } } : p))
            }
          />
        </Card>
      </div>

      <Card className="min-w-0 flex-1">
        <MapBlock tick={view.frames?.length || 0} open={view.mapOpen || null} onOpen={(mapOpen) => setView({ mapOpen })} />
      </Card>
      </>}
    </div>
  );
}
