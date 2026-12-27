import { FEEDS } from "./_feeds.js";
import { decode } from "./_text.js";
import { get, set } from "./_kv.js";

// Intelligence analysis, left column: every finance and industry headline from
// the sources list, newest first. Free: feeds only, no model. Kept 15 minutes.

const KEY = "fs:heads:v1";
const KEEP_SECONDS = 15 * 60;
const WINDOW_HOURS = 24;
const MAX_PER_FEED = 15;
const MAX_ITEMS = 400;
// Never anything crypto, and no shopping deals.
const BLOCK = /bitcoin|crypto|stablecoin|ethereum|\bbtc\b|\beth\b|blockchain|digital asset|solana|\bxrp\b|dogecoin|memecoin|\btoken|\% off|is offered in|best deals?\b|on sale\b|coupon/i;

// The finance and industry sources: energy and tech desks, the finance names
// from the reading list, and every finance desk and Google News industry feed.
const PICKED = new Set(["Barron's", "Fast Company", "FT", "Handelsblatt", "MarketWatch", "Seeking Alpha", "Sifted", "Tech Funding News", "The Economist", "The Motley Fool", "TheStreet", "Wired"]);
const from = (name) => FEEDS.findIndex((f) => f.source === name);
const FINANCE = FEEDS.filter((f, i) =>
  (i >= from("Mining.com") && i <= from("TechCrunch")) || i >= from("Atlantic Council") || PICKED.has(f.source));

function strip(v = "") {
  return decode(String(v).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}
function tag(block, names) {
  for (const n of names) {
    const m = new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`, "i").exec(block);
    if (m) return strip(m[1]);
  }
  return "";
}
async function read({ source, url }) {
  try {
    const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Finestate)" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return [];
    const blocks = (await r.text()).match(/<(item|entry)[\s\S]*?<\/(item|entry)>/gi) || [];
    return blocks.slice(0, MAX_PER_FEED).map((b) => {
      let title = tag(b, ["title"]);
      let from = source.startsWith("Google News") ? "" : source;
      // Google News puts the outlet after the last " - ".
      if (!from) { const i = title.lastIndexOf(" - "); if (i > 0) { from = title.slice(i + 3); title = title.slice(0, i); } }
      return {
        title,
        source: from || "Google News",
        link: tag(b, ["link"]) || (/<link[^>]*href="([^"]+)"/i.exec(b) || [])[1] || "",
        at: Date.parse(tag(b, ["pubDate", "published", "updated"])) || 0,
      };
    });
  } catch { return []; }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    try { const kept = await get(KEY); if (kept) { res.status(200).json(JSON.parse(kept)); return; } } catch {}
  }
  const cutoff = Date.now() - WINDOW_HOURS * 3600e3;
  const seen = new Set();
  const items = (await Promise.all(FINANCE.map(read))).flat()
    .filter((x) => x.title && x.link && !BLOCK.test(x.title) && x.title.split(" ").length >= 5 && x.at >= cutoff && x.at <= Date.now() + 3600e3)
    .sort((a, b) => b.at - a.at)
    .filter((x) => { const k = x.title.toLowerCase().replace(/[^a-z0-9 ]/g, "").slice(0, 70); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, MAX_ITEMS);
  const out = { at: Date.now(), items };
  try { await set(KEY, JSON.stringify(out), KEEP_SECONDS); } catch {}
  res.status(200).json(out);
}
