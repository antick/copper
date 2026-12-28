import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Sparkles, Undo2, X } from "lucide-react";
import {
  type FormEvent,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { CopperEditor } from "@/features/editor/copper-editor";
import { noteFinder } from "@/features/editor/note-finder";
import { useVaultTree } from "@/features/file-tree/queries";
import { withoutHiddenFolders } from "@/features/file-tree/types";
import { useLocalDay } from "@/features/journal/use-local-day";
import { dayLabel } from "@/features/note-todos/todo-groups";
import {
  failed,
  toggleReview,
  useShownReview,
  useTitledNotes,
} from "@/features/review/queries";
import { useReviewQuestion } from "@/features/review/use-review-question";
import { useSettings } from "@/features/settings/settings-provider";
import { vaultKeys } from "@/features/vault/queries";
import { useChangeVaultFile } from "@/features/vault/vault-files";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import { DOCUMENT_NOT_FOUND_CODE } from "../../../shared/document-save";
import { localDay } from "../../../shared/local-day";
import {
  ANSWERS,
  type Answer,
  activeReview,
  answerReview,
  dueNotes,
  intervalLabel,
  NO_REVIEW,
  nextDays,
  type ReviewedNote,
  reviewOf,
  undoAnswer,
} from "../../../shared/note-review";
import { isTaskSourcePath } from "../../../shared/task-paths";
import "./review.css";

const LABELS: Record<Answer, string> = {
  forgot: "Forgot",
  hard: "Hard",
  good: "Good",
  easy: "Easy",
};
/** These use the keys for themselves. */
const TYPING =
  "input,textarea,select,[contenteditable],[role=dialog],[role=menu]";

const count = (notes: number) => `${notes} ${notes === 1 ? "note" : "notes"}`;
const folderOf = (path: string) =>
  path.split("/").slice(0, -1).join(" › ") || "Vault";

/** Notes that come back: the title first, then the note, then an answer. */
export function ReviewPane({
  vaultId,
  onOpen,
}: {
  vaultId: string;
  onOpen: (path: string) => void;
}) {
  const query = useShownReview(vaultId);
  const change = useChangeVaultFile(vaultId, "review");
  const today = localDay(useLocalDay());
  const { notes, loaded } = useTitledNotes(vaultId);
  const [listed, setListed] = useState(false);
  const [answered, setAnswered] = useState(0);
  const [shown, setShown] = useState<string>();
  const [later, setLater] = useState<readonly string[]>([]);
  const [undone, setUndone] = useState<string>();
  const [last, setLast] = useState<{
    before: ReviewedNote;
    after: ReviewedNote;
  }>();
  const busy = useRef(false);

  const data = query.data ?? NO_REVIEW;
  const titles = useMemo(
    () => new Map(notes.map(({ path, title }) => [path, title])),
    [notes],
  );
  const titleOf = (path: string) => titles.get(path) || fileStem(path);
  const due = dueNotes(data, today).filter(({ path }) => !later.includes(path));
  // A note whose answer was taken back comes first again.
  const current = due.find(({ path }) => path === undone) ?? due[0];
  const revealed = current !== undefined && shown === current.path;

  async function answer(value: Answer) {
    if (!current || !revealed || busy.current) return;
    busy.current = true;
    try {
      let stale = false;
      const next = await change((now) => {
        // The answer fits the days on the buttons, not those of a newer file.
        const held = reviewOf(now, current.path);
        stale = held?.due !== current.due || held.days !== current.days;
        return stale ? now : answerReview(now, current.path, value, today);
      });
      if (stale) {
        showNotice({
          text: "This note was answered somewhere else, so nothing changed here.",
        });
        setShown(undefined);
        return;
      }
      const after = reviewOf(next, current.path);
      setLast(after && { before: current, after });
      setAnswered((done) => done + 1);
      setShown(undefined);
      setUndone(undefined);
    } catch (cause) {
      failed(cause);
    } finally {
      busy.current = false;
    }
  }

  async function undo() {
    if (!last || busy.current) return;
    busy.current = true;
    try {
      const next = await change((now) =>
        undoAnswer(now, last.before, last.after),
      );
      setLast(undefined);
      if (reviewOf(next, last.before.path)?.due !== last.before.due) {
        showNotice({ text: "This note changed since, so nothing was undone." });
        return;
      }
      setAnswered((done) => Math.max(0, done - 1));
      setUndone(last.before.path);
      setShown(undefined);
      setListed(false);
    } catch (cause) {
      failed(cause);
    } finally {
      busy.current = false;
    }
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.defaultPrevented || event.repeat || target?.closest(TYPING))
      return;
    const command = event.metaKey || event.ctrlKey;
    if (command && !event.shiftKey && !event.altKey && event.key === "z") {
      if (!last) return;
      event.preventDefault();
      void undo();
      return;
    }
    if (command || event.altKey || listed || !current) return;
    const picked = ANSWERS[Number(event.key) - 1];
    if (revealed && picked) {
      event.preventDefault();
      void answer(picked);
    } else if (
      event.key === " " &&
      !revealed &&
      !target?.closest("button,a,summary")
    ) {
      event.preventDefault();
      setShown(current.path);
    }
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  return (
    <section className="copper-review" aria-label="To review">
      <header className="copper-review-header">
        <h2>To review</h2>
        <span role="status">
          {!listed && current
            ? `${answered + 1} of ${answered + due.length}`
            : ""}
        </span>
        {last ? (
          <Tooltip content="Undo last answer">
            <IconButton label="Undo last answer" onClick={() => void undo()}>
              <Undo2 size={16} strokeWidth={1.75} />
            </IconButton>
          </Tooltip>
        ) : null}
        <fieldset className="copper-view-switch" aria-label="Show">
          {[false, true].map((all) => (
            <button
              key={String(all)}
              type="button"
              aria-pressed={listed === all}
              onClick={() => setListed(all)}
            >
              {all ? "All notes in review" : "Due"}
            </button>
          ))}
        </fieldset>
      </header>
      {query.isPending ? (
        <p className="copper-empty" role="status">
          Loading the review…
        </p>
      ) : query.isError ? (
        <p className="copper-empty" role="alert">
          Couldn’t load the review: {messageOf(query.error)}
        </p>
      ) : listed ? (
        <ReviewList
          vaultId={vaultId}
          today={today}
          reviewed={activeReview(data)}
          titleOf={titleOf}
          onOpen={onOpen}
        />
      ) : current ? (
        <Card
          key={current.path}
          vaultId={vaultId}
          note={current}
          title={titleOf(current.path)}
          titled={loaded}
          revealed={revealed}
          onReveal={() => setShown(current.path)}
          onAnswer={(value) => void answer(value)}
          onOpen={onOpen}
          onLater={() => setLater((paths) => [...paths, current.path])}
        />
      ) : (
        <Finished
          answered={answered}
          next={activeReview(data)
            .map((note) => note.due)
            .filter((day) => day > today)
            .sort()
            .at(0)}
          today={today}
          onAll={() => setListed(true)}
        />
      )}
    </section>
  );
}

function Card({
  vaultId,
  note,
  title,
  titled,
  revealed,
  onReveal,
  onAnswer,
  onOpen,
  onLater,
}: {
  vaultId: string;
  note: ReviewedNote;
  title: string;
  /** Whether the title is the real one, and not the file name for now. */
  titled: boolean;
  revealed: boolean;
  onReveal: () => void;
  onAnswer: (answer: Answer) => void;
  onOpen: (path: string) => void;
  onLater: () => void;
}) {
  const client = useQueryClient();
  const { path } = note;
  const file = useQuery({
    // The colon keeps the key apart from a folder with this name.
    queryKey: [...vaultKeys.notes(vaultId, ":review"), path],
    queryFn: () => copper.files.read(vaultId, path),
    retry: false,
  });
  const gone =
    (file.error as { code?: string } | null)?.code === DOCUMENT_NOT_FOUND_CODE;
  const { question, pending, ask } = useReviewQuestion(
    vaultId,
    path,
    title,
    file.data?.[0],
    titled && !revealed,
  );
  const showButton = useRef<HTMLButtonElement>(null);
  const laterButton = useRef<HTMLButtonElement>(null);
  const answers = useRef<HTMLFieldSetElement>(null);
  // The focus goes with the card, so that the keys work and a screen reader
  // tells about it.
  // Space goes to the next note then, and takes nothing out of review.
  useEffect(() => {
    (gone
      ? laterButton.current
      : revealed
        ? answers.current
        : showButton.current
    )?.focus();
  }, [gone, revealed]);

  if (gone)
    return (
      <div className="copper-review-card">
        <p className="copper-review-place">{folderOf(path)}</p>
        <h3>{title}</h3>
        <p role="alert">There is no file for this note anymore.</p>
        <div className="copper-review-actions">
          <button
            key="remove"
            type="button"
            className="copper-review-show"
            onClick={() => void toggleReview(client, vaultId, path, title)}
          >
            Remove from review
          </button>
          <button ref={laterButton} type="button" onClick={onLater}>
            Not now
          </button>
        </div>
      </div>
    );
  if (!revealed)
    return (
      <div className="copper-review-card">
        <p className="copper-review-place">{folderOf(path)}</p>
        <h3>{title}</h3>
        <p className="copper-review-question" aria-live="polite">
          {question ? (
            <>
              <Sparkles size={14} strokeWidth={1.75} aria-hidden />
              <span>{question}</span>
            </>
          ) : pending ? (
            "Asking AI for a question…"
          ) : ask ? (
            <button type="button" className="copper-text-button" onClick={ask}>
              Ask AI for a question
            </button>
          ) : (
            "What do you remember about it?"
          )}
        </p>
        <div className="copper-review-actions">
          <button
            key="show"
            ref={showButton}
            type="button"
            className="copper-review-show"
            aria-keyshortcuts="Space"
            onClick={onReveal}
          >
            Show the note
          </button>
        </div>
      </div>
    );
  return (
    <>
      <div className="copper-review-note">
        <CopperEditor
          vaultId={vaultId}
          path={path}
          fileKind="markdown"
          reading
          focused={false}
          onEdit={() => onOpen(path)}
          onLink={onOpen}
        />
      </div>
      <fieldset
        ref={answers}
        tabIndex={-1}
        className="copper-review-answers"
        aria-label={`How well did you remember “${title}”?`}
      >
        {ANSWERS.map((answer, at) => (
          <button
            key={answer}
            type="button"
            aria-keyshortcuts={String(at + 1)}
            onClick={() => onAnswer(answer)}
          >
            <span>
              {LABELS[answer]} <kbd aria-hidden>{at + 1}</kbd>
            </span>
            <small>{intervalLabel(nextDays(note.days, answer))}</small>
          </button>
        ))}
      </fieldset>
    </>
  );
}

function Finished({
  answered,
  next,
  today,
  onAll,
}: {
  answered: number;
  next?: string;
  today: string;
  onAll: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (answered) heading.current?.focus();
  }, [answered]);
  return (
    <div className="copper-review-card">
      <h3 ref={heading} tabIndex={-1}>
        {answered ? "Done for today" : "Nothing to review today"}
      </h3>
      <p>
        {answered ? `You went over ${count(answered)}. ` : ""}
        {next
          ? `The next note comes back: ${dayLabel(next, today)}.`
          : "Choose “Add to review” in the menu of a note, and it comes back at growing intervals."}
      </p>
      <div className="copper-review-actions">
        <button type="button" onClick={onAll}>
          All notes in review
        </button>
      </div>
    </div>
  );
}

