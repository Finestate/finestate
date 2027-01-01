import { Fragment, useState } from "react";

// AI guides > AI updates: what Claude can do, in three groups, alphabetical inside each.
// A click on a row marks the whole row. Lifted from the old Silx page and corrected.
const SECTION = "#FFE4B3"; // the group bands
const COLUMNS = "#FBF3E4"; // the column-header rows
const PINK = "#F9DCD0"; // the chosen row
const RED = "#C1440E";
const DAY = 86400000;
const midnight = (x) => new Date(x).setHours(0, 0, 0, 0);
// Today, 1 day ago, 9 days ago, from the day the entry was last checked.
const ago = (iso) => {
  const n = Math.round((midnight(new Date()) - midnight(iso + "T00:00:00")) / DAY);
  return n <= 0 ? "Today" : n === 1 ? "1 day ago" : n + " days ago";
};

// `vids` are clips from Anthropic's own channel, each checked by title before linking.
const GROUPS = [
  {
    name: "Things you can use",
    items: [
      {
        id: "artifacts",
        head: "Artifacts",
        updated: "2026-12-22",
        text: "A private page Claude publishes and hands you a link to. Anything meant to be looked at or used – a dashboard, a report, a small tool – becomes a page with its own URL instead of a wall of chat. It starts private to you and you decide who else sees it, and each publish is a version so you can see what changed. This is the quickest route to the external email showcase we parked: a page of its own, no client site needed. Finestate stays the place for anything you edit every day.",
        vids: [["Your tools are now interactive in Claude", "bluAmTHoEow"]],
      },
      {
        id: "apps",
        head: "Claude apps",
        updated: "2026-12-22",
        text: "The chat itself, on the web at claude.ai, as a desktop app for Windows and Mac, and on phones. This is where Projects, Skills, Connectors and Memory live for ordinary work that is not code. What you are using in the Code tab is the same desktop app, a different tab.",
      },
      {
        id: "code",
        head: "Claude Code",
        updated: "2026-12-22",
        text: "The coding agent that builds Finestate. It started as a terminal tool and now runs in the desktop app, in the browser at claude.ai/code, and as extensions for VS Code and JetBrains. It reads the repository, edits files, runs the build, commits, pushes and opens pull requests. It is also the thing you are talking to right now.",
        vids: [["Claude Code in Slack", "XpXImenrSPI"]],
      },
      {
        id: "duet",
        head: "Claude Duet",
        updated: "2026-12-22",
        text: "An always-on agent that works in the background and messages you first rather than waiting to be asked. It connects to your own accounts – email, calendar, Slack – and checks them every few hours rather than constantly. It drafts and prepares, every outward action waits for your approval, and it cannot call or text anyone. Rollout began as a US waitlist for Pro and Max and it is not available in the UK, the EEA or Switzerland, so it is not reachable from here yet.",
      },
      {
        id: "chrome",
        head: "Claude in Chrome",
        updated: "2026-12-22",
        text: "An extension that lets Claude work in your own Chrome, with your own sign-ins already in place, so it reaches anything behind a login that a fresh browser could not. You watch it work in the tab and can take over at any point.",
        vids: [["Let Claude handle work in your browser", "rBJnWMD0Pho"]],
      },
      {
        id: "ship",
        head: "Claude Ship",
        updated: "2026-12-22",
        text: "The GitHub side of Claude Code: it watches a pull request, handles conflicts, fixes failing checks and works through review comments until the branch is merged or closed. You start it yourself with /ship or /steward. Relevant here only once we work in branches rather than pushing straight to main.",
      },
      {
        id: "review",
        head: "Code Review",
        updated: "2026-12-22",
        text: "A reviewer that reads a change for real bugs rather than style. Run /code-review on what has changed, with a level from low to max for how deep it digs, or /code-review ultra for a deep multi-agent review in the cloud. Add --fix to apply what it finds or --comment to post it on a pull request. The save guard and anything touching Supabase writes are where this earns its keep, since a silent write block cost hours once already.",
      },
      {
        id: "cowork",
        head: "Cowork",
        updated: "2026-12-22",
        text: "Anthropic describes it as Claude Code for the rest of your work – the same agent approach applied to tasks that are not code. Newly announced, and worth a look before we build anything here that duplicates it.",
        vids: [["Introducing Cowork: Claude Code for the rest of your work", "UAmKyyZ-b9E"]],
      },
      {
        id: "workspace",
        head: "Google Workspace",
        updated: "2026-12-22",
        text: "Claude working against Gmail, Drive, Docs, Sheets and Calendar with your permission. Each one is granted by you and can be switched off. The obvious Silx use is the reporting pack, where the source data and the output both live in Drive.",
      },
      {
        id: "m365",
        head: "Microsoft 365",
        updated: "2026-12-22",
        text: "The same thing for Outlook, OneDrive, Word, Excel and Teams. Only relevant if a client works in Microsoft rather than Google.",
      },
      {
        id: "api",
        head: "The API",
        updated: "2026-12-22",
        text: "Claude as something your own code calls, rather than something you chat to. This is what every api route on Finestate already uses through ANTHROPIC_API_KEY: the campaign writing, the lead handling, anything where the site itself asks Claude a question. Billed per token, which is why the Anthropic dashboard total keeps climbing whether or not you are sitting here.",
      },
      {
        id: "marketplace",
        head: "The marketplace",
        updated: "2026-12-22",
        text: "A catalogue of connectors and plugins other people have built and published, installable into Claude Code or the apps. Worth checking before building anything ourselves, since someone has usually already done the plumbing.",
      },
    ],
  },
  {
    name: "Inside Claude Code",
    items: [
      {
        id: "sessions",
        head: "Background sessions",
        updated: "2026-12-22",
        text: "A separate piece of work that runs on its own while you carry on here. It gets its own copy of the repository so two jobs never tread on each other, commits to its own branch, and tells you when it is done. You can open it, steer it or stop it from the sidebar. Right for a job that ends in something of its own, wrong for a piece of what we are already doing.",
      },
      {
        id: "browser",
        head: "Browser",
        updated: "2026-12-22",
        text: "A real browser inside the app that I can drive and read, separate from your own Chrome. I use it to check a deployed page, read documentation, or render a layout and look at it before pushing, which is how the last few fixes on this site were checked. It cannot reach finestate.xyz itself, because that sits behind the Supabase sign-in and I do not sign in to your accounts.",
      },
      {
        id: "computer",
        head: "Computer use",
        updated: "2026-12-22",
        text: "Claude seeing your desktop and clicking around in native applications: screenshots, clicks, typing and scrolling. You approve each application before it can be touched, browsers are look-only and terminals cannot be typed into, on purpose. Useful for the odd job that lives in a desktop app rather than a website.",
      },
      {
        id: "hooks",
        head: "Hooks",
        updated: "2026-12-22",
        text: "A rule the tool enforces itself rather than something Claude has to remember. A hook runs a command of yours at a fixed moment – before a tool call, after an edit, when a session starts – and it can block the action outright. This is the only way to get from now on, always do X behaviour that actually holds. The obvious candidate here: run the build before any push, so a broken bundle can never reach Vercel.",
      },
      {
        id: "mcp",
        head: "MCP connectors",
        updated: "2026-12-22",
        text: "A connector hands Claude a set of actions in another system – a mailbox, a drive, a ticket tracker, a database. Each is approved by you and can be switched off, and Claude only sees what the connector exposes. Finestate does this its own way instead: Mailchimp, Apollo and the mailbox go through our own api routes. The difference is that a connector is granted per person, while our routes are built per job.",
        vids: [["Getting started with connectors in Claude.ai", "_jjSS0qGFbI"], ["Why we built and donated the Model Context Protocol", "PLyCki2K0Lg"]],
      },
      {
        id: "memory",
        head: "Memory",
        updated: "2026-12-22",
        text: "Claude keeping what matters between sessions instead of starting cold. Facts worth keeping – how you want things built, what a project is for, which decisions are settled – are written to small files read at the start of each session, and you can see them, change them and delete them. It is why your table standards, the no-grey rule and the project separation rule do not need saying again. If I get something wrong repeatedly, the fix is a memory rather than another reminder.",
      },
      {
        id: "plan",
        head: "Plan mode",
        updated: "2026-12-22",
        text: "Claude works out what it is going to do and shows you, before touching a single file. Press Shift+Tab until the mode line reads plan, or ask for a plan in words. It reads the code, writes the plan and waits, and nothing is edited until you approve it. Use it for anything that crosses several files: it is the cheapest way to stop me building the wrong thing.",
      },
      {
        id: "plugins",
        head: "Plugins and mods",
        updated: "2026-12-22",
        text: "A plugin bundles commands, skills, hooks and agents into one thing you install. A mod goes further and changes the interface itself – a panel beside the chat, a status line, a theme. Both are shareable, so a way of working can be handed to someone else rather than explained.",
      },
      {
        id: "scheduled",
        head: "Scheduled tasks",
        updated: "2026-12-22",
        text: "A Claude session that starts itself on a timetable and reports back. Set one up with /schedule – every weekday morning, once at a set time, whatever the job needs. It runs in the cloud so your machine does not have to be awake, and each run leaves a session you can read. This is what would keep this very page current.",
      },
      {
        id: "skills",
        head: "Skills",
        updated: "2026-12-22",
        text: "A written procedure Claude loads only at the moment the task calls for it. A skill is plain English, not code – your deploy steps, your review checklist, your house style – and it stays out of the way until the work matches it. Where it would pay off here: the writer styleguide, the worksheet build rules, the monthly reporting routine. Written once, followed every time, with no reminding.",
      },
      {
        id: "commands",
        head: "Slash commands",
        updated: "2026-12-22",
        text: "Short typed commands that run a whole routine instead of a sentence of explanation. /code-review reviews what has changed, /simplify cleans it up, /loop repeats something on an interval, /schedule sets up a timetabled job. Type / on its own to see the full list in your session.",
      },
      {
        id: "subagents",
        head: "Subagents",
        updated: "2026-12-22",
        text: "Claude handing a self-contained piece of work to a second Claude and keeping only the answer. Used for reading widely – searching a big codebase, checking several files at once – without filling up the main conversation, and several run at the same time when the pieces do not depend on each other. You see the result, not the rummaging.",
      },
    ],
  },
  {
    name: "How the model works",
    items: [
      {
        id: "context",
        head: "Context",
        updated: "2026-12-22",
        text: "Everything Claude can hold in mind at once: the conversation, the files read, the tool results. Opus 5.6 and Sonnet 5.6 hold a million tokens. When it fills, the older part is summarised rather than lost, which is why a long session keeps working but remembers the early detail less sharply. Starting a fresh session for a fresh job is cheaper and sharper than carrying one forever.",
      },
      {
        id: "effort",
        head: "Effort",
        updated: "2026-12-22",
        text: "How long the model thinks before it answers, set by you rather than guessed. Type /effort and choose low, medium, high or max. On Opus 5.6 and Sonnet 5.6 it now starts at medium. Low for quick edits and questions, high or max for a design decision or a bug nobody can find. Most of what we do here sits at high, and dropping to low on a one-line change saves real money over a month.",
        vids: [["The different levels of how Claude thinks", "rKV5JcALQoQ"]],
      },
      {
        id: "models",
        head: "Models",
        updated: "2026-12-22",
        text: "Four models, picked by how hard the job is rather than by name. Opus 5.6 is the heavyweight at $4 in and $20 out per million tokens, for long reasoning and big codebases. Sonnet 5.6 is the everyday worker at $2 and $10, fast and strong on code. Haiku 5.5 is for volume: sorting, extracting and summarising at scale. Fable 5.2 sits apart, tuned for writing and voice. Type /model to change. Rule of thumb: Haiku to sort, Sonnet to build, Opus to think.",
        vids: [["Introducing Claude Fable 5.1", "ROF2Nv_KjOM"], ["Introducing Claude Opus 4.6", "dPn3GBI8lII"]],
      },
      {
        id: "thinking",
        head: "Thinking",
        updated: "2026-12-22",
        text: "The working-out the model does before it writes an answer. You can see it, which matters when you want to know why a conclusion was reached rather than only what it was. More thinking costs more and takes longer, which is what the effort setting controls.",
        vids: [["Translating Claude's thoughts into language", "j2knrqAzYVY"]],
      },
    ],
  },
];


