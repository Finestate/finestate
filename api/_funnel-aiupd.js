import Anthropic from "@anthropic-ai/sdk";
import { get, set } from "./_kv.js";
import { GROUPS } from "./_ai-updates.js";

// AI guides > AI updates. GET: the table as last refreshed (or the built-in one).
// POST: Claude searches the latest Claude releases and sends back only what needs to
// change; that is merged in and kept. Small answer, so it fits the one-minute limit.

const KEY = "fs:aiupd:v3";

const PROMPT = `You keep a reference table of Claude features current for a non-technical
business owner. You get the table as JSON: groups, each with items {id, head, text, vids}.
Search the web for Anthropic's latest Claude releases and news (models, prices, Claude Code,
apps, connectors, new products) and work out what in the table is now out of date, missing
or gone.

Send back only the changes, as JSON:
{"changes":[{"id":"existing id, or a new short id","group":"exact group name","head":"...","text":"..."}],
 "remove":["ids of features that no longer exist"]}

Rules: "text" is super short, about ten words, plain, no hype. Keep
existing ids when updating. Put a new feature in the group it fits. Only if Anthropic has
launched something big that fits none of the groups, give it a new group name; that
starts a new section, so do this rarely. If nothing needs to
change, send {"changes":[],"remove":[]}. JSON only.`;

const lastJson = (t) => { const m = String(t).match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } };

async function current() {
  try { const k = await get(KEY); if (k) return JSON.parse(k); } catch {}
  return { at: null, groups: GROUPS };
}

export default async function handler(req, res) {
  const now = await current();
  if (req.method !== "POST") { res.status(200).json(now); return; }
  try {
    const client = new Anthropic();
    const slim = now.groups.map((g) => ({ name: g.name, items: g.items.map(({ id, head, text }) => ({ id, head, text })) }));
    const turns = [{ role: "user", content: `Today is ${new Date().toISOString().slice(0, 10)}.\n\n${JSON.stringify(slim)}` }];
    const started = Date.now();
    let msg;
    for (let i = 0; i < 3; i++) {
      msg = await client.messages.create({
        model: "claude-sonnet-5-5", max_tokens: 4000, output_config: { effort: "low" }, system: PROMPT,
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 5 }], messages: turns,
      });
      if (msg.stop_reason !== "pause_turn") break;
      turns.push({ role: "assistant", content: msg.content });
      if (Date.now() - started > 30000) {
        turns.push({ role: "user", content: "Stop searching and give the JSON now from what you have found." });
        msg = await client.messages.create({ model: "claude-sonnet-5-5", max_tokens: 3000, output_config: { effort: "low" }, system: PROMPT, messages: turns });
        break;
      }
    }
    const got = lastJson(msg.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
    if (!got) throw new Error("Claude did not send back an answer");
    const drop = new Set(Array.isArray(got.remove) ? got.remove : []);
    const groups = now.groups.map((g) => ({ ...g, items: g.items.filter((x) => !drop.has(x.id)).map((x) => ({ ...x })) }));
    const today = new Date().toISOString().slice(0, 10);
    for (const c of Array.isArray(got.changes) ? got.changes : []) {
      if (!c?.head || !c?.text) continue;
      let hit = false;
      for (const g of groups) for (const x of g.items) if (x.id === c.id) { x.head = c.head; x.text = c.text; x.updated = today; hit = true; }
      if (!hit) {
        // A group name not in the table starts a new section, at the end.
        let g = groups.find((y) => y.name === c.group);
        if (!g) { g = { name: String(c.group || "Other").trim() || "Other", items: [] }; groups.push(g); }
        g.items.push({ id: c.id || c.head.toLowerCase().replace(/[^a-z0-9]+/g, "-"), head: c.head, text: c.text, updated: today });
      }
    }
    // Alphabetical inside each group, as the table always is.
    for (const g of groups) g.items.sort((a, b) => a.head.localeCompare(b.head));
    // A section left with nothing in it goes.
    for (let i = groups.length - 1; i >= 0; i--) if (!groups[i].items.length) groups.splice(i, 1);
    const out = { at: Date.now(), groups, changed: (got.changes || []).length, removed: drop.size };
    // If it cannot be kept, say so, rather than showing a date that vanishes on the next visit.
    if (!(await set(KEY, JSON.stringify(out)))) throw new Error("The update could not be saved");
    res.status(200).json(out);
  } catch (e) {
    res.status(502).json({ error: e.message || "The refresh did not work" });
  }
}
