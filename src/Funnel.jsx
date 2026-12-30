import { useEffect, useState } from "react";
import { ask } from "./funnel/api.js";
// The feed list ships with the page itself, so the Sources tab shows at once.
import { FEEDS } from "../api/_feeds.js";
import { Brain, CandlestickChart, Crosshair, Eye, Gem, Sigma, Lightbulb, RotateCw, Rss, TrendingUp } from "lucide-react";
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
const TABS = [
  { id: "sources", name: "Sources", Icon: Rss },
  { id: "map", name: "Industry returns", Icon: TrendingUp },
  { id: "intel", name: "Intelligence analysis", Icon: Brain },
  { id: "picks", name: "Investment picking", Icon: Crosshair },
];
// Intelligence analysis: three columns side by side. Left is every finance and industry
// headline from the sources, newest first. Middle (industry briefings) and right
// (companies) come next.
let headsHeld = null;
const hhmm = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
function IntelPane() {
  const [d, setD] = useState(headsHeld);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = (fresh) => {
    setBusy(true); setErr("");
    ask("heads", fresh ? {} : undefined).then((x) => { headsHeld = x; setD(x); }).catch((e) => setErr(e.message)).finally(() => setBusy(false));
  };
  useEffect(() => { if (!headsHeld) load(false); }, []);
  const bar = "flex h-[21px] shrink-0 items-center gap-1 border-b border-black px-1.5 text-[11px] font-bold uppercase leading-[15px]";
  return (
    <div className="grid h-[calc(100vh-9rem)] min-h-[420px] grid-cols-3 gap-2 p-2">
      <div className="flex min-h-0 min-w-0 flex-col border border-black">
        <div className={bar} style={{ backgroundColor: BAR_BG }}>
          <span className="truncate">Headlines{d?.items ? ` (${d.items.length} in the last 24 hours)` : ""}</span>
          <button onClick={() => load(true)} title="Read the feeds again now" className="ml-auto shrink-0 hover:opacity-70" style={{ color: ORANGE }}>
            <RotateCw size={11} strokeWidth={2.5} className={busy ? "animate-spin" : ""} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          {err && <div className="px-1.5 text-[11px] leading-[21px] text-red-700">{err}</div>}
          {!d && !err && <div className="px-1.5 text-[11px] leading-[21px] text-neutral-500">Reading the feeds…</div>}
          {(d?.items || []).map((x, i) => (
            <a key={i} href={x.link} target="_blank" rel="noreferrer" title={`${x.title} – ${x.source}`} className="flex h-[21px] min-w-0 items-center gap-1.5 border-b border-[#EBDDBF] px-1.5 text-[11px] leading-[15px] hover:bg-[#FFF4DE]">
              <span className="shrink-0 text-neutral-500">{hhmm(x.at)}</span>
              <span className="min-w-0 flex-1 truncate underline">{x.title}</span>
              <span className="max-w-[90px] shrink-0 truncate text-neutral-500">{x.source}</span>
            </a>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 min-w-0 flex-col border border-black"><div className={bar} style={{ backgroundColor: BAR_BG }}>Industry briefings</div></div>
      <div className="flex min-h-0 min-w-0 flex-col border border-black"><div className={bar} style={{ backgroundColor: BAR_BG }}>Companies</div></div>
    </div>
  );
}

// A tab still to be built: just its title bar for now.
const Empty = ({ title }) => (
  <div className="flex h-[21px] items-center px-1.5 text-[11px] font-bold uppercase leading-[15px]" style={{ backgroundColor: BAR_BG }}>{title}</div>
);
const GN = "Google News – ";

export default function Funnel() {
  const [space, setSpace] = useState(held);
  const [tab, setTabRaw] = useState(() => { try { return localStorage.getItem(TAB_KEY) || "map"; } catch { return "map"; } });
  const setTab = (t) => { setTabRaw(t); try { localStorage.setItem(TAB_KEY, t); } catch {} };
  // Master tabs: VALUE holds the four step tabs, QUANT is still to be built.
  const [top, setTopRaw] = useState(() => { try { return localStorage.getItem("finestate.funnel.top") || "value"; } catch { return "value"; } });
  const setTop = (t) => { setTopRaw(t); try { localStorage.setItem("finestate.funnel.top", t); } catch {} };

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
      {/* Master tabs, the same boxes as the step tabs under them. */}
      <div className="mb-2 flex gap-1.5">
        {[["value", "Value", Gem], ["quant", "Quant", Sigma]].map(([id, name, Icon]) => (
          <button key={id} onClick={() => setTop(id)} className="flex h-[21px] w-[170px] items-center justify-center gap-1 border border-black px-2 text-[11px] font-bold uppercase leading-[15px]" style={{ backgroundColor: top === id ? BAR_BG : "#fff" }}>
            <Icon size={11} strokeWidth={2.5} style={{ color: ORANGE }} />
            {name}
          </button>
        ))}
      </div>
      {top === "quant" && (
        <div className="border border-black bg-white"><Empty title="Quant" /></div>
      )}
      {top === "value" && (<>
      {/* The tabs: one per step, each its own box, apart from each other and from the table. The open one is filled. */}
      <div className="mb-2 flex gap-1.5">
        {TABS.map(({ id, name, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className="flex h-[21px] w-[170px] items-center justify-center gap-1 border border-black px-2 text-[11px] font-bold uppercase leading-[15px]"
            style={{ backgroundColor: tab === id ? BAR_BG : "#fff" }}
          >
            <Icon size={11} strokeWidth={2.5} style={{ color: ORANGE }} />
            {name}
          </button>
        ))}
      </div>
      <div className="border border-black bg-white">
        {tab === "map" && <IndustryMap />}
        {tab === "intel" && <IntelPane />}
        {tab === "picks" && <Empty title="Investment picking" />}
        {tab === "sources" && <SourcesPane extra={list?.feeds || []} onAdd={list ? addFeed : null} />}
      </div>
      </>)}
    </div>
  );
}

// Every feed in three groups: the news sources, the Google News searches, and any added here.
// Nothing is removed from this list.
function SourcesPane({ extra, onAdd }) {
  const builtIn = FEEDS;
  const [draft, setDraft] = useState("");
  const [flag, setFlag] = useState("");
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
  const bar = "flex h-[21px] items-center border-b border-black px-1.5 text-[11px] font-bold uppercase leading-[15px]";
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

// Map: industries ranked on real numbers, each by its best-performing ETF's yearly return
// over ten years (and five), dividends included. Only those beating the S&P 500, plus any a
// published forecast expects to grow 15% a year or more. The server reads Yahoo Finance
// (kept a day) and the forecasts (kept 60 days). A copy here shows the table at once.
const MAP_COPY = "finestate.funnel.map.v13";
let mapHeld = (() => { try { return JSON.parse(localStorage.getItem(MAP_COPY) || "null"); } catch { return null; } })();
let mapFetched = false;
const outBusy = new Set();
const BIG_GROWTH = 12;
// Industries kept in view even when they do not qualify: the eye on each row turns it on or off, kept in this browser.
const WATCH_KEY = "finestate.funnel.watch";
const readWatch = () => { try { const v = JSON.parse(localStorage.getItem(WATCH_KEY)); if (Array.isArray(v)) return new Set(v); } catch {} return new Set(["Autonomous and EV"]); };
// A short line on what each industry is and what drives it.
const DETAILS = {
  "Artificial intelligence": "Companies building and selling AI, from models to the software that uses them",
  "Autonomous and EV": "Electric cars, self-driving tech and the parts and software behind them",
  "Biotech": "Drug developers using biology and genetics for new treatments",
  "Cloud computing": "Renting computing, storage and software over the internet",
  "Clean energy": "Renewable power producers and equipment makers",
  "Cybersecurity": "Protecting companies and governments from hacking and data theft",
  "Data centres": "Buildings, power and networks that house the world's computing",
  "Defence and aerospace": "Weapons, military systems and aircraft makers, driven by rising defence budgets",
  "Defence tech": "Newer defence firms: drones, cyber, space and software for the military",
  "E-commerce": "Online shops and the platforms that sell goods over the internet",
  "Electrification": "Cables, motors, switchgear and power equipment as everything moves to electricity",
  "Fintech and payments": "Digital payments, card networks and online financial services",
  "Generative AI": "Firms behind chatbots and AI that writes, draws and codes",
  "Infrastructure": "Roads, bridges, construction and the materials behind them",
  "Internet": "Big online platforms: search, social media, streaming and marketplaces",
  "Lithium and batteries": "Lithium miners and battery makers for cars and power storage",
  "Medical devices": "Equipment from surgical robots to heart devices and diagnostics",
  "Nuclear and uranium": "Uranium miners and nuclear power companies",
  "Nuclear new build": "New reactors, including small modular ones, to power AI and grids",
  "Power grid": "Firms upgrading electricity grids for AI, electric cars and renewables",
  "Reshoring and US industry": "US manufacturers gaining as factories move back home",
  "Robotics and automation": "Industrial robots, factory automation and the tech that runs them",
  "Semiconductors": "Chip designers, makers and equipment suppliers powering AI and electronics",
  "Software": "Business software sold by subscription, from office tools to AI",
  "Solar": "Solar panel makers and solar power developers",
  "Space": "Satellites, launch rockets and space services",
  "Video games": "Game developers, publishers and esports",
};
const OUT_DAYS = 60;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayOf = (t) => { const d = new Date(t); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
const pct = (v) => (v == null ? "" : `${v.toFixed(1)}%`);
// Where a row sits: its 10-year return, or the 5-year one if the ETF is younger, or since it started.
const key = (r) => (r.years >= 9.5 ? r.y10 : r.y5 ?? r.y10);
const num = (g) => { const m = /-?\d+(\.\d+)?/.exec(String(g || "")); return m ? parseFloat(m[0]) : null; };

function IndustryMap() {
  const [data, setData] = useState(mapHeld);
  const [busy, setBusy] = useState(false);
  const [outN, setOutN] = useState(outBusy.size);
  const [err, setErr] = useState("");
  const [about, setAbout] = useState(false);
  const [watch, setWatch] = useState(readWatch);
  const flipWatch = (n) => setWatch((w) => { const x = new Set(w); x.has(n) ? x.delete(n) : x.add(n); try { localStorage.setItem(WATCH_KEY, JSON.stringify([...x])); } catch {} return x; });
  const keep = (fn) => setData((d) => { const next = fn(d); mapHeld = next; try { localStorage.setItem(MAP_COPY, JSON.stringify(next)); } catch {} return next; });

  // Forecasts for every industry missing one (60 days old, or a week if none was found),
  // two at a time, five at once.
  const fetchOutlook = (d) => {
    const fresh = (o) => !!o && o.at > Date.now() - (o.growth || o.growth10 ? OUT_DAYS : 7) * 864e5;
    const need = (d?.rows || []).map((r) => r.name).filter((n) => !outBusy.has(n) && !fresh(d.outlook?.[n]));
    const batches = [];
    for (let i = 0; i < need.length; i += 2) batches.push(need.slice(i, i + 2));
    batches.forEach((b) => b.forEach((n) => outBusy.add(n)));
    setOutN(outBusy.size);
    let next = 0;
    const run = () => {
      const b = batches[next++];
      if (!b) return;
      ask("imap", { outlook: b.map((n) => ({ name: n, etf: (d?.rows || []).find((r) => r.name === n)?.etf })) })
        .then((o) => keep((cur) => ({ ...cur, outlook: { ...(cur?.outlook || {}), ...Object.fromEntries(o.rows.map((r) => [r.name, r])) } })))
        .catch((e) => setErr(e.message))
        .finally(() => { b.forEach((n) => outBusy.delete(n)); setOutN(outBusy.size); run(); });
    };
    run(); run(); run(); run(); run();
  };
  const load = (rebuild) => {
    setBusy(true); setErr("");
    ask("imap", rebuild ? {} : undefined)
      .then((d) => { keep(() => d); fetchOutlook(d); })
      .catch((e) => setErr(e.message))
      .finally(() => setBusy(false));
  };
  useEffect(() => { if (!mapFetched) { mapFetched = true; load(false); } }, []);

  const spy = data?.spy;
  const out = data?.outlook || {};
  const rows = (data?.rows || [])
    .filter((r) => !/crypto|bitcoin|stablecoin|digital asset/i.test(r.name))
    // Every industry that beat the S&P 500 in the past (long run or last 3 years), plus any whose stocks are expected to grow 12%+.
    // Future-only rows join once all estimates are in, so the list settles once instead of jumping.
    .filter((r) => !spy || watch.has(r.name) || key(r) > spy.y10 || (r.y3 != null && spy.y3 != null && r.y3 > spy.y3) || (!outN && Math.max(num(out[r.name]?.growth) ?? 0, num(out[r.name]?.growth10) ?? 0) >= BIG_GROWTH))
    .sort((a, b) => key(b) - key(a));
  const head = "whitespace-nowrap px-1.5 text-[11px] font-bold uppercase leading-[15px]";
  const cols = "220px 110px 110px 110px 110px 140px 140px minmax(0,1fr)";
  const line = (r, bench) => {
    const o = out[r.name];
    return (
      <div key={r.name} className="grid h-[21px] border-b border-[#EBDDBF] text-[11px] leading-[15px]" style={{ gridTemplateColumns: cols, backgroundColor: bench ? "#F3F3F3" : undefined }}>
        <span className={`flex min-w-0 items-center border-r border-black px-1.5 ${bench ? "font-bold" : ""}`}><span className="truncate">{r.name}</span>{!bench && (
            <button onClick={() => flipWatch(r.name)} title={watch.has(r.name) ? "Watching: click to stop" : "Click to keep in view"} className="ml-auto shrink-0 pl-1">
              <Eye size={11} strokeWidth={2.5} style={{ color: watch.has(r.name) ? ORANGE : "#C9C9C9" }} />
            </button>
          )}</span>
        <span className="flex items-center border-r border-black px-1.5">{r.etf}</span>
        {/* A figure only where the ETF is old enough for the column; younger ones show a dash, their age on hover. */}
        <span className="flex items-center justify-end border-r border-black px-1.5" title={r.years < 9.5 ? `ETF only ${r.years} years old: ${pct(r.y10)} a year since it started` : ""}>{r.years < 9.5 ? "–" : pct(r.y10)}</span>
        <span className="flex items-center justify-end border-r border-black px-1.5" title={r.y5 == null ? `ETF only ${r.years} years old: ${pct(r.y10)} a year since it started` : ""}>{r.y5 == null ? "–" : pct(r.y5)}</span>
        <span className="flex items-center justify-end border-r border-black px-1.5">{r.y3 == null ? "–" : pct(r.y3)}</span>
        <span className="flex items-center justify-end border-r border-black px-1.5" title={o?.source || ""}>{bench ? "N/A" : o ? o.growth || "–" : outN ? "…" : ""}</span>
        <span className="flex items-center justify-end border-r border-black px-1.5" title={o?.source || ""}>{bench ? "N/A" : o ? o.growth10 || "–" : outN ? "…" : ""}</span>
        <span className="flex min-w-0 items-center px-1.5" title={bench ? "" : DETAILS[r.name] || ""}><span className="truncate">{bench ? "The whole US market, the line to beat" : DETAILS[r.name] || ""}</span></span>
      </div>
    );
  };
  // The S&P 500 sits in its place in the list, greyed, as the line to beat.
  const list = [];
  let spyIn = false;
  const bench = spy && { name: "S&P 500 (benchmark)", etf: "SPY", ...spy };
  rows.forEach((r) => {
    if (bench && !spyIn && key(r) < spy.y10) { list.push(line(bench, true)); spyIn = true; }
    list.push(line(r));
  });
  if (bench && !spyIn && rows.length) list.push(line(bench, true));
  return (
    <div>
      <div className="flex h-[21px] items-center border-b border-black px-1.5 text-[11px] font-bold uppercase leading-[15px]" style={{ backgroundColor: BAR_BG }}>
        Industry returns{rows.length > 0 && data?.at ? ` (${rows.length} industries showing as of ${dayOf(data.at)})` : ""}
        <button onClick={() => setAbout(true)} title="What this is" className="ml-auto mr-2 text-neutral-500 hover:text-amber-500">
          <Lightbulb size={12} strokeWidth={2.25} />
        </button>
        <button onClick={() => load(true)} disabled={busy} title="Read the latest prices now" className="disabled:opacity-40" style={{ color: ORANGE }}>
          <RotateCw size={11} strokeWidth={2.5} className={busy || outN ? "animate-spin" : ""} />
        </button>
      </div>
      <div className="grid h-[21px] border-b border-black" style={{ gridTemplateColumns: cols, backgroundColor: "#FFF4DE" }}>
        <span className={`${head} flex items-center border-r border-black`}>Industry</span>
        <span className={`${head} flex items-center border-r border-black`}>ETF reference</span>
        <span className={`${head} flex items-center justify-end border-r border-black`}>Past 10 yr ETF</span>
        <span className={`${head} flex items-center justify-end border-r border-black`}>Past 5 yr ETF</span>
        <span className={`${head} flex items-center justify-end border-r border-black`}>Past 3 yr ETF</span>
        <span className={`${head} flex items-center justify-end border-r border-black`}>Future 5 yr stocks</span>
        <span className={`${head} flex items-center justify-end border-r border-black`}>Future 10 yr stocks</span>
        <span className={`${head} flex items-center`}>Details</span>
      </div>
      {list}
      {(err || (!rows.length && busy)) && (
        <div className="flex h-[21px] items-center px-1.5 text-[11px] leading-[15px] text-neutral-500">
          {err ? <span className="text-[#B01E2F]">{err}</span> : "Reading ten years of prices…"}
        </div>
      )}
      {about && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4" onClick={() => setAbout(false)}>
          <div className="w-full max-w-sm rounded-xl border-2 border-[#C1440E] bg-white p-4 text-[13px] leading-[19px] text-neutral-900" onClick={(e) => e.stopPropagation()}>
            {/* The rules and columns, one neat list. */}
            <ul className="list-disc space-y-1.5 pl-4 marker:text-[#C1440E]">
              <li>Growth industries only. Slow sectors and anything crypto are left out.</li>
              <li>An industry shows if its ETF beat the S&amp;P 500 over 10 years (5 if younger), or over the last 3 years, or its stocks are expected to grow 12%+ a year.</li>
              <li>Click the eye on a row to keep it in view even when it does not qualify. Orange means watching.</li>
              <li>Past columns are the ETF's real yearly returns, dividends included, from Yahoo Finance. A dash means the ETF is too young.</li>
              <li>Future columns are estimated yearly stock growth for the whole industry. Hover for the basis.</li>
              <li>Prices are re-read every day and estimates every 60 days, so industries join or drop off by themselves.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
