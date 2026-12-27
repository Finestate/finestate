import { get, set } from "./_kv.js";

// Investing: Funnel > Map. Industries ranked on real numbers only: the yearly return of each
// industry's main ETF over the last ten years (and five), read from Yahoo Finance's public
// monthly prices, dividends included. No AI, no estimates. Kept on the server for a day.

const KEY = "fs:imap:v3";
const DAY = 24 * 3600;

// One ETF per industry: the oldest, most widely held one, so it has the full ten years.
// Established industries only, nothing speculative, nothing crypto.
export const INDUSTRIES = [
  ["Agriculture", "MOO"],
  ["Airlines", "JETS"],
  ["Artificial intelligence", "AIQ"],
  ["Autonomous and EV", "DRIV"],
  ["Banks", "KBE"],
  ["Biotech", "IBB"],
  ["Cloud computing", "SKYY"],
  ["Clean energy", "ICLN"],
  ["Consumer discretionary", "XLY"],
  ["Consumer staples", "XLP"],
  ["Copper mining", "COPX"],
  ["Cybersecurity", "CIBR"],
  ["Data centres", "SRVR"],
  ["Defence and aerospace", "PPA"],
  ["E-commerce", "IBUY"],
  ["Fintech and payments", "IPAY"],
  ["Gold mining", "GDX"],
  ["Healthcare", "XLV"],
  ["Homebuilders", "ITB"],
  ["Infrastructure", "PAVE"],
  ["Insurance", "KIE"],
  ["Internet", "FDN"],
  ["Lithium and batteries", "LIT"],
  ["Medical devices", "IHI"],
  ["Metals and mining", "XME"],
  ["Nuclear and uranium", "URA"],
  ["Oil and gas", "XLE"],
  ["Power grid", "GRID"],
  ["Real estate", "XLRE"],
  ["Robotics and automation", "ROBO"],
  ["Semiconductors", "SMH"],
  ["Software", "IGV"],
  ["Solar", "TAN"],
  ["Space", "UFO"],
  ["Telecom", "IYZ"],
  ["Transport", "IYT"],
  ["Utilities", "XLU"],
  ["Water", "PHO"],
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

async function build() {
  const rows = await Promise.all(
    INDUSTRIES.map(async ([name, etf]) => {
      try { const h = await history(etf); return h ? { name, etf, ...h } : null; } catch { return null; }
    })
  );
  let spy = null;
  try { spy = await history("SPY"); } catch {}
  return { at: Date.now(), rows: rows.filter(Boolean), spy };
}

export default async function handler(req, res) {
  // GET: the kept table, built first if there is none or it is a day old. POST: rebuild now.
  if (req.method !== "POST") {
    try {
      const kept = await get(KEY);
      if (kept) { const d = JSON.parse(kept); if (Date.now() - d.at < DAY * 1000) { res.status(200).json(d); return; } }
    } catch {}
  }
  const out = await build();
  if (!out.rows.length) { res.status(502).json({ error: "Yahoo Finance did not answer. Try again in a moment." }); return; }
  try { await set(KEY, JSON.stringify(out), DAY * 7); } catch {}
  res.status(200).json(out);
}
