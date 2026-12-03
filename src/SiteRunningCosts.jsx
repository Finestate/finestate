import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabaseClient.js";

// Read-only table: the lines and figures are maintained here in code, so changes
// come through Claude rather than being typed into the page. The exceptions are the
// lines marked `live`: Anthropic and Vercel are read from their own cost reports.
const BAR_BG = "#F2C46D"; // same ramp as the Costs table: darkest gold on the title bar

// One table per site, all four in one place. Finestate is filled in, the others only carry their name for now.
// Silx Ops lines, as its own site listed them (DEC 2026). Its real figures were typed in on
// that site and are not readable from here, so they start at 0.00. Anthropic and Vercel are one
// account across all sites and already counted live in the Finestate table, so not again here.
const SILX = [
  { item: "Anthropic – Claude API (counted in the Finestate table for now)", price: "0.00" },
  { item: "Apollo", price: "0.00" },
  { item: "Domain registration – silxops.com", price: "0.00" },
  { item: "GitHub", price: "0.00" },
  { item: "Google Cloud", price: "0.00" },
  { item: "Supabase", price: "0.00" },
  { item: "Vercel – hosting (counted in the Finestate table for now)", price: "0.00" },
];

// One size, one line height across the whole table – same as the Planning page.
const txt = "text-[11px] leading-[15px] text-neutral-900";
const head = "text-[11px] font-bold uppercase leading-[15px] tracking-[0.06em] text-neutral-900";

// Every paid or potentially paid service behind the site, A to Z. Free tiers sit at 0.00.
// `live` names the cost report the figure comes from, this month, across all sites.
// Says Ops lines, as its own site listed them (DEC 2026). Anthropic and Vercel as for Silx.
const SAYS = [
  { item: "Anthropic – Claude API (counted in the Finestate table for now)", price: "0.00" },
  { item: "AssemblyAI", price: "0.00" },
  { item: "CloudMailin", price: "0.00" },
  { item: "Domain name – saysops.com", price: "1.30" },
  { item: "Domain name – says.media (the @says.media emails)", price: "0.00" },
  { item: "Emails – @says.media", price: "0.00" },
  { item: "GitHub", price: "0.00" },
  { item: "Google Workspace", price: "0.00" },
  { item: "Resend", price: "0.00" },
  { item: "RSS.app", price: "19.99" },
  { item: "Supabase", price: "0.00" },
  { item: "Vercel – hosting (counted in the Finestate table for now)", price: "0.00" },
];

// Servefast lines, as its own site listed them (DEC 2026). Anthropic and Vercel as for Silx.
const SERVEFAST = [
  { item: "Anthropic – Claude API (counted in the Finestate table for now)", price: "0.00" },
  { item: "Domain name – servefast.com", price: "0.00" },
  { item: "GitHub", price: "0.00" },
  { item: "Google Fonts", price: "0.00" },
  { item: "RSS feeds (86 public feeds)", price: "0.00" },
  { item: "Upstash Redis (via Vercel Marketplace)", price: "0.00" },
  { item: "Vercel – hosting (counted in the Finestate table for now)", price: "0.00" },
];

const COSTS = [
  { item: "Anthropic – Claude API (this month, all sites on the account)", price: "0.00", live: "anthropic" },
  { item: "Claude – Claude Code plan (building the site)", price: "0.00" },
  { item: "Domain name – finestate.xyz", price: "0.00" },
  { item: "Dropbox – project files", price: "0.00" },
  { item: "Enable Banking – bank connection (Sparkasse balances)", price: "0.00" },
  { item: "Exchange rates – open.er-api.com (live currency rates)", price: "0.00" },
  { item: "GitHub – code repository", price: "0.00" },
  { item: "Supabase – logins and database", price: "0.00" },
  { item: "Vercel – hosting (this month, all sites on the account)", price: "0.00", live: "vercel" },
  { item: "Yahoo Finance – share prices", price: "0.00" },
];

