/** Questions, ideas, drafts and edits of whole notes. */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  isPdf,
  noteFor,
  type PanelProps,
  RunError,
  Running,
  readNote,
  readSources,
  useWrite,
  WriteButton,
} from "@/features/assistant/assistant-parts";
import {
  appendBlock,
  sourceLinks,
  withoutFrontmatter,
} from "@/features/assistant/note-insertions";
import { useAssistantRun } from "@/features/assistant/use-assistant-run";
import { MarkdownBlock } from "@/features/boards/markdown-block";
import { changeNote } from "@/features/library/change-note";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import { fileName, fileStem } from "@/lib/paths";
import {
  type AssistantResult,
  type AssistantSource,
  resolveCitations,
} from "../../../shared/assistant";
import {
  type TextEdit,
  textEdits,
  withEdgesOf,
} from "../../../shared/text-edits";

const MOST_NOTES = 12;
/** Words that say nothing about the subject of a question. */
const SMALL_WORDS = new Set(
  "a about all an and any are as at be been but by can did do does for from had has have how i if in into is it its just me my of on or our so that the their them then there these they this to was we were what when where which who why will with you your".split(
    " ",
  ),
);

/** The words of a question to look for. */
export const searchWords = (question: string) =>
  [
    ...new Set(
      (
        question.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []
      ).filter((word) => !SMALL_WORDS.has(word)),
    ),
  ].slice(0, 12);

function Answer({
  text,
  sources,
  vaultId,
  path,
  onOpenPath,
}: {
  text: string;
  sources: AssistantSource[];
  vaultId: string;
  path: string;
  onOpenPath: (path: string) => void;
}) {
  return (
    <MarkdownBlock
      className="copper-assistant-answer"
      source={resolveCitations(text, sourceLinks(sources, path))}
      path={path}
      vaultId={vaultId}
      onOpenPath={onOpenPath}
    />
  );
}

