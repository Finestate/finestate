import Anthropic from "@anthropic-ai/sdk";
import { get, set, ready } from "./_kv.js";

// Investing: Funnel > Industry map. The big global industries side by side: how big each is
// now, how fast it is expected to grow, why, and what that may mean for its stocks (no
// stock picks). Built by Claude with a web search, in four parts of five so each part fits
// the one-minute limit, and kept on the server for a week.

const MODEL = "claude-sonnet-5-5";
const WEEK = 7 * 24 * 3600;
const KEY = (part) => `fs:imap:v2:${part}`;

export const PARTS = [
  ["AI models and agents", "AI chips", "AI data centres", "Quantum computing", "Photonics and optical networking"],
  ["AI cybersecurity", "Humanoid robots", "Robotaxis and autonomous driving", "eVTOL air taxis"],
  ["Drones and defence tech", "Space launch and satellites", "Battery storage", "Small modular reactors", "AI power and grid equipment"],
  ["Rare earths and critical minerals", "Obesity drugs", "Gene and cell therapy", "AI drug discovery", "Brain-computer interfaces"],
];

const SYSTEM = `You keep an investor's map of potential hypergrowth industries up to date.
For each industry you are given, search the web for the latest market-size and
growth estimates, then give back:

- "name": the industry, exactly as given.
- "size": its global size now in US dollars, short, like "$1.2T" or "$640B".
- "year": the year that size is for, like "2026".
- "growth": the expected yearly growth over the next five years as a percent
  range or figure, like "8-10%" or "12%".
- "why": what drives that growth, at most 14 words, plain and concrete.
- "stocks": "Strong", "Moderate" or "Weak": how much stock-market movement the
  growth points to for listed firms in this industry.
- "stocksWhy": at most 14 words on why. No company names, no tickers, no
  advice to buy or sell, no price targets.

Use the most recent figures you find, and keep sizes consistent across
industries (whole industry revenue, not a niche). Plain words, no hype. Never include crypto, bitcoin, stablecoins or digital assets.

Return JSON only, nothing else:
{"rows":[{"name":"...","size":"$1.2T","year":"2026","growth":"8-10%","why":"...","stocks":"Strong","stocksWhy":"..."}]}`;

function lastJson(text) {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
}

async function build(part) {
  const client = new Anthropic();
  const turns = [{ role: "user", content: `Today is ${new Date().toISOString().slice(0, 10)}.\n\nThe industries:\n${PARTS[part].join("\n")}` }];
  const started = Date.now();
  let msg;
  for (let i = 0; i < 3; i++) {
    msg = await client.messages.create({
      model: MODEL,
      max_tokens: 3000,
      output_config: { effort: "low" },
      system: SYSTEM,
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 3 }],
      messages: turns,
    });
    if (msg.stop_reason !== "pause_turn" || Date.now() - started > 40000) break;
    turns.push({ role: "assistant", content: msg.content });
  }
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const got = lastJson(text);
  const rows = Array.isArray(got?.rows) ? got.rows.filter((r) => r && r.name) : [];
  if (!rows.length) throw new Error("No industries came back");
  return { part, at: Date.now(), rows };
}

export default async function handler(req, res) {
  // GET: every part already kept. POST {part}: build that part now.
  if (req.method !== "POST") {
    // All four read at once.
    const parts = await Promise.all(PARTS.map(async (_, p) => {
      try { const kept = await get(KEY(p)); return kept ? JSON.parse(kept) : { part: p, at: 0, rows: [] }; }
      catch { return { part: p, at: 0, rows: [] }; }
    }));
    res.status(200).json({ parts, stored: ready });
    return;
  }
  const part = Number(req.body?.part);
  if (!Number.isInteger(part) || part < 0 || part >= PARTS.length) { res.status(400).json({ error: "Unknown part" }); return; }
  if (!process.env.ANTHROPIC_API_KEY) { res.status(500).json({ error: "The Anthropic key is not set on this project" }); return; }
  try {
    const out = await build(part);
    try { await set(KEY(part), JSON.stringify(out), WEEK * 2); } catch {}
    res.status(200).json(out);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) { res.status(429).json({ error: "Claude is busy right now. Try again in a moment." }); return; }
    res.status(502).json({ error: e.message || "Claude could not build this part" });
  }
}
