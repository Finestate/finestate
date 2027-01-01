import { Fragment, useState, useEffect } from "react";
import {
  Wallet,
  CreditCard,
  TrendingUp,
  Calculator,
  Target,
  CalendarDays,
  Shield,
  Receipt,
  FileText,
  Leaf,
  KeyRound,
  Users,
  ChevronDown,
  Bookmark,
  Download,
} from "lucide-react";
import Investing from "./Investing.jsx";
import Funnel from "./Funnel.jsx";
import Opportunities from "./Opportunities.jsx";
import Planning from "./Planning.jsx";
import SiteRunningCosts from "./SiteRunningCosts.jsx";
import TaxPlanning from "./TaxPlanning.jsx";
import Integrations from "./Integrations.jsx";
import Logins from "./Logins.jsx";
import Vault, { preloadVault } from "./Vault.jsx";
import LegalDocuments from "./LegalDocuments.jsx";
import Costs from "./Costs.jsx";
import Bookmarks from "./Bookmarks.jsx";
import AiControl from "./AiControl.jsx";
import Assets from "./Assets.jsx";
import Calculations from "./Calculations.jsx";
import HW from "./HW.jsx";
import MiniTimer, { TimerWatcher } from "./MiniTimer.jsx";
import KnowledgeFeeds from "./KnowledgeFeeds.jsx";
import ErrorBoundary from "./ErrorBoundary.jsx";
import Auth from "./Auth.jsx";
import { supabase, supabaseReady } from "./lib/supabaseClient.js";
import infinityImg from "../Website Images/Infinity.webp";
import { ALL_PAGE_IDS } from "./pages.js";
import { NAV } from "./nav.js";

// The sidebar lives in nav.js, so the Users page reads its page list from the same place.

const VIEW_AS_KEY = "finestate.viewAs";

const LEAF_IDS = [
  "home",
  ...NAV.flatMap((s) => (s.children ? s.children.map((c) => c.id) : [s.id])),
];

