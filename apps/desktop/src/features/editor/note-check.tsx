import type { EditorView } from "@codemirror/view";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { findHeading } from "@/features/editor/extensions/note-headings";
import { OUTLINE_EVENT } from "@/features/editor/outline-event";
import {
  collectSupportedFilePaths,
  type FileTreeNode,
} from "@/features/file-tree/types";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import {
  checkNote,
  fixNote,
  type NoteProblem,
} from "../../../shared/check-note";
import { kindOfName } from "../../../shared/file-kinds";
import { findVaultFile } from "../../../shared/find-vault-file";
import { noteImageCandidates } from "../../../shared/note-image-path";
import { linkTarget } from "../../../shared/vault-links";
import {
  checkWriting,
  type WritingReport,
} from "../../../shared/writing-checks";
import "./note-check.css";

const EVENT = "copper:check-note";
export const requestNoteCheck = (what: "markdown" | "writing" = "markdown") =>
  window.dispatchEvent(new CustomEvent(EVENT, { detail: what }));

/** Lists mistakes in the open note, and corrects them on request. */
export function NoteCheck({
  view,
  vaultId,
  path,
  findNote,
}: {
  view: EditorView;
  vaultId: string;
  path: string;
  /** Vault path of the note that a wiki link names. */
  findNote: (target: string) => Promise<string | null | undefined>;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [problems, setProblems] = useState<NoteProblem[]>();
  const [writing, setWriting] = useState(false);
  const [report, setReport] = useState<WritingReport>();

  const missing = useCallback(
    async (problem: NoteProblem): Promise<boolean> => {
      const { target } = problem;
      if (!target) return true;
      const { kind, name, heading } = target;
      if (!name)
        return Boolean(
          heading &&
            !heading.startsWith("^") &&
            !findHeading(view.state, heading),
        );
      const tree = await queryClient.ensureQueryData<FileTreeNode>({
        queryKey: vaultKeys.tree(vaultId),
        queryFn: () => copper.files.tree(vaultId),
      });
      const files = collectSupportedFilePaths(tree);
      if (kind === "path") {
        const present = new Set(files);
        return !noteImageCandidates(path, linkTarget(name)).some(
          (file) =>
            present.has(file) || files.some((at) => at.startsWith(`${file}/`)),
        );
      }
      // A note can have a name such as "Node.js" too.
      return (
        ((kindOfName(name) ?? "markdown") === "markdown" ||
          !findVaultFile(files, path, name)) &&
        !(await findNote(name))
      );
    },
    [findNote, path, queryClient, vaultId, view],
  );

  useEffect(() => {
    const show = (event: Event) => {
      setWriting((event as CustomEvent<string>).detail === "writing");
      setOpen(true);
    };
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);
  useEffect(() => {
    if (!open) return;
    let live = true;
    let timer = 0;
    const read = async () => {
      if (writing) {
        const next = checkWriting(view.state.doc.toString());
        setReport(next);
        setProblems(next.hints);
        return;
      }
      const found = checkNote(view.state.doc.toString());
      const kept = await Promise.all(
        found.map((problem) => missing(problem).catch(() => false)),
      );
      if (live) setProblems(found.filter((_, index) => kept[index]));
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void read(), 400);
    };
    void read();
    view.dom.addEventListener(OUTLINE_EVENT, later);
    return () => {
      live = false;
      window.clearTimeout(timer);
      view.dom.removeEventListener(OUTLINE_EVENT, later);
    };
  }, [open, view, missing, writing]);

  if (!open) return null;
  const change = (chosen: readonly NoteProblem[]) => {
    const text = view.state.doc.toString();
    const fixed = chosen.filter(({ fix }) => fix !== undefined);
    if (view.state.readOnly || fixNote(text, fixed) === text) return;
    const taken: NoteProblem[] = [];
    for (const problem of fixed)
      if (!taken.length || problem.from >= taken[taken.length - 1].to)
        taken.push(problem);
    view.dispatch({
      changes: taken.map(({ from, to, fix }) => ({ from, to, insert: fix })),
      userEvent: "input.fix",
    });
  };
  const fixable = problems?.filter(({ fix }) => fix !== undefined) ?? [];
  return (
    <aside className="copper-note-check" aria-label="Note check">
      <header>
        <strong role="status">
          {problems === undefined
            ? "Checking…"
            : problems.length
              ? `${problems.length} ${problems.length === 1 ? "thing" : "things"} to look at`
              : "No mistakes found"}
        </strong>
        {!writing && fixable.length > 1 ? (
          <button
            type="button"
            className="copper-text-button"
            onClick={() => change(fixable)}
          >
            Fix {fixable.length}
          </button>
        ) : null}
        <IconButton
          label="Close the note check"
          onClick={() => {
            setOpen(false);
            view.focus();
          }}
        >
          <X size={14} />
        </IconButton>
      </header>
      <div className="copper-check-tabs">
        {[false, true].map((tab) => (
          <button
            key={String(tab)}
            type="button"
            aria-pressed={writing === tab}
            onClick={() => {
              setProblems(undefined);
              setWriting(tab);
            }}
          >
            {tab ? "Writing" : "Markdown"}
          </button>
        ))}
      </div>
      {writing && report?.sentences ? (
        <p className="copper-check-facts">
          {Math.round(report.average)} words in a sentence on average
          {report.grade ? ` · reading level: school year ${report.grade}` : ""}
        </p>
      ) : null}
      <ul>
        {problems?.map((problem) => {
          const { from, to, message, fix } = problem;
          const line =
            from <= view.state.doc.length
              ? view.state.doc.lineAt(from).number
              : 0;
          return (
            <li key={`${from}:${message}`}>
              <button
                type="button"
                onClick={() => {
                  if (to > view.state.doc.length) return;
                  view.dispatch({
                    selection: { anchor: from, head: to },
                    scrollIntoView: true,
                  });
                  view.focus();
                }}
              >
                <small>Line {line}</small>
                {message}
              </button>
              {fix === undefined ? null : (
                <button
                  type="button"
                  className="copper-text-button"
                  aria-label={`Fix line ${line}`}
                  onClick={() => change([problem])}
                >
                  Fix
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
