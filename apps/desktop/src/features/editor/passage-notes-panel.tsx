import { isolateHistory } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { useAssistantReady } from "@/features/assistant/assistant-store";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { copper } from "@/lib/copper";
import { fileStem } from "@/lib/paths";
import { MarginNotes } from "./margin-notes";
import {
  installPassages,
  matches,
  type Passage,
  passages,
  replacePassages,
  selectedPassage,
} from "./passage-notes";
import {
  otherNotes,
  passageKey,
  passageMatchesFile,
  pendingAnswer,
  recordAnswer,
  requestReview,
  stillAnnotated,
} from "./passage-review";
import { PhraseVersions } from "./phrase-versions";
import "./passage-notes.css";

interface Props {
  view: EditorView;
  vaultId: string;
  path: string;
  conflict: boolean;
  mode: "list" | "add" | null;
  close: () => void;
  /** Opens the list of all comments. */
  list: () => void;
  openNote?: (path: string) => void;
  makeIssue: (text: string) => Promise<boolean>;
}

export function PassageNotes(props: Props) {
  const [rows, setRows] = useState<Passage[]>([]);
  const [error, setError] = useState("");
  const key = passageKey(props.vaultId, props.path);
  useLayoutEffect(
    () => installPassages(props.view, key, setRows, setError),
    [props.view, key],
  );
  const comments = rows.filter((row) => !row.versions);
  return (
    <>
      <MarginNotes view={props.view} rows={comments} onList={props.list} />
      <PhraseVersions view={props.view} />
      {props.mode ? <Review {...props} rows={comments} error={error} /> : null}
    </>
  );
}