function readRoute() {
  const h = decodeURIComponent(
    (typeof window !== "undefined" ? window.location.hash : "").replace(/^#\/?/, "")
  ).toLowerCase();
  if (h === "planning") return "admin/planning"; // old bookmark
  return LEAF_IDS.includes(h) ? h : "home";
}

function Sidebar({ route, onGo, allowed }) {
  const isHome = route === "home";
  const [openId, setOpenId] = useState(() => {
    const parent = NAV.find((s) => s.children?.some((c) => c.id === route));
    return parent ? parent.id : null;
  });
  // Opening a section also lands on its first page, so you never sit on the old screen.
  const toggle = (sec) => {
    setOpenId((o) => (o === sec.id ? null : sec.id));
    if (openId !== sec.id) {
      const first = sec.children.find((c) => allowed.includes(c.id));
      if (first) onGo(first.id);
    }
  };
  const can = (id) => allowed.includes(id);

  const sectionCls = (active) =>
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-semibold uppercase tracking-wide cursor-pointer transition-colors " +
    (active
      ? "text-neutral-900"
      : "text-neutral-500 hover:text-neutral-900 hover:bg-black/[0.04]");

  const subCls = (active, locked) =>
    "w-full flex items-center gap-2 pl-12 pr-3 py-1.5 rounded-md text-[12px] uppercase tracking-wide transition-colors " +
    (locked
      ? "text-neutral-300 cursor-not-allowed"
      : active
      ? "text-[#9c7c33] font-semibold bg-[#c2a15a]/10 cursor-pointer"
      : "text-neutral-500 hover:text-neutral-900 hover:bg-black/[0.04] cursor-pointer");

  return (
    <aside
      className={
        // Sits under the top strip, marked off by one slightly stronger rule.
        "fixed top-7 left-0 z-20 flex h-full w-60 flex-col " +
        // The nav keeps its cream on every page, home included.
        "border-r border-black bg-[#FFE9C4]"
      }
    >
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4 pt-2">
        {/* One flat list: no section headers, each page named "Section: Page". */}
        {NAV.flatMap((sec, si) => (sec.children ? sec.children.map((ch, ci) => ({ ...ch, name: `${sec.name}: ${ch.name}`, icon: ch.icon || sec.icon, rule: si > 0 && ci === 0 })) : [{ ...sec, rule: si > 0 }])).map((ch) => {
          const Icon = ch.icon;
          // A page link outside the app follows the admin Users access.
          const locked = !can(ch.href ? "admin/users" : ch.id);
          return (
            <Fragment key={ch.id}>
            {/* A slightly heavier line where a new section starts. */}
            {ch.rule && <div className="my-1 h-[2px] bg-[#BD9553]" />}
            <button
              disabled={locked}
              title={locked ? "No access" : undefined}
              onClick={() => { if (ch.href) { window.open(ch.href, "_blank", "noopener"); return; } onGo(ch.id); }}
              className={
                "w-full flex items-center gap-2 px-2 py-1 rounded-md text-[11px] font-semibold uppercase text-left transition-colors " +
                (locked
                  ? "text-neutral-300 cursor-not-allowed"
                  : route === ch.id
                  ? "text-[#7a5f22] bg-[#c2a15a]/30 cursor-pointer"
                  : "text-black hover:bg-black/[0.06] cursor-pointer")
              }
            >
              {Icon && <Icon size={13} className="shrink-0" />}
              <span className="flex-1 text-left">{ch.name}</span>
            </button>
            </Fragment>
          );
        })}
      </nav>

    </aside>
  );
}

// One click saves all six page backups to Downloads: Bookmarks, Cash flow, Daily, HW,
// Legal and Logins (Logins asks the vault code if this tab has not been unlocked yet).
// Each page is opened unseen just long enough to read its data and save its file.
const BACKUP_PAGES = [Bookmarks, Costs, Planning, HW, LegalDocuments];
function BackupAll() {
  const [run, setRun] = useState(0);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!run) return;
    const t = setTimeout(() => setRun(0), 120000); // never left hanging
    return () => clearTimeout(t);
  }, [run]);
  useEffect(() => { if (run && left <= 0) setRun(0); }, [left, run]);
  const [dones] = useState(() => new Map());
  const doneFor = (i) => { if (!dones.has(i)) { let once = false; dones.set(i, () => { if (!once) { once = true; setLeft((n) => n - 1); } }); } return dones.get(i); };
  const start = () => { if (run) return; dones.clear(); setLeft(BACKUP_PAGES.length + 1); setRun(Date.now()); };
  return (
    <>
      <button onClick={start} title="Download all backups" aria-label="Download all backups" className={`cursor-pointer ${run ? "text-[#9c7c33]" : "text-neutral-900 hover:text-[#9c7c33]"}`}>
        <Download size={13} strokeWidth={2.5} />
      </button>
      {run > 0 && (
        <>
          <div className="hidden" key={run}>
            {BACKUP_PAGES.map((P, i) => <P key={i} backupRun={doneFor(i)} />)}
          </div>
          <Vault key={`v${run}`} backupRun={doneFor("v")} />
        </>
      )}
    </>
  );
}

