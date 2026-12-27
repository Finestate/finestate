import Anthropic from "@anthropic-ai/sdk";
import { get, set } from "./_kv.js";

// Investing: Funnel > Map. Industries ranked on real numbers: each industry's best-performing
// ETF, by its yearly return over the last ten years (and five), dividends included, from Yahoo
// Finance's public monthly prices. Kept for a day.
//
// The outlook column is the one estimate: the yearly growth a published market forecast
// expects for the industry over the next five years, found by Claude with a web search and
// named with its source. Built in four parts so each fits the one-minute limit, kept 30 days.

const KEY = "fs:imap:v6";
const OUT_KEY = (name) => `fs:outlook:v4:${name.toLowerCase()}`;
const DAY = 24 * 3600;

// Several ETFs per industry; the best ten-year performer is the one shown.
// Established industries only, nothing speculative, nothing crypto.
export const INDUSTRIES = [
  ["Agriculture", ["MOO", "VEGI"]],
  ["Airlines", ["JETS"]],
  ["Artificial intelligence", ["AIQ", "BOTZ"]],
  ["Autonomous and EV", ["DRIV", "IDRV", "KARS"]],
  ["Banks", ["KBE", "KRE"]],
  ["Biotech", ["IBB", "XBI", "FBT"]],
  ["Brokers and exchanges", ["IAI"]],
  ["Casinos and leisure", ["BJK", "PEJ"]],
  ["Cloud computing", ["SKYY", "CLOU", "WCLD"]],
  ["Clean energy", ["ICLN", "QCLN", "PBW"]],
  ["Consumer discretionary", ["XLY", "VCR"]],
  ["Consumer staples", ["XLP", "VDC"]],
  ["Copper mining", ["COPX"]],
  ["Cybersecurity", ["CIBR", "HACK", "BUG"]],
  ["Data centres", ["SRVR"]],
  ["Defence and aerospace", ["PPA", "ITA", "XAR"]],
  ["Communication services", ["XLC", "VOX"]],
  ["E-commerce", ["IBUY", "ONLN"]],
  ["Financials", ["XLF", "VFH"]],
  ["Fintech and payments", ["IPAY", "FINX", "ARKF"]],
  ["Gold mining", ["GDX", "GDXJ", "RING"]],
  ["Healthcare", ["XLV", "VHT"]],
  ["Healthcare providers", ["IHF"]],
  ["Homebuilders", ["ITB", "XHB"]],
  ["Industrials", ["XLI", "VIS"]],
  ["Infrastructure", ["PAVE", "IGF"]],
  ["Insurance", ["KIE", "IAK"]],
  ["Internet", ["FDN", "PNQI"]],
  ["Lithium and batteries", ["LIT", "BATT"]],
  ["Materials", ["XLB", "VAW"]],
  ["Medical devices", ["IHI", "XHE"]],
  ["Metals and mining", ["XME", "PICK"]],
  ["Nuclear and uranium", ["URA", "NLR", "URNM"]],
  ["Oil and gas", ["XLE", "VDE", "XOP"]],
  ["Pharma", ["IHE", "PJP", "XPH"]],
  ["Power grid", ["GRID"]],
  ["Quantum and machine learning", ["QTUM"]],
  ["Real estate", ["XLRE", "VNQ"]],
  ["Retail", ["XRT"]],
  ["Robotics and automation", ["ROBO", "ARKQ", "BOTZ"]],
  ["Semiconductors", ["SMH", "SOXX", "PSI", "XSD"]],
  ["Software", ["IGV", "XSW"]],
  ["Solar", ["TAN"]],
  ["Silver mining", ["SIL", "SILJ"]],
  ["Space", ["UFO", "ARKX"]],
  ["Steel", ["SLX"]],
  ["Technology", ["XLK", "VGT"]],
  ["Telecom", ["IYZ"]],
  ["Transport", ["IYT", "XTN"]],
  ["Utilities", ["XLU", "VPU"]],
  ["Video games", ["ESPO", "HERO"]],
  ["Water", ["PHO", "FIW", "CGW"]],
];

async function history(ticker) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=10y&interval=1mo`, {
    headers: { "User-Agent": "Mozilla/5.0 (Finestate)" },
    signal: AbortSignal.timeout(10000),
  });
  const res = (await r.json())?.chart?.result?.[0];
  const ts = res?.timestamp || [];
  const adj = res?.indicators?.adjclose?.[0]?.adjclose || [];
  const pts = ts.map((t, i) => [t, adj[i]]).filter(([, v]) => v != null);
  if (pts.length < 13) return null;
  // Yearly return from a point to the latest, as a percent with one decimal.
  const [tEnd, vEnd] = pts[pts.length - 1];
  const rate = ([t0, v0]) => {
    const yrs = (tEnd - t0) / (365.25 * 86400);
    return { pct: Math.round((Math.pow(vEnd / v0, 1 / yrs) - 1) * 1000) / 10, yrs: Math.round(yrs * 10) / 10 };
  };
  const all = rate(pts[0]);
  const five = pts.length > 61 ? rate(pts[pts.length - 61]) : null;
  return { y10: all.pct, years: all.yrs, y5: five ? five.pct : null };
}

// The best ETF of an industry: the highest return among those with at least eight years of
// prices; only if none has them, the best of the rest.
async function best(name, tickers) {
  const got = (await Promise.all(tickers.map(async (t) => { try { const h = await history(t); return h ? { etf: t, ...h } : null; } catch { return null; } }))).filter(Boolean);
  if (!got.length) return null;
  const full = got.filter((g) => g.years >= 8);
  const pick = (full.length ? full : got).sort((a, b) => b.y10 - a.y10)[0];
  return { name, ...pick };
}

async function buildReturns() {
  const rows = await Promise.all(INDUSTRIES.map(([name, tickers]) => best(name, tickers)));
  let spy = null;
  try { spy = await history("SPY"); } catch {}
  return { at: Date.now(), rows: rows.filter(Boolean), spy };
}

// ---- Outlook ----
const OUTLOOK = `You give an investor two forward-looking numbers per industry, each
taken from a published source you find with a web search, never your own guess.

