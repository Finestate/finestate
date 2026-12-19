import React, { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import openStory from "./openStory.js";
import { ask } from "./api.js";
import { BAR_BG, INK, LINE, ORANGE } from "./theme.js";
import { sinceLabel } from "./since.js";
import Chain from "./Chain.jsx";

// Two boxes side by side with the list: the article, and the perspective on
// it. The article half costs nothing - the server fetches the page and we set
// the text. The perspective half runs only when its header is pressed.

// Half the sites refuse to be read, so when one does you paste the article in
// yourself. It is kept against that story, so it is there next time and the
// perspective works from it.
function Paste({ item, onSaved }) {
  const [text, setText] = useState("");

  function save(value) {
    if (value.trim().length < 80) return;
    ask("read", { url: item.url, text: value })
      .then((data) => onSaved(data))
      .catch(() => {});
  }

  return (
    <div className="mt-4 pt-3 flex flex-col gap-2" style={{ borderTop: `1px solid ${LINE}` }}>
      <button
        type="button"
        onClick={(e) => openStory(e, item.url)}
        className="self-start flex items-center gap-1.5 px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors hover:bg-[#FFF3D6]"
        style={{ color: ORANGE, border: `1px solid ${ORANGE}` }}
      >
        Open the original <ExternalLink size={12} />
      </button>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          save(e.target.value);
        }}
        className="no-bar w-full h-48 p-2 text-[13px] leading-[1.5] outline-none resize-none"
        style={{ border: `1px solid ${LINE}`, color: INK }}
      />
    </div>
  );
}