// Top-right: who is signed in, plus the admin's "view as" preview picker.
function TopBar({ email, isRealAdmin, users, viewAs, onViewAs, onSignOut, onGo }) {
  const viewing = viewAs ? users.find((u) => u.id === viewAs) : null;
  const others = users.filter((u) => !u.isMe);

  return (
    // Secondary top strip: its own region above the page, for the account chip,
    // the admin preview picker and later things like alerts.
    <div className="fixed top-0 left-0 right-0 z-30 flex h-7 items-center gap-3 border-b border-black bg-[#FFE9C4] pl-3 pr-6">
      {/* The mark lives far left up here, and it jumps to Planning. */}
      <button onClick={() => onGo("admin/planning")} title="Planning" aria-label="Planning" className="cursor-pointer">
        <img src={infinityImg} alt="FI" className="h-5 w-auto" />
      </button>
      {isRealAdmin && <BackupAll />}
      {/* The timer, up here beside the mark so it shows on every page. */}
      <MiniTimer />
      <div className="flex-1" />
      <div className="group relative flex items-center">
        <button className="inline-flex items-center gap-1 text-[11px] text-neutral-500 transition-colors group-hover:text-neutral-800">
          {email}
          <ChevronDown size={12} />
        </button>
        <div className="absolute right-0 top-full z-30 hidden pt-1 group-hover:block">
          {/* Solid page beige behind the words, framed like every table on the site. */}
          <div className="flex min-w-[220px] flex-col items-stretch border border-black bg-[#FFE9C4] py-1 text-right shadow-sm">
            <button
              onClick={onSignOut}
              className="px-3 py-0.5 text-right text-[11px] text-neutral-600 transition-colors hover:text-neutral-900"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>

      {isRealAdmin && (
        <div className="group relative flex items-center">
          {/* Same plain chip as the email: no frame, same size and level. */}
          <button
            className={
              "inline-flex items-center gap-1 text-[11px] transition-colors " +
              (viewing ? "text-[#C1440E]" : "text-neutral-500 group-hover:text-neutral-800")
            }
          >
            {viewing ? `Viewing as ${viewing.email}` : "View as"}
            <ChevronDown size={12} />
          </button>
          <div className="absolute right-0 top-full z-30 hidden pt-1 group-hover:block">
            {/* Exactly the Sign out styling: same size, no underline, nothing else. */}
            <div className="flex max-h-72 min-w-[220px] flex-col items-stretch overflow-y-auto whitespace-nowrap border border-black bg-[#FFE9C4] py-1 text-right shadow-sm">
              {/* Bold marks whose view you are in right now. */}
              <button
                onClick={() => onViewAs(null)}
                className={`px-3 py-0.5 text-right text-[11px] no-underline transition-colors ${!viewAs ? "font-semibold text-neutral-900" : "text-neutral-600 hover:text-neutral-900"}`}
              >
                Me (Admin)
              </button>
              {others.map((u) => (
                <button
                  key={u.id}
                  onClick={() => onViewAs(u.id)}
                  className={`px-3 py-0.5 text-right text-[11px] no-underline transition-colors ${viewAs === u.id ? "font-semibold text-neutral-900" : "text-neutral-600 hover:text-neutral-900"}`}
                >
                  {u.email}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Notice({ title, body, onSignOut }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FBF5E9] px-4">
      <div className="w-full max-w-sm rounded-xl border border-black/10 bg-white p-6 text-center shadow-sm">
        <div className="mb-3 text-[13px] font-black uppercase tracking-[0.15em] text-[#9c7c33]">Finestate</div>
        <p className="text-sm font-semibold text-neutral-800">{title}</p>
        <p className="mt-1 text-[12px] text-neutral-500">{body}</p>
        {onSignOut && (
          <button onClick={onSignOut} className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-[#9c7c33] underline underline-offset-2 hover:opacity-70">
            Sign out
          </button>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState(readRoute);
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileReady, setProfileReady] = useState(false);
  const [allUsers, setAllUsers] = useState([]);
  // Admin preview: null means "me", otherwise the id of the person whose view to show.
  const [viewAs, setViewAs] = useState(() => { try { return localStorage.getItem(VIEW_AS_KEY) || null; } catch { return null; } });

  useEffect(() => {
    try { if (viewAs) localStorage.setItem(VIEW_AS_KEY, viewAs); else localStorage.removeItem(VIEW_AS_KEY); } catch {}
  }, [viewAs]);

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!supabaseReady) { setAuthReady(true); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // The signed-in person's own row: role, status and the pages they may open. Read
  // again only when the person changes: the login renews itself about hourly, and
  // treating that as a new sign-in blanked and rebuilt the whole page, which looked
  // like the site refreshing by itself.
  const userId = session?.user?.id || null;
  useEffect(() => {
    if (!supabaseReady || !userId) { setProfile(null); setProfileReady(!userId); return; }
    setProfileReady(false);
    supabase
      .from("profiles")
      .select("id, email, full_name, role, status, access")
      .eq("id", userId)
      .single()
      .then(({ data }) => { setProfile(data || null); setProfileReady(true); });
  }, [userId]);

  // Everyone else, for the admin's "view as" list. RLS returns only this row for members.
  useEffect(() => {
    if (!profile || profile.role !== "admin") { setAllUsers([]); return; }
    supabase
      .from("profiles")
      .select("id, email, full_name, role, status, access")
      .order("created_at", { ascending: true })
      .then(({ data }) => setAllUsers(data || []));
  }, [profile]);

  const go = (r) => {
    setRoute(r);
    if (r === "home") history.replaceState(null, "", window.location.pathname);
    else window.location.hash = r;
  };

  const signOut = () => supabase.auth.signOut();

  if (!supabaseReady) {
    return <Notice title="Not configured yet" body="VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are missing." />;
  }
  if (!authReady) return <div className="min-h-screen bg-[#FBF5E9]" />;
  if (!session) return <Auth />;
  if (!profileReady) return <div className="min-h-screen bg-[#FBF5E9]" />;
  if (!profile) {
    return <Notice title="No profile found" body="Your account exists but has no profile row yet." onSignOut={signOut} />;
  }
  if (profile.status !== "active") {
    return (
      <Notice
        title={profile.status === "blocked" ? "Access blocked" : "Waiting for approval"}
        body={profile.status === "blocked" ? "Ask the admin to restore your access." : "An admin has to approve your account before you can sign in."}
        onSignOut={signOut}
      />
    );
  }

  const realIsAdmin = profile.role === "admin";
  // While previewing, every access decision uses the other person's row instead of mine.
  const viewed = realIsAdmin && viewAs ? allUsers.find((u) => u.id === viewAs) : null;
  const eff = viewed || profile;
  const isAdmin = eff.role === "admin";
  // The Logins vault loads in the background as soon as an admin is signed in.
  if (realIsAdmin) preloadVault().catch(() => {});
  const allowed = isAdmin ? ALL_PAGE_IDS : eff.access || [];
  const canSee = (id) => id === "home" || allowed.includes(id);

  return (
    <div className="relative min-h-screen bg-[#FBF5E9]">
      {/* The Daily timer keeps time and chimes on any page. */}
      <TimerWatcher />
      <Sidebar route={route} onGo={go} allowed={allowed} />
      <TopBar
        onGo={go}
        email={eff.email}
        isRealAdmin={realIsAdmin}
        users={allUsers.map((u) => ({ ...u, isMe: u.id === profile.id }))}
        viewAs={viewAs}
        onViewAs={setViewAs}
        onSignOut={signOut}
      />

      <main className="relative z-10 min-h-screen pl-[17rem] pr-8 pb-8 pt-10">
        {!canSee(route) ? (
          <p className="text-[12px] font-semibold uppercase tracking-wide text-neutral-400">
            You do not have access to this page.
          </p>
        ) : (
          <ErrorBoundary routeKey={route}>
            {route === "admin/planning" && <Planning />}
            {route === "bookmarks" && <Bookmarks />}
            {route === "admin/ai-control" && isAdmin && <AiControl />}
            {route === "assets/snapshot" && <Assets />}
            {/* Estate: empty for now. */}
            {route === "assets/estate" && <div />}
            {route === "admin/legal-documents" && <LegalDocuments />}
            {route === "costs/monthly" && <Costs />}
            {route === "hw" && <HW />}
            {route === "admin/site-running-costs" && <SiteRunningCosts />}
            {route === "tax-planning" && <TaxPlanning />}
            {route === "admin/users" && isAdmin && <Logins myId={profile.id} />}
            {/* Logins: the password vault, admins only. */}
            {route === "admin/logins" && isAdmin && <Vault />}
            {route === "admin/integrations" && <Integrations />}
            {/* Calculations only; the Knowledge table under it is taken off. The old Knowledge link lands here too. */}
            {(route === "investing/calculations" || route === "assets/investing") && (
              <div className="flex flex-col gap-3">
                <Calculations />
              </div>
            )}
            {route === "investing/funnel" && <Funnel />}
            {route === "investing/opportunities" && <Opportunities />}
            {route === "investing/ratios-calcs" && <Investing />}
          </ErrorBoundary>
        )}
      </main>
    </div>
  );
}
