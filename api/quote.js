import { requireAdmin } from "./_bank.js";

// Latest share prices for the holdings on the Assets page, read from Yahoo Finance's
// public chart feed. No key needed; a few minutes' cache keeps it light. Admin only.
export const config = { maxDuration: 20 };

export default async function handler(req, res) {
  // /api/fx comes here too (see vercel.json), so the site stays within twelve server functions.
  if (req.query.fx) return fx(req, res);
  try {
    if (!(await requireAdmin(req, res))) return;
    const symbols = String(req.query.symbols || "")
      .split(",")
      .map((x) => x.trim().toUpperCase())
      .filter((x) => /^[A-Z0-9.\-^=]{1,15}$/.test(x))
      .slice(0, 30);
    const quotes = {};
    await Promise.all(
      symbols.map(async (sym) => {
        try {
          const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=1d`, {
            headers: { "User-Agent": "Mozilla/5.0 (Finestate)" },
          });
          const j = await r.json();
          const m = j?.chart?.result?.[0]?.meta;
          if (m?.regularMarketPrice != null) {
            quotes[sym] = { price: m.regularMarketPrice, currency: m.currency || "USD", at: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : null };
          }
        } catch {
          // A ticker that cannot be read is just left out.
        }
      })
    );
    res.setHeader("Cache-Control", "private, max-age=300");
    res.status(200).json({ quotes });
  } catch (e) {
    res.status(502).json({ error: e.message || "Could not read share prices" });
  }
}

// Today's exchange rates against the euro, for turning income paid in other
// currencies into EUR. The source updates once a day; an hour at the edge keeps the
// page from asking it on every visit.
async function fx(req, res) {
  try {
    const r = await fetch("https://open.er-api.com/v6/latest/EUR");
    const j = await r.json();
    if (!r.ok || j.result !== "success" || !j.rates) throw new Error("No rates");
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=3600");
    // rates.AED is how many dirhams one euro buys.
    res.status(200).json({ updated: j.time_last_update_utc, rates: j.rates });
  } catch {
    res.status(502).json({ error: "Could not fetch exchange rates" });
  }
}