// A live figure: the last one is kept in this browser and shown at once; when it is over
// `maxAge` old (an hour unless given) a fresh one is read quietly behind it and swapped in.
function useLiveCost(name, path, maxAge = 60 * 60 * 1000) {
  const month = new Date().toISOString().slice(0, 7);
  const store = `${name}-cost`;
  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(store) || "null"); } catch { return null; }
  })();
  const usable = saved?.month === month;
  const [usd, setUsd] = useState(usable ? saved.usd : null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (usable && Date.now() - saved.at < maxAge) return;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const r = await fetch(path, { headers: { Authorization: `Bearer ${data?.session?.access_token || ""}` } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Could not read the ${name} costs`);
        setUsd(j.usd);
        try { localStorage.setItem(store, JSON.stringify({ month, at: Date.now(), usd: j.usd })); } catch {}
      } catch (e) {
        setErr(e.message);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [usd, err];
}

const NOTE_ID = "site-costs-note";
const NOTE_DEFAULT = "<p><b>STILL TO CHECK</b></p><p>The lines below are what each site uses in its code. Costs paid outside the code may be missing. Check the last 2 to 3 months of card and bank statements for:</p><ul><li>Domain renewals for every domain, at each registrar (one.com and others)</li><li>Vercel plan and seats (Pro is billed per member)</li><li>Google Workspace seats and any Google Cloud billing</li><li>Claude plan, and Anthropic API top ups</li><li>Dropbox plan, password manager, email inboxes</li><li>Supabase, Upstash, Apollo, AssemblyAI, Resend, CloudMailin, RSS.app paid tiers</li><li>Any free trial that has turned into a paid plan</li></ul><p><br></p><p><b>TO TRACK IT ALL LIVE</b></p><p>Each platform has to be connected with its own billing access, read only and kept server side. Anthropic and Vercel are already connected.</p><ul><li>Still to connect: Supabase, Google (Workspace and Cloud), GitHub, Upstash, Apollo, AssemblyAI, Resend, CloudMailin, RSS.app, Dropbox and the domain registrars</li><li>Platforms with no billing access stay as typed in figures</li></ul>";

// The note box: a gold title strip, then a field to type in. Saved when you click away.
function CostNote() {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    supabase.from("admin_docs").select("data").eq("id", NOTE_ID).maybeSingle().then(({ data }) => {
      if (ref.current) ref.current.innerHTML = data?.data?.html ?? NOTE_DEFAULT;
      setReady(true);
    });
  }, []);
  const save = () => {
    if (!ready || !ref.current) return;
    supabase.from("admin_docs").upsert({ id: NOTE_ID, data: { html: ref.current.innerHTML }, updated_at: new Date().toISOString() }).then(() => {});
  };
  return (
    <div className="w-full min-w-[560px] border border-black bg-white shadow-sm overflow-hidden">
      {/* Reddish, so the note reads apart from the gold cost tables. */}
      <div className="flex h-[21px] items-center border-b border-black bg-[#F3C9BC] pl-2">
        <span className={head}>Notes</span>
      </div>
      <div
        ref={ref}
        style={{ backgroundColor: "#FBEFEC" }}
        contentEditable={ready}
        suppressContentEditableWarning
        onBlur={save}
        className={`cost-note min-h-[21px] px-2 py-1 outline-none ${txt}`}
      />
    </div>
  );
}

export default function SiteRunningCosts() {
  const [anthropic, errA] = useLiveCost("anthropic", "/api/cost?service=anthropic");
  // Vercel bills by the day, so its figure is read once a day.
  const [vercel, errV] = useLiveCost("vercel", "/api/cost?service=vercel", 24 * 60 * 60 * 1000);
  const live = { anthropic, vercel };

  const priceOf = (c) => (c.live ? (live[c.live] ?? 0) : parseFloat(c.price) || 0);

  // One table per site; a site still to be filled in shows just its name.
  const sites = [["finestate.xyz", COSTS], ["silxops.com", SILX], ["saysops.com", SAYS], ["servefast.com", SERVEFAST]];
  return (
    // Narrow windows scroll the table sideways rather than squashing the columns.
    <div className="flex w-full flex-col gap-3 overflow-x-auto">
      {/* A note at the top, typed into freely and saved for every visit. */}
      <CostNote />
      {sites.map(([name, rows]) => (
      <div key={name} className="w-full min-w-[560px] border border-black bg-white shadow-sm overflow-hidden">
        {/* The title bar is just the site name, all the way across. */}
        <div className={`flex h-[21px] items-center pl-2 ${rows.length ? "border-b border-black" : ""}`} style={{ backgroundColor: BAR_BG }}>
          <span className={head}>{name}</span>
        </div>
        {rows.length > 0 && (<>
        <div>
          {rows.map((c, i) => (
            <div key={c.item} className={`flex h-[21px] items-stretch pl-2 ${i === 0 ? "" : "border-t border-black"}`}>
              <span className={`flex flex-1 items-center ${txt}`}>{c.item}</span>
              <div className="flex w-36 shrink-0 items-center justify-end gap-1 border-l border-black pl-2 pr-4">
                <span className={txt}>USD</span>
                <span className={`tabular-nums ${txt}`}>{c.live && live[c.live] == null ? "…" : priceOf(c).toFixed(2)}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="flex h-[21px] items-stretch border-t border-black pl-2">
          <span className={`flex flex-1 items-center ${head}`}>Total monthly cost</span>
          <div className="flex w-36 shrink-0 items-center justify-end gap-1 border-l border-black pl-2 pr-4">
            <span className={`font-bold ${txt}`}>USD</span>
            <span className={`font-bold tabular-nums ${txt}`}>{rows.reduce((sum, c) => sum + priceOf(c), 0).toFixed(2)}</span>
          </div>
        </div>
        </>)}
      </div>
      ))}
      {[errA, errV].filter(Boolean).map((e) => (
        <p key={e} className="text-[11px] font-semibold text-[#C1440E]">{e}</p>
      ))}
    </div>
  );
}