/** Answers a question from notes that the user agreed to send. */
export function AskView({
  vaultId,
  path,
  onOpenPath,
  onOpenSettings,
}: PanelProps & { path?: string }) {
  const queryClient = useQueryClient();
  const id = useId();
  const [question, setQuestion] = useState("");
  const [found, setFound] = useState<
    { path: string; title: string; chosen: boolean }[] | null
  >(null);
  const [problem, setProblem] = useState("");
  const run = useAssistantRun<
    AssistantResult & { sources: AssistantSource[]; question: string }
  >();
  const write = useWrite();
  const running = run.status === "running";

  async function find() {
    setProblem("");
    write.reset();
    try {
      const words = searchWords(question);
      const hits = words.length
        ? await copper.search.passages(vaultId, words.join(" "), { any: true })
        : [];
      const notes = new Map<string, string>();
      if (path) notes.set(path, fileStem(path));
      for (const hit of hits) {
        if (notes.size >= MOST_NOTES) break;
        if (!notes.has(hit.path)) notes.set(hit.path, hit.title);
      }
      // A PDF can be too long to send, or a scan without text.
      const chosen = new Set(
        [...notes.keys()]
          .filter((note) => note === path || !isPdf(note))
          .slice(0, 6),
      );
      setFound(
        [...notes].map(([note, title]) => ({
          path: note,
          title: title || fileStem(note),
          chosen: chosen.has(note),
        })),
      );
      if (!notes.size)
        setProblem("No note holds words of this question. Ask it another way.");
    } catch (cause) {
      setProblem(messageOf(cause));
    }
  }

  function ask() {
    const chosen = (found ?? []).filter((note) => note.chosen);
    void run.start(async (requestId, signal) => {
      const sources = (
        await Promise.all(
          chosen.map((note) =>
            readSources(vaultId, note.path).catch((cause: unknown) => {
              throw new Error(`${note.title}: ${messageOf(cause)}`);
            }),
          ),
        )
      ).flat();
      signal.throwIfAborted();
      const result = await copper.assistant.run({
        vaultId,
        origin: chosen.map((note) => note.path),
        requestId,
        task: "ask",
        instruction: question,
        sources,
      });
      return { ...result, sources, question };
    });
  }

  const count = found?.filter((note) => note.chosen).length ?? 0;
  return (
    <>
      <form
        className="copper-assistant-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (question.trim() && !running) void find();
        }}
      >
        <label htmlFor={id}>Your question</label>
        <textarea
          id={id}
          rows={3}
          value={question}
          disabled={running}
          placeholder="What did we decide about the release?"
          onChange={(event) => {
            setQuestion(event.target.value);
            setFound(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
        />
        {found ? null : (
          <button
            type="submit"
            className="copper-settings-action copper-assistant-primary"
            disabled={!question.trim()}
          >
            Find notes
          </button>
        )}
      </form>
      {problem ? <p role="alert">{problem}</p> : null}
      {found?.length && !running && !run.result ? (
        <fieldset className="copper-assistant-notes">
          <legend>Only the notes you choose are sent</legend>
          {found.map((note) => (
            <label key={note.path}>
              <input
                type="checkbox"
                checked={note.chosen}
                onChange={(event) =>
                  setFound(
                    found.map((item) =>
                      item.path === note.path
                        ? { ...item, chosen: event.target.checked }
                        : item,
                    ),
                  )
                }
              />
              <span>
                {note.title}
                <small>{note.path}</small>
              </span>
            </label>
          ))}
          <button
            type="button"
            className="copper-settings-action copper-assistant-primary"
            disabled={!count}
            onClick={ask}
          >
            Ask with {count} {count === 1 ? "note" : "notes"}
          </button>
        </fieldset>
      ) : null}
      {running ? (
        <Running
          label={run.text ? "Writing…" : "Reading…"}
          onCancel={run.cancel}
        />
      ) : null}
      {run.error ? (
        <RunError
          message={run.error}
          code={run.code}
          onRetry={ask}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      {run.text ? (
        <Answer
          text={run.text}
          sources={run.result?.sources ?? []}
          vaultId={vaultId}
          path={path ?? "Answer.md"}
          onOpenPath={onOpenPath}
        />
      ) : null}
      {run.result && path ? (
        <WriteButton
          write={write}
          label="Insert into note"
          onOpenPath={onOpenPath}
          onWrite={async () => {
            const { result } = run;
            if (!result) throw new Error("There is no answer to save.");
            const note = await noteFor(queryClient, vaultId, path);
            const text = resolveCitations(
              result.text,
              sourceLinks(result.sources, note),
            );
            await changeNote(queryClient, vaultId, note, (contents) =>
              appendBlock(contents, `**${result.question.trim()}**\n\n${text}`),
            );
            return note;
          }}
        />
      ) : null}
      {run.result ? (
        <button
          type="button"
          className="copper-text-button"
          onClick={() => {
            setFound(null);
            setQuestion("");
            run.cancel();
            run.reset();
          }}
        >
          Ask another question
        </button>
      ) : null}
    </>
  );
}

/** Shows an answer about one note, which can go into it. */
function NoteTask({
  task,
  label,
  placeholder,
  button,
  needsWish,
  vaultId,
  path,
  onOpenPath,
  onOpenSettings,
}: PanelProps & {
  task: "ideas" | "draft";
  label: string;
  placeholder: string;
  button: string;
  needsWish: boolean;
  path: string;
}) {
  const queryClient = useQueryClient();
  const id = useId();
  const [wish, setWish] = useState("");
  const run = useAssistantRun<
    AssistantResult & { sources: AssistantSource[] }
  >();
  const write = useWrite();
  const running = run.status === "running";
  function start() {
    write.reset();
    void run.start(async (requestId, signal) => {
      const read = await readSources(vaultId, path);
      // A draft can start in an empty note.
      const sources =
        task === "draft"
          ? read.map((source) => ({
              ...source,
              text: source.text.trim() || "(The note is still empty.)",
            }))
          : read;
      signal.throwIfAborted();
      const result = await copper.assistant.run({
        vaultId,
        origin: [path],
        requestId,
        task,
        instruction: wish,
        sources,
      });
      return { ...result, sources };
    });
  }
  return (
    <>
      <form
        className="copper-assistant-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!running && (wish.trim() || !needsWish)) start();
        }}
      >
        <label htmlFor={id}>{label}</label>
        <textarea
          id={id}
          rows={3}
          value={wish}
          disabled={running}
          placeholder={placeholder}
          onChange={(event) => setWish(event.target.value)}
        />
        {running ? null : (
          <button
            type="submit"
            className="copper-settings-action copper-assistant-primary"
            disabled={needsWish && !wish.trim()}
          >
            {run.result ? "Try again" : button}
          </button>
        )}
      </form>
      {running ? (
        <Running
          label={run.text ? "Writing…" : "Reading…"}
          onCancel={run.cancel}
        />
      ) : null}
      {run.error ? (
        <RunError
          message={run.error}
          code={run.code}
          onRetry={start}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      {run.text ? (
        <Answer
          text={run.text}
          sources={run.result?.sources ?? []}
          vaultId={vaultId}
          path={path}
          onOpenPath={onOpenPath}
        />
      ) : null}
      {run.result ? (
        <WriteButton
          write={write}
          label="Insert into note"
          onOpenPath={onOpenPath}
          onWrite={async () => {
            const { result } = run;
            if (!result) throw new Error("There is nothing to save.");
            const note = await noteFor(queryClient, vaultId, path);
            await changeNote(queryClient, vaultId, note, (contents) =>
              appendBlock(
                contents,
                // The note is the only source, so links to it say nothing.
                resolveCitations(result.text, []),
              ),
            );
            return note;
          }}
        />
      ) : null}
    </>
  );
}

export const IdeasView = (props: PanelProps & { path: string }) => (
  <NoteTask
    task="ideas"
    label="What do you want to think about? (optional)"
    placeholder="Risks of the plan"
    button="Find questions and gaps"
    needsWish={false}
    {...props}
  />
);

export const DraftView = (props: PanelProps & { path: string }) => (
  <NoteTask
    task="draft"
    label="What should the text say?"
    placeholder="A short invitation from these points"
    button="Write a draft"
    needsWish
    {...props}
  />
);

const EDITS = [
  [
    "Fix mistakes",
    "Fix spelling, grammar and punctuation. Change nothing else.",
  ],
  ["Make it clearer", "Make sentences clearer and shorter. Keep every point."],
  [
    "Make it shorter",
    "Shorten the text by about a third. Keep the main points.",
  ],
] as const;

interface Proposal extends AssistantResult {
  before: string;
  edits: TextEdit[];
}

/** Changes a whole note, one accepted change at a time. */
export function EditView({
  vaultId,
  path,
  onOpenSettings,
}: PanelProps & { path: string }) {
  const queryClient = useQueryClient();
  const id = useId();
  const [wish, setWish] = useState("");
  const run = useAssistantRun<Proposal>();
  const [decided, setDecided] = useState<
    ReadonlyMap<number, "accepted" | "skipped">
  >(new Map());
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  /** The text that the open changes still fit in. */
  const now = useRef("");
  const running = run.status === "running";
  const result = run.result;
  useEffect(() => {
    if (result) now.current = result.before;
  }, [result]);

  function start(instruction: string) {
    if (!instruction.trim()) return;
    setWish(instruction);
    setDecided(new Map());
    setProblem("");
    void run.start(async (requestId, signal) => {
      const before = withoutFrontmatter(await readNote(vaultId, path));
      signal.throwIfAborted();
      const answer = await copper.assistant.run({
        vaultId,
        origin: [path],
        requestId,
        task: "rewrite",
        instruction: `${instruction.trim()} Return the whole text, with the same line breaks where nothing changes.`,
        sources: [{ title: fileName(path), path: "", text: before }],
      });
      return {
        ...answer,
        before,
        edits: textEdits(before, withEdgesOf(before, answer.text)),
      };
    });
  }

  const open = useMemo(
    () => result?.edits.filter((_, index) => !decided.has(index)) ?? [],
    [result, decided],
  );

  async function accept(chosen: number[]) {
    if (!result || busy) return;
    setBusy(true);
    setProblem("");
    try {
      let next = now.current;
      const taken = [...chosen].sort((a, b) => b - a);
      for (const index of taken) {
        const edit = result.edits[index];
        // Earlier accepted changes moved the text below them.
        const shift = result.edits
          .slice(0, index)
          .reduce(
            (sum, item, at) =>
              decided.get(at) === "accepted"
                ? sum + item.insert.length - (item.to - item.from)
                : sum,
            0,
          );
        next =
          next.slice(0, edit.from + shift) +
          edit.insert +
          next.slice(edit.to + shift);
      }
      const before = now.current;
      await changeNote(queryClient, vaultId, path, (contents) => {
        const body = withoutFrontmatter(contents);
        if (body !== before || !contents.endsWith(body))
          throw new Error(
            "The note changed since this answer. Ask again for new changes.",
          );
        return contents.slice(0, contents.length - body.length) + next;
      });
      now.current = next;
      setDecided(
        (current) =>
          new Map([
            ...current,
            ...chosen.map((index) => [index, "accepted"] as const),
          ]),
      );
    } catch (cause) {
      setProblem(messageOf(cause));
    }
    setBusy(false);
  }

  return (
    <>
      <form
        className="copper-assistant-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!running) start(wish);
        }}
      >
        <label htmlFor={id}>How should the note change?</label>
        <textarea
          id={id}
          rows={2}
          value={wish}
          disabled={running}
          onChange={(event) => setWish(event.target.value)}
        />
        {running ? null : (
          <div className="copper-assistant-actions">
            <button
              type="submit"
              className="copper-settings-action copper-assistant-primary"
              disabled={!wish.trim()}
            >
              Suggest changes
            </button>
            {EDITS.map(([label, instruction]) => (
              <button
                key={label}
                type="button"
                className="copper-settings-action"
                onClick={() => start(instruction)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </form>
      {running ? <Running label="Reading…" onCancel={run.cancel} /> : null}
      {run.error ? (
        <RunError
          message={run.error}
          code={run.code}
          onRetry={() => start(wish)}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      {problem ? <p role="alert">{problem}</p> : null}
      {result ? (
        <div className="copper-assistant-actions" role="status">
          <span>
            {result.edits.length
              ? open.length
                ? `${open.length} of ${result.edits.length} changes left. Nothing changes until you accept.`
                : "All changes are decided."
              : "The model changed nothing."}
          </span>
          {open.length > 1 ? (
            <button
              type="button"
              className="copper-settings-action"
              disabled={busy}
              onClick={() =>
                void accept(
                  result.edits.flatMap((_, index) =>
                    decided.has(index) ? [] : [index],
                  ),
                )
              }
            >
              Accept all
            </button>
          ) : null}
        </div>
      ) : null}
      {result?.edits.map((edit, index) => {
        const state = decided.get(index);
        return state ? null : (
          <article key={edit.from} className="copper-assistant-change">
            {edit.before.trim() || edit.insert.trim() ? null : (
              <p>
                {edit.insert.length > edit.to - edit.from
                  ? "Add empty lines"
                  : "Remove empty lines"}
              </p>
            )}
            {edit.before.trim() ? <del>{edit.before}</del> : null}
            {edit.insert.trim() ? <ins>{edit.insert.trim()}</ins> : null}
            <div className="copper-assistant-actions">
              <button
                type="button"
                className="copper-settings-action copper-assistant-primary"
                disabled={busy}
                onClick={() => void accept([index])}
              >
                Accept
              </button>
              <button
                type="button"
                className="copper-settings-action"
                disabled={busy}
                onClick={() =>
                  setDecided((current) =>
                    new Map(current).set(index, "skipped"),
                  )
                }
              >
                Skip
              </button>
            </div>
          </article>
        );
      })}
    </>
  );
}