function Review({
  view,
  path,
  vaultId,
  openNote,
  conflict,
  mode,
  close,
  makeIssue,
  rows,
  error,
}: Props & { rows: Passage[]; error: string }) {
  const ready = useAssistantReady();
  const [draft, setDraft] = useState(() =>
    mode === "add" ? selectedPassage(view) : null,
  );
  const openingNote = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const key = passageKey(vaultId, path);
  const [, refresh] = useReducer((value: number) => value + 1, 0);
  const [{ others, warning }] = useState(() => {
    try {
      return openNote ? otherNotes(vaultId, path) : { others: [], warning: "" };
    } catch {
      return {
        others: [],
        warning: "Couldn’t list annotations on this device.",
      };
    }
  });
  const [selected, setSelected] = useState([path]);
  const notes = [{ path, key, rows }, ...others];
  function answer(key: string, row: Passage, replacement: string) {
    recordAnswer(key, row, replacement);
    refresh();
  }
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<string | null>(null);

  const stop = useCallback(() => {
    const id = request.current;
    request.current = null;
    if (id) void copper.assistant.cancel(id);
  }, []);
  useEffect(() => stop, [stop]);
  useEffect(() => {
    if (draft?.id) input.current?.focus();
  }, [draft?.id]);

  function save(next: Passage[]) {
    const phrases = view.state.field(passages).filter((row) => row.versions);
    view.dispatch({ effects: replacePassages.of([...next, ...phrases]) });
  }
  function remove(id: string) {
    const current = view.state.field(passages);
    const removed = current.find((row) => row.id === id);
    if (removed) answer(key, removed, "");
    save(current.filter((row) => row.id !== id && !row.versions));
  }
  const queued = notes
    .filter((note) => selected.includes(note.path))
    .map((note) => ({
      ...note,
      rows: note.rows.filter(
        (row) => row.from >= 0 && !pendingAnswer(note.key, row),
      ),
    }));
  const count = queued.reduce((total, note) => total + note.rows.length, 0);

  async function review() {
    setMessage("");
    setBusy(true);
    let active: string | null = null;
    try {
      for (const note of queued) {
        for (const row of note.rows) {
          const id = crypto.randomUUID();
          active = id;
          request.current = id;
          const valid =
            note.path === path
              ? view.state.field(passages).includes(row) &&
                matches(view.state.doc, row)
              : await passageMatchesFile(vaultId, note.path, row);
          if (request.current !== id) return;
          if (!valid || !stillAnnotated(note.key, row)) {
            setMessage(
              `Some passages changed in ${note.path}. They were skipped.`,
            );
            continue;
          }
          const result = await copper.assistant.run({
            vaultId,
            origin: [note.path],
            requestId: id,
            task: "rewrite",
            instruction: row.instruction,
            sources: [
              { title: fileStem(note.path), path: "", text: row.quote },
            ],
          });
          if (request.current !== id) return;
          const replacement = result.text.trim();
          if (!replacement) throw new Error("The answer was empty.");
          answer(note.key, row, replacement);
        }
      }
    } catch (cause) {
      if (request.current !== active) return;
      setMessage(
        cause instanceof Error
          ? cause.message
          : "Couldn’t review the annotations.",
      );
    }
    request.current = null;
    setBusy(false);
  }

  function accept(row: Passage, replacement: string) {
    if (
      conflict ||
      view.state.readOnly ||
      !view.state.field(passages).includes(row) ||
      !matches(view.state.doc, row)
    ) {
      setMessage(
        "The passage changed or the note is locked. No changes applied.",
      );
      return;
    }
    view.dispatch({
      changes: {
        from: row.from,
        to: row.from + row.quote.length,
        insert: replacement,
      },
      annotations: isolateHistory.of("full"),
      userEvent: "input.rewrite",
    });
    remove(row.id);
  }

  async function convert(row: Passage) {
    setBusy(true);
    const created = await makeIssue(
      `${row.instruction.trim()}\n\n${row.quote.replace(/^/gm, "> ")}\n\nSource: ${path}`,
    );
    if (created && view.state.field(passages, false)?.includes(row))
      remove(row.id);
    if (!created)
      setMessage(
        "Couldn’t create an issue. Check the annotation and try again.",
      );
    setBusy(false);
  }

  const locked = busy || Boolean(error);

  return (
    <SettingsDialog
      title="Annotations"
      description={`Kept in this Vault for ${fileStem(path)}. Only accepted suggestions change the note.`}
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onReturnFocus={() => {
        if (!openingNote.current) view.focus();
      }}
      initialFocusRef={input}
    >
      <div className="copper-passages">
        {error || message ? <div role="alert">{error || message}</div> : null}
        {draft ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (locked || !draft.instruction.trim()) return;
              const current = rows.find((row) => row.id === draft.id);
              const anchor = current ?? draft;
              const row = {
                ...anchor,
                from: matches(view.state.doc, anchor) ? anchor.from : -1,
                instruction: draft.instruction.trim(),
              };
              save([row, ...rows.filter((other) => other.id !== row.id)]);
              answer(key, row, "");
              setDraft(null);
            }}
          >
            <blockquote>{draft.quote}</blockquote>
            <textarea
              ref={input}
              aria-label="Annotation"
              rows={3}
              placeholder="Add a note or rewrite instruction…"
              value={draft.instruction}
              onChange={(event) =>
                setDraft({ ...draft, instruction: event.target.value })
              }
            />
            <div className="copper-settings-actions">
              <SettingsButton onClick={() => setDraft(null)}>
                Cancel
              </SettingsButton>
              <SettingsButton
                type="submit"
                disabled={locked || !draft.instruction.trim()}
              >
                Save
              </SettingsButton>
            </div>
          </form>
        ) : (
          <>
            {warning && <p role="alert">{warning}</p>}
            {!rows.length ? (
              <p>
                Select a passage and choose Annotate selection from the context
                menu.
              </p>
            ) : null}
            {(rows.length || others.length) && ready ? (
              <div>
                <p>
                  Send the note title, marked passages and their annotations to
                  your AI provider.
                </p>
                {others.length > 0 ? (
                  <fieldset disabled={locked}>
                    <legend>Include notes</legend>
                    {notes.map((note) => (
                      <label key={note.key}>
                        <input
                          type="checkbox"
                          checked={selected.includes(note.path)}
                          onChange={(event) =>
                            setSelected(
                              event.target.checked
                                ? [...selected, note.path]
                                : selected.filter((item) => item !== note.path),
                            )
                          }
                        />
                        {note.path} ({note.rows.length})
                      </label>
                    ))}
                  </fieldset>
                ) : null}
                {request.current ? (
                  <SettingsButton
                    onClick={() => {
                      stop();
                      setBusy(false);
                    }}
                  >
                    Stop review
                  </SettingsButton>
                ) : (
                  <SettingsButton disabled={locked || !count} onClick={review}>
                    Review with AI ({count})
                  </SettingsButton>
                )}
              </div>
            ) : null}
            {others.map((note) => {
              const pending = note.rows.filter((row) =>
                pendingAnswer(note.key, row),
              );
              if (!pending.length) return null;
              return (
                <article key={note.key}>
                  <p>{note.path}</p>
                  {pending.map((row) => (
                    <div key={row.id}>
                      <p>{row.instruction}</p>
                      <del>{row.quote}</del>
                      <ins>{pendingAnswer(note.key, row)}</ins>
                      <div className="copper-settings-actions">
                        <SettingsButton
                          disabled={busy}
                          onClick={() => answer(note.key, row, "")}
                        >
                          Reject
                        </SettingsButton>
                        <SettingsButton
                          disabled={busy}
                          onClick={() => {
                            openingNote.current = true;
                            requestReview(vaultId, note.path);
                            close();
                            openNote?.(note.path);
                          }}
                        >
                          Open to review
                        </SettingsButton>
                      </div>
                    </div>
                  ))}
                </article>
              );
            })}
            {rows.map((row) => {
              const replacement = pendingAnswer(key, row);
              const stale = !matches(view.state.doc, row);
              return (
                <article key={row.id}>
                  <p>{row.instruction}</p>
                  {replacement ? (
                    <>
                      <del>{row.quote}</del>
                      <ins>{replacement}</ins>
                    </>
                  ) : (
                    <blockquote>{row.quote}</blockquote>
                  )}
                  {stale ? (
                    <p role="alert">
                      The marked passage changed. This annotation can no longer
                      be applied.
                    </p>
                  ) : null}
                  <div className="copper-settings-actions">
                    {replacement ? (
                      <>
                        <SettingsButton
                          disabled={locked || stale}
                          onClick={() => accept(row, replacement)}
                        >
                          Accept
                        </SettingsButton>
                        <SettingsButton
                          disabled={busy}
                          onClick={() => answer(key, row, "")}
                        >
                          Reject
                        </SettingsButton>
                      </>
                    ) : (
                      <>
                        <SettingsButton
                          disabled={locked}
                          onClick={() => setDraft(row)}
                        >
                          Edit
                        </SettingsButton>
                        <SettingsButton
                          disabled={locked}
                          onClick={() => convert(row)}
                        >
                          Create task
                        </SettingsButton>
                        <SettingsButton
                          disabled={locked}
                          onClick={() => remove(row.id)}
                        >
                          Remove
                        </SettingsButton>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </>
        )}
      </div>
    </SettingsDialog>
  );
}