export function Article({ item, onClear, onOpenOut = openStory }) {
  const [state, setState] = useState({ loading: true });
  const [brief, setBrief] = useState({ idle: true });
  const top = useRef(null);

  // The article itself is padded. This is the read.
  function summarise() {
    setBrief({ loading: true });
    ask("summary", { url: item.url })
      .then((data) => setBrief(data.summary ? { summary: data.summary } : { failed: true }))
      .catch(() => setBrief({ failed: true }));
  }

  useEffect(() => {
    if (!item?.url) {
      setState({ loading: false });
      return undefined;
    }
    let alive = true;
    setState({ loading: true });
    setBrief({ idle: true });
    top.current?.scrollTo({ top: 0 });

    ask("read", { url: item.url })
      .then((data) => {
        if (!alive) return;
        setState({ loading: false, ...data });
        if (!data.blocked) summarise();
      })
      .catch(() => alive && setState({ loading: false, blocked: true, reason: "That site did not answer" }));

    return () => {
      alive = false;
    };
  }, [item?.id, item?.url]);

  if (!item) {
    return (
      <div className="h-full flex items-center justify-center px-6 text-center">
        <p className="text-[12px] leading-[1.6] opacity-35" style={{ color: INK }}>
          Pick a headline on the left and it opens here
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div
        className="shrink-0 flex items-center gap-2 px-2 h-[21px]"
        style={{ backgroundColor: BAR_BG, borderBottom: `1px solid ${LINE}` }}
      >
        <span className="flex-1" />
        <button
          onClick={(e) => onOpenOut?.(e, item.url)}
          className="flex items-center h-5 hover:opacity-70"
          style={{ color: ORANGE }}
          aria-label="Open the original"
          title="Open the original"
        >
          <ExternalLink size={12} />
        </button>
        <button
          onClick={() => onClear?.()}
          className="flex items-center h-5 text-[10px] font-bold uppercase tracking-[0.09em] hover:opacity-70"
          style={{ color: ORANGE }}
          title="Clear this article"
        >
          Clear
        </button>
      </div>

      <div ref={top} className="no-bar flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-4">
        <h2 className="text-[15px] font-bold leading-[1.3]" style={{ color: INK }}>
          {state.title && state.title.length > item.text.length ? state.title : item.text}
        </h2>
        {item.publishedAt && (
          <p className="mt-1 text-[10.5px] font-bold uppercase tracking-[0.07em]" style={{ color: ORANGE }}>
            {sinceLabel(item.publishedAt)}
            {state.words ? ` · ${state.words.toLocaleString("en-GB")} words` : ""}
          </p>
        )}

        {state.loading ? (
          <p className="mt-6 text-[12px] uppercase tracking-[0.06em] animate-pulse" style={{ color: ORANGE }}>
            Fetching the article
          </p>
        ) : state.blocked ? (
          <Paste
            item={item}
            onSaved={(data) => setState({ loading: false, ...data })}
          />
        ) : (
          <div className="mt-4 pt-3" style={{ borderTop: `1px solid ${LINE}` }}>
            {brief.loading ? (
              <p className="text-[12px] uppercase tracking-[0.06em] animate-pulse" style={{ color: ORANGE }}>
                Reading it for you
              </p>
            ) : brief.summary ? (
              <p className="text-[14px] leading-[1.55] whitespace-pre-line" style={{ color: INK }}>
                {brief.summary}
              </p>
            ) : brief.idle ? (
              <button
                type="button"
                onClick={summarise}
                className="px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] transition-colors hover:bg-[#FFF3D6]"
                style={{ color: ORANGE, border: `1px solid ${ORANGE}` }}
              >
                Read it for me
              </button>
            ) : (
              <p className="text-[14px] leading-[1.55]" style={{ color: INK }}>
                {(state.paragraphs || []).map((p) => p.text).join(" ")}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}


// The same frame for every story, which is the point: the shape is what
// gets learned. The industry profile is built once and reused by every story
// in that industry, so after the first one this is near free. The story
// itself is a thin layer on top: which segment it lands in, where the
// company sits there, and what the event moves.
export function Perspective({ item, frames = [], onFrames }) {
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState("");

  useEffect(() => {
    setBusy("");
  }, [item?.id]);

  function run() {
    if (busy || !item || frames.length) return;
    const master = item.category || "";
    setFailed("");
    setBusy("Drawing the industry");

    ask("industry", { master })
      .then((profile) => {
        if (!profile.segments?.length) throw new Error("The industry came back empty");
        setBusy("Placing the story on it");
        return ask("story", {
          url: item.url,
          title: item.text,
          source: item.source,
          category: master,
          profile,
        })
          .then((story) => {
            setBusy("");
            onFrames?.([{ profile, story }], item.id);
          });
      })
      .catch((error) => {
        setBusy("");
        setFailed(error.message);
      });
  }

  const frame = frames[0];
  const profile = frame?.profile;
  const story = frame?.story;

  return (
    <div className="h-full flex flex-col">
      <button
        type="button"
        onClick={run}
        disabled={!item || Boolean(busy) || Boolean(frame)}
        className="shrink-0 flex items-center justify-center h-[21px] transition-colors enabled:hover:brightness-95 disabled:cursor-default"
        style={{ backgroundColor: BAR_BG, borderBottom: `1px solid ${LINE}` }}
      >
        <span
          className="leading-none font-bold uppercase tracking-[0.12em] text-[10.5px]"
          style={{ color: ORANGE }}
        >
          Perspective
        </span>
      </button>

      <div className="no-bar flex-1 min-h-0 overflow-y-auto px-4 py-3">
        {!item ? null : busy ? (
          <p className="text-[11px] uppercase tracking-[0.06em] animate-pulse" style={{ color: ORANGE }}>
            {busy}
          </p>
        ) : !profile ? (
          failed ? <p className="text-[11px] text-[#B01E2F]">{failed}. Press Perspective to try again.</p> : null
        ) : (
          <>
            {/* The industry, every time, in the same order. */}
            <h3 className="text-[15px] font-bold leading-[1.25]" style={{ color: INK }}>
              {profile.master}
            </h3>
            {profile.size && (
              <p className="mt-0.5 text-[11px] leading-[1.35]" style={{ color: ORANGE }}>
                {profile.size}
              </p>
            )}
            {profile.shape && (
              <p className="mt-2 text-[13px] leading-[1.5]" style={{ color: INK }}>
                {profile.shape}
              </p>
            )}

            <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${LINE}` }}>
              <Chain segments={profile.segments} here={story?.segment} />
            </div>

            {/* Then where this one story lands on it. */}
            {story?.fields?.length ? (
              <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${LINE}` }}>
                <p className="text-[10px] font-bold uppercase tracking-[0.08em]" style={{ color: ORANGE }}>
                  {story.company || item.company || "This story"}
                  {story.segment ? ` · ${story.segment}` : ""}
                </p>
                {story.fields.map((f, i) => (
                  <p key={i} className="mt-1.5 text-[13px] leading-[1.5]" style={{ color: INK }}>
                    {f.text}
                  </p>
                ))}
              </div>
            ) : null}

            {profile.watch && (
              <p className="mt-3 pt-2 text-[11px] leading-[1.4] opacity-55" style={{ color: INK, borderTop: `1px solid ${LINE}` }}>
                {profile.watch}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