function ReviewList({
  vaultId,
  today,
  reviewed,
  titleOf,
  onOpen,
}: {
  vaultId: string;
  today: string;
  reviewed: readonly ReviewedNote[];
  titleOf: (path: string) => string;
  onOpen: (path: string) => void;
}) {
  const client = useQueryClient();
  const tree = useVaultTree(vaultId);
  const { hiddenFolders } = useSettings();
  const { notes } = useTitledNotes(vaultId);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const known = new Set(reviewed.map(({ path }) => path));
  const others = notes.filter(
    ({ path }) => !known.has(path) && !isTaskSourcePath(path),
  );

  function add(event: FormEvent) {
    event.preventDefault();
    const text = name.trim();
    if (!text) return;
    const path =
      others.find((note) => note.path === text)?.path ??
      others.find(({ title }) => title.toLowerCase() === text.toLowerCase())
        ?.path ??
      noteFinder(
        // A hidden note can be in review, and adding it would take it out.
        tree.data && withoutHiddenFolders(tree.data, hiddenFolders ?? []),
        notes,
      )(text);
    if (!path || known.has(path)) {
      setProblem(
        path
          ? `“${text}” is in review already.`
          : `There is no note called “${text}”.`,
      );
      return;
    }
    setName("");
    setProblem("");
    void toggleReview(client, vaultId, path, titleOf(path));
  }

  return (
    <div className="copper-review-list">
      <form onSubmit={add}>
        <input
          aria-label="Add a note to review"
          placeholder="Add a note"
          list="copper-review-names"
          value={name}
          aria-invalid={Boolean(problem) || undefined}
          onChange={(event) => {
            setName(event.target.value);
            setProblem("");
          }}
        />
        <datalist id="copper-review-names">
          {others.slice(0, 500).map(({ path, title }) => (
            <option key={path} value={path}>
              {title}
            </option>
          ))}
        </datalist>
        <button type="submit" disabled={!name.trim()}>
          Add
        </button>
      </form>
      {problem ? <p role="alert">{problem}</p> : null}
      {reviewed.length ? (
        <ul>
          {[...reviewed]
            .sort((a, b) => a.due.localeCompare(b.due))
            .map(({ path, due }) => (
              <li key={path}>
                <button type="button" onClick={() => onOpen(path)}>
                  <FileText size={14} strokeWidth={1.75} aria-hidden />
                  <span>{titleOf(path)}</span>
                  <small>{folderOf(path)}</small>
                </button>
                <span data-due={due <= today || undefined}>
                  {due <= today ? "Due" : dayLabel(due, today)}
                </span>
                <Tooltip content="Remove from review">
                  <IconButton
                    label={`Remove ${titleOf(path)} from review`}
                    onClick={() =>
                      void toggleReview(client, vaultId, path, titleOf(path))
                    }
                  >
                    <X size={14} strokeWidth={1.75} />
                  </IconButton>
                </Tooltip>
              </li>
            ))}
        </ul>
      ) : (
        <p className="copper-empty">No notes in review yet.</p>
      )}
    </div>
  );
}
