import { useEffect, useState } from "react";
import { ask } from "./funnel/api.js";
import { CandlestickChart, Globe, Lightbulb, RotateCw, Rss } from "lucide-react";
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

// The old headline reader, set aside while the Funnel is rebuilt step by step. Kept, not shown.
export function FunnelReader() {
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

// ---------------------------------------------------------------------------------------------
// The Funnel, rebuilt one step at a time. A row of mini tabs across the top, the open one fills
// the page. Step one: Sources, every feed the Funnel reads.
const TAB_KEY = "finestate.funnel.tab";
const TABS = [{ id: "map", name: "Industry map", Icon: Globe }, { id: "sources", name: "Sources", Icon: Rss }];
const GN = "Google News – ";

export default function Funnel() {
  const [space, setSpace] = useState(held);
  const [tab, setTabRaw] = useState(() => { try { return localStorage.getItem(TAB_KEY) || "map"; } catch { return "map"; } });
  const setTab = (t) => { setTabRaw(t); try { localStorage.setItem(TAB_KEY, t); } catch {} };

  useEffect(() => {
    let alive = true;
    const watch = (next) => { if (alive) setSpace(next); };
    watchers.add(watch);
    if (held) watch(held);
    else loadModule(KEY).then((saved) => { if (!held) held = settle(saved); tell(); });
    return () => { alive = false; watchers.delete(watch); };
  }, []);

  const module = space?.modules.find((m) => m.id === space.currentId) || null;
  const list = module?.panels[0];
  const addFeed = (url) =>
    update((s) => ({
      ...s,
      modules: s.modules.map((m) => (m.id !== module.id ? m : { ...m, panels: m.panels.map((p) => (p.id === list.id ? { ...p, feeds: [...(p.feeds || []), url] } : p)) })),
    }));

  return (
    <div style={{ color: INK }}>
      {/* The tabs: one per step, each its own box, apart from each other and from the table. The open one is filled. */}
      <div className="mb-2 flex gap-1.5">
        {TABS.map(({ id, name, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className="flex h-[21px] w-[130px] items-center justify-center gap-1 border border-black px-2 text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em]"
            style={{ backgroundColor: tab === id ? BAR_BG : "#fff" }}
          >
            <Icon size={11} strokeWidth={2.5} style={{ color: ORANGE }} />
            {name}
          </button>
        ))}
      </div>
      <div className="border border-black bg-white">
        {tab === "map" && <IndustryMap />}
        {tab === "sources" && <SourcesPane extra={list?.feeds || []} onAdd={list ? addFeed : null} />}
      </div>
    </div>
  );
}

// Every feed in three groups: the news sources, the Google News searches, and any added here.
// Nothing is removed from this list.
function SourcesPane({ extra, onAdd }) {
  const [builtIn, setBuiltIn] = useState(null);
  const [draft, setDraft] = useState("");
  const [flag, setFlag] = useState("");
  useEffect(() => {
    ask("sources").then((d) => setBuiltIn(d.sources || [])).catch(() => setBuiltIn([]));
  }, []);
  const byName = (a, b) => a.source.localeCompare(b.source, undefined, { sensitivity: "base" });
  const news = (builtIn || []).filter((f) => !f.source.startsWith(GN)).sort(byName);
  // A Google News search added here shows by its words, in the Google News group.
  const words = (u) => { const m = /^https:\/\/news\.google\.com\/rss\/search\?q=([^&]*)/.exec(u); return m ? decodeURIComponent(m[1].replace(/\+/g, " ")).replace(/ when:\w+$/, "") : null; };
  const google = [
    ...(builtIn || []).filter((f) => f.source.startsWith(GN)).map((f) => ({ ...f, source: f.source.slice(GN.length) })),
    ...extra.filter(words).map((url) => ({ url, source: words(url) })),
  ].sort(byName);
  const mine = extra.filter((u) => !words(u)).map((url) => ({ url, source: url.replace(/^https?:\/\/(www\.)?/, "") }));
  const submit = (e) => {
    e.preventDefault();
    let url = draft.trim();
    if (!url || !onAdd) return;
    // Plain words, like "lithium mining", become a Google News search feed for them.
    if (/\s/.test(url) || !/\./.test(url)) url = `https://news.google.com/rss/search?q=${encodeURIComponent(url).replace(/%20/g, "+")}+when:1d&hl=en-GB&gl=GB&ceid=GB:en`;
    else if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    // Already in the list, by its address with or without www and a trailing slash.
    const bare = (u) => u.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "");
    const hit = [...(builtIn || []), ...extra.map((u) => ({ url: u, source: u }))].find((f) => bare(f.url) === bare(url));
    if (hit) { setFlag(`Already in the list: ${words(hit.url) || hit.source.replace(/^https?:\/\/(www\.)?/, "")}`); return; }
    onAdd(url);
    setDraft("");
    setFlag("");
  };
  const bar = "flex h-[21px] items-center border-b border-black px-1.5 text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em]";
  const group = (title, feeds) => (
    <div key={title}>
      <div className={bar} style={{ backgroundColor: "#FFF4DE" }}>{title}</div>
      <div className="grid grid-cols-2 gap-x-4 px-1.5 py-1 sm:grid-cols-3 lg:grid-cols-5">
        {feeds.map((f) => (
          <a key={f.url} href={f.url} target="_blank" rel="noreferrer" title={f.url} className="truncate text-[11px] leading-[17px] text-neutral-900 hover:text-[#9C7C33]">{f.source}</a>
        ))}
      </div>
    </div>
  );
  if (builtIn === null) return <div className="px-1.5 py-1 text-[11px] text-neutral-400">Loading…</div>;
  return (
    <div>
      {group("News sources", news)}
      <div className="border-t border-black">{group("Google News", google)}</div>
      {mine.length > 0 && <div className="border-t border-black">{group("Added here", mine)}</div>}
      {/* The add field is set aside: new feeds are added straight in the code for now. */}
    </div>
  );
}

// Industry map: the big global industries, fastest growing first. Size now, expected growth,
// why, and what it may mean for their stocks. Built by Claude from a web search, kept on the
// server for a week, then rebuilt on the next visit. The refresh icon rebuilds it now.
const WEEK_MS = 7 * 24 * 3600 * 1000;
// A copy is kept in this browser so a refresh shows the list at once; the server copy is
// always fetched behind it and is the one that counts.
const MAP_COPY = "finestate.funnel.imap.v2";
let mapHeld = (() => { try { return JSON.parse(localStorage.getItem(MAP_COPY) || "null"); } catch { return null; } })();
let mapFetched = false;
const mapBusy = new Set();
// How the industries are grouped on screen (separate from the four parts they are built in).
const MAP_GROUPS = [
  ["Tech", ["AI models and agents", "AI chips", "AI data centres", "AI cybersecurity", "Quantum computing", "Photonics and optical networking", "Stablecoins and digital assets"]],
  ["Robotics and mobility", ["Humanoid robots", "Robotaxis and autonomous driving", "eVTOL air taxis"]],
  ["Defence and space", ["Drones and defence tech", "Space launch and satellites"]],
  ["Energy and resources", ["Battery storage", "Small modular reactors", "AI power and grid equipment", "Rare earths and critical minerals"]],
  ["Health", ["Obesity drugs", "Gene and cell therapy", "AI drug discovery", "Brain-computer interfaces"]],
];
const STOCK_INK = { Strong: "#15803d", Moderate: "#9C7C33", Weak: "#B01E2F" };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayOf = (t) => { const d = new Date(t); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };

function IndustryMap() {
  const [parts, setParts] = useState(mapHeld);
  const [busy, setBusy] = useState(() => new Set(mapBusy));
  const [err, setErr] = useState("");
  const [about, setAbout] = useState(false);

  const keep = (fn) => setParts((ps) => { const next = fn(ps || []); mapHeld = next; try { localStorage.setItem(MAP_COPY, JSON.stringify(next)); } catch {} return next; });
  const buildPart = (p) => {
    if (mapBusy.has(p)) return;
    mapBusy.add(p); setBusy(new Set(mapBusy)); setErr("");
    ask("imap", { part: p })
      .then((out) => keep((ps) => { const n = ps.slice(); n[p] = out; return n; }))
      .catch((e) => setErr(e.message))
      .finally(() => { mapBusy.delete(p); setBusy(new Set(mapBusy)); });
  };
  useEffect(() => {
    const go = (ps) => ps.forEach((x, p) => { if (!x?.rows?.length || Date.now() - x.at > WEEK_MS) buildPart(p); });
    if (mapFetched && mapHeld) { go(mapHeld); return; }
    mapFetched = true;
    ask("imap").then((d) => { keep(() => d.parts); go(d.parts); }).catch((e) => setErr(e.message));
  }, []);

  const growthNum = (g) => { const m = /-?\d+(\.\d+)?/.exec(String(g || "")); return m ? parseFloat(m[0]) : 0; };
  const rows = (parts || []).flatMap((x) => x?.rows || []).sort((a, b) => growthNum(b.growth) - growthNum(a.growth));
  const dates = (parts || []).filter((x) => x?.at).map((x) => x.at);
  // Only the industry column for now; the other figures still come back and are kept, hidden.
  const head = "px-1.5 text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em]";
  return (
    <div>
      {/* The title bar on top, with the refresh icon. Then each group: its bar, the column
          headings repeated under it, then its industries, fastest growing first. */}
      <div className="flex h-[21px] items-center border-b border-black px-1.5 text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em]" style={{ backgroundColor: BAR_BG }}>
        Industry map
        <button onClick={() => setAbout(true)} title="What this is" className="ml-auto mr-2 text-neutral-500 hover:text-amber-500">
          <Lightbulb size={12} strokeWidth={2.25} />
        </button>
        <button onClick={() => [0, 1, 2, 3].forEach(buildPart)} disabled={busy.size > 0} title="Rebuild from the latest figures" className="disabled:opacity-40" style={{ color: ORANGE }}>
          <RotateCw size={11} strokeWidth={2.5} className={busy.size ? "animate-spin" : ""} />
        </button>
      </div>
      {MAP_GROUPS.map(([gname, names]) => ({ gname, rows: rows.filter((r) => names.includes(r.name)) })).filter((g) => g.rows.length).map((x, p) => (
        <div key={x.gname}>
          <div className={`flex h-[22px] items-center border-black px-1.5 text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] ${p === 0 ? "border-b" : "-mt-px border-y"}`} style={{ backgroundColor: "#FFF4DE" }}>
            {x.gname}
          </div>
          <div className="flex h-[21px] border-b border-black bg-white">
            <span className="flex w-[220px] shrink-0 items-center gap-1 border-r border-black">
              <span className={head}>Industry</span>
            </span>
          </div>
          {x.rows.slice().sort((a, b) => growthNum(b.growth) - growthNum(a.growth)).map((r) => (
            <div key={r.name} className="flex h-[21px] border-b border-[#EBDDBF] text-[11px] leading-[15px]">
              <span className="flex w-[220px] shrink-0 items-center border-r border-black px-1.5"><span className="truncate">{r.name}</span></span>
            </div>
          ))}
        </div>
      ))}
      {(busy.size > 0 || err || !rows.length) && (
        <div className="flex h-[21px] items-center px-1.5 text-[11px] leading-[15px] text-neutral-500">
          {busy.size > 0 ? `Building ${busy.size * 5} industries from the latest figures…` : err ? <span className="text-[#B01E2F]">{err}</span> : "Loading…"}
        </div>
      )}
      {about && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4" onClick={() => setAbout(false)}>
          <div className="w-full max-w-sm rounded-xl border-2 border-[#C1440E] bg-white p-4 text-[12px] leading-[17px] text-neutral-900" onClick={(e) => e.stopPropagation()}>
            <p>Potential hypergrowth industries, fastest growing first.</p>
            <p className="mt-2">Claude builds this list from a web search of the latest market figures. It is kept for a week, then rebuilt by itself. The refresh icon rebuilds it now.</p>
            {dates.length > 0 && <p className="mt-2 text-neutral-500">Last updated {dayOf(Math.min(...dates))}.</p>}
            <div className="mt-3 flex justify-end">
              <button onClick={() => setAbout(false)} className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#C1440E]">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