1. "growth": the expected yearly EARNINGS growth of the listed companies in this
   industry over roughly the next five years: analyst consensus long-term EPS
   growth (FactSet, LSEG, S&P, Morningstar, Yardeni, a broker note, or the
   ETF provider's published "EPS growth" for the industry's main ETF, given to
   you in brackets). Not revenue, not market size.
   "source": who published it. "period": like "2026-2030" or "next 3-5 yrs".
2. "growth10": the expected yearly STOCK RETURN for this industry or its closest
   sector over roughly the next ten years, from a published long-term capital
   market assumptions report (J.P. Morgan LTCMA, Vanguard, BlackRock, GMO,
   Research Affiliates, Schwab, Morgan Stanley). Use the closest sector those
   reports cover (for example Semiconductors maps to Information Technology)
   and name it in the source. "source10", "period10" as above.

Use "" for any figure you cannot find. Search briefly, then answer straight away.

Return JSON only: {"rows":[{"name":"...","growth":"15%","source":"...","period":"...","growth10":"7.1%","source10":"...","period10":"..."}]}`;

function lastJson(text) {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
}

async function buildOutlook(names) {
  const client = new Anthropic();
  const turns = [{ role: "user", content: `Today is ${new Date().toISOString().slice(0, 10)}.\n\nThe industries (main ETF in brackets):\n${names.map((n) => `${n} (${(INDUSTRIES.find(([x]) => x === n) || [, []])[1].join(", ")})`).join("\n")}` }];
  const started = Date.now();
  let msg;
  for (let i = 0; i < 3; i++) {
    msg = await client.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 3000,
      output_config: { effort: "low" },
      system: OUTLOOK,
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 5 }],
      messages: turns,
    });
    if (msg.stop_reason !== "pause_turn") break;
    turns.push({ role: "assistant", content: msg.content });
    // Running short of the one minute: ask for the answer from what has been found so far.
    if (Date.now() - started > 30000) {
      turns.push({ role: "user", content: "Stop searching and give the JSON now from what you have found." });
      msg = await client.messages.create({ model: "claude-sonnet-5-5", max_tokens: 2000, output_config: { effort: "low" }, system: OUTLOOK, messages: turns });
      break;
    }
  }
  const got = lastJson(msg.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
  const rows = Array.isArray(got?.rows) ? got.rows.filter((r) => r && r.name) : [];
  if (!rows.length) throw new Error("No outlook came back");
  return rows.map((r) => ({ ...r, at: Date.now() }));
}

const NAMES = INDUSTRIES.map(([n]) => n);

export default async function handler(req, res) {
  // POST {outlook: [names]}: find the published forecasts for up to five industries now.
  if (req.method === "POST" && Array.isArray(req.body?.outlook)) {
    const names = req.body.outlook.filter((n) => NAMES.includes(n)).slice(0, 3);
    if (!names.length) { res.status(400).json({ error: "No known industries" }); return; }
    try {
      const rows = await buildOutlook(names);
      await Promise.all(rows.filter((r) => NAMES.includes(r.name)).map((r) => set(OUT_KEY(r.name), JSON.stringify(r), DAY * 60).catch(() => {})));
      res.status(200).json({ rows });
    } catch (e) {
      res.status(502).json({ error: e.message || "Claude could not find the outlook" });
    }
    return;
  }

  // GET: the returns (built first if missing or a day old) and every outlook kept.
  // POST with nothing: read the prices again now.
  let data = null;
  if (req.method !== "POST") {
    try { const kept = await get(KEY); if (kept) { const d = JSON.parse(kept); if (Date.now() - d.at < DAY * 1000) data = d; } } catch {}
  }
  if (!data) {
    data = await buildReturns();
    if (!data.rows.length) { res.status(502).json({ error: "Yahoo Finance did not answer. Try again in a moment." }); return; }
    try { await set(KEY, JSON.stringify(data), DAY * 7); } catch {}
  }
  const outlook = {};
  await Promise.all(NAMES.map(async (n) => { try { const k = await get(OUT_KEY(n)); if (k) outlook[n] = JSON.parse(k); } catch {} }));
  res.status(200).json({ ...data, outlook });
}
