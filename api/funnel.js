import { requireAdmin } from "./_bank.js";
import events from "./_funnel-events.js";
import read from "./_funnel-read.js";
import summary from "./_funnel-summary.js";
import industry from "./_funnel-industry.js";
import story from "./_funnel-story.js";
import map from "./_funnel-map.js";
import sources from "./_funnel-sources.js";
import etfs from "./_funnel-etfs.js";
import workspace from "./_funnel-workspace.js";
import history from "./_funnel-history.js";
import imap from "./_funnel-imap.js";
import heads from "./_funnel-heads.js";
import aiupd from "./_funnel-aiupd.js";

// Investing: Funnel. One route for all ten of its jobs (?do=events and so on), so the site
// stays within the free plan's twelve server functions. Admin only: several of these spend
// money on the AI, and the rest hold private reading.
export const config = { maxDuration: 60 };

const JOBS = { events, read, summary, industry, story, map, sources, etfs, workspace, history, imap, heads, aiupd };

export default async function handler(req, res) {
  const name = String(req.query.do || "");
  const job = Object.hasOwn(JOBS, name) ? JOBS[name] : null;
  if (!job) { res.status(400).json({ error: "Unknown job" }); return; }
  try {
    if (!(await requireAdmin(req, res))) return;
    res.setHeader("Cache-Control", "private, no-store");
    await job(req, res);
  } catch (e) {
    res.status(500).json({ error: e?.message || "Something went wrong" });
  }
}