const cols = "207px 207px minmax(0,1fr)";
const cell = "border-r border-black px-1.5 py-[1px] text-[11px] leading-[15px]";
const head = "border-b border-r border-black px-1.5 py-[1px] text-[11px] font-bold uppercase leading-[15px] text-neutral-900";

export default function AiUpdates() {
  const [pick, setPick] = useState(null);
  return (
    <div className="w-full">
      {GROUPS.map((g) => (
        <Fragment key={g.name}>
          <div className="border-b border-black px-1.5 py-[1px] text-[11px] font-bold uppercase leading-[15px] text-neutral-900" style={{ backgroundColor: SECTION }}>{g.name}</div>
          <div className="grid" style={{ gridTemplateColumns: cols, backgroundColor: COLUMNS }}>
            <span className={head}>Feature</span>
            <span className={head}>Updated</span>
            <span className={head + " border-r-0"}>Details</span>
          </div>
          {g.items.map((x) => {
            const on = pick === x.id;
            return (
              <div
                key={x.id}
                onClick={() => setPick(on ? null : x.id)}
                className="grid cursor-pointer border-b border-black"
                style={{ gridTemplateColumns: cols, backgroundColor: on ? PINK : "#fff", color: on ? RED : "#171717" }}
              >
                <span className={cell + " font-semibold"}>{x.head}</span>
                <span className={cell}>{ago(x.updated)}</span>
                <span className={cell + " border-r-0"}>
                  {x.text}
                  {x.vids && (
                    <> Anthropic's own clips on this: {x.vids.map(([t, v], i) => (
                      <Fragment key={v}>{i ? " and " : ""}<a href={"https://www.youtube.com/watch?v=" + v} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="underline hover:opacity-70">{t}</a></Fragment>
                    ))}.</>
                  )}
                </span>
              </div>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}
