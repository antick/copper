import type { EditorView } from "@codemirror/view";
import { LoaderCircle, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAssistantRun } from "@/features/assistant/use-assistant-run";
import {
  endRewrite,
  type Rewrite,
  showProposal,
} from "@/features/editor/extensions/rewrite";
import { copper } from "@/lib/copper";
import type { AssistantResult } from "../../../shared/assistant";

const LANGUAGES = [
  "English",
  "German",
  "French",
  "Spanish",
  "Italian",
  "Portuguese",
  "Dutch",
  "Polish",
  "Hindi",
  "Japanese",
  "Korean",
  "Chinese",
];

/** What the slider asks for. */
export const shortenTo = (percent: number) =>
  `Shorten it to about ${percent} percent of its length. Keep the most important points${percent <= 30 ? " only" : " and the order"}.`;

const PRESETS = [
  { label: "Shorter", instruction: "Make it shorter and keep the meaning." },
  { label: "Clearer", instruction: "Make it clearer and easier to read." },
  {
    label: "Friendlier",
    instruction: "Make the tone warmer and friendlier. Keep the content.",
  },
  {
    label: "More formal",
    instruction: "Make the tone more formal and precise. Keep the content.",
  },
  {
    label: "As a list",
    instruction: "Turn it into a clear bullet list. Keep every point.",
  },
  {
    label: "Fix spelling and grammar",
    instruction: "Fix spelling, grammar and punctuation. Change nothing else.",
  },
];

/** Asks for a new version of a passage and shows it in place. */
export function RewriteCard({
  view,
  rewrite,
  title,
  vaultId,
  path,
}: {
  view: EditorView;
  rewrite: Rewrite;
  title: string;
  vaultId: string;
  path: string;
}) {
  const [length, setLength] = useState(50);
  const [instruction, setInstruction] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const accept = useRef<HTMLButtonElement>(null);
  const run = useAssistantRun<AssistantResult>();
  const proposal = run.status === "done" ? run.text.trim() : "";

  useEffect(() => {
    // The editor adds the card to the page after this first draw.
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    showProposal(view, Boolean(proposal));
    if (proposal) accept.current?.focus();
  }, [proposal, view]);

  function ask(text: string) {
    if (!text.trim()) return;
    setInstruction(text);
    void run.start((requestId) =>
      copper.assistant.run({
        vaultId,
        origin: [path],
        requestId,
        task: "rewrite",
        instruction: text.trim(),
        sources: [{ title, path: "", text: rewrite.original }],
      }),
    );
  }
  const close = () => {
    run.cancel();
    endRewrite(view);
  };

  return createPortal(
    <section
      className="copper-rewrite"
      aria-label="Rewrite with AI"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      {run.text ? (
        <div className="copper-rewrite-new" aria-live="polite">
          {run.text.trim()}
        </div>
      ) : null}
      <div className="copper-rewrite-controls">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            ask(instruction);
          }}
        >
          <Sparkles size={15} strokeWidth={1.75} aria-hidden />
          <input
            ref={input}
            aria-label="How should the text change?"
            placeholder="How should the text change?"
            value={instruction}
            disabled={run.status === "running"}
            onChange={(event) => setInstruction(event.target.value)}
          />
        </form>
        {run.status === "error" ? (
          <p role="alert">{run.error}</p>
        ) : run.status === "done" && !proposal ? (
          <p role="alert">The answer was empty. Try again.</p>
        ) : null}
        <div className="copper-rewrite-actions">
          {run.status === "running" ? (
            <>
              <span role="status">
                <LoaderCircle
                  size={14}
                  className="copper-assistant-spinner"
                  aria-hidden
                />
                Writing…
              </span>
              <button
                type="button"
                className="copper-settings-action"
                onClick={run.cancel}
              >
                Stop
              </button>
            </>
          ) : proposal ? (
            <>
              <button
                ref={accept}
                type="button"
                className="copper-settings-action copper-rewrite-primary"
                onClick={() => endRewrite(view, proposal)}
              >
                Accept
              </button>
              <button
                type="button"
                className="copper-settings-action"
                onClick={() => ask(instruction)}
              >
                Try again
              </button>
              <button
                type="button"
                className="copper-settings-action"
                onClick={close}
              >
                Discard
              </button>
              <span>Nothing changes until you accept</span>
            </>
          ) : (
            <>
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="copper-settings-action"
                  onClick={() => ask(preset.instruction)}
                >
                  {preset.label}
                </button>
              ))}
              <span className="copper-rewrite-length">
                <input
                  type="range"
                  min={10}
                  max={90}
                  step={10}
                  value={length}
                  aria-label="Length to shorten to"
                  aria-valuetext={`${length} percent`}
                  onChange={(event) => setLength(Number(event.target.value))}
                />
                <button
                  type="button"
                  className="copper-settings-action"
                  onClick={() => ask(shortenTo(length))}
                >
                  Shorten to {length}%
                </button>
              </span>
              <select
                className="copper-settings-action"
                aria-label="Translate to"
                value=""
                onChange={(event) =>
                  ask(
                    `Translate it to ${event.target.value}. Keep the Markdown and the names.`,
                  )
                }
              >
                <option value="" disabled>
                  Translate to…
                </option>
                {LANGUAGES.map((language) => (
                  <option key={language}>{language}</option>
                ))}
              </select>
              <button
                type="button"
                className="copper-text-button"
                onClick={close}
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </section>,
    rewrite.container,
  );
}
