import type { EditorView } from "@codemirror/view";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { showNotice } from "@/components/shell/notice";
import { fileKeys } from "@/features/editor/file-keys";
import { loadNoteLinks } from "@/features/editor/note-links";
import { tellNoteMoved } from "@/features/editor/note-moved";
import {
  chosenPart,
  partAsNote,
  relinked,
  relocated,
  splitParts,
  withoutProperties,
  withPart,
  withTopLevel,
} from "@/features/editor/section-moves";
import { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import { isMarkdownPath } from "@/features/file-tree/file-names";
import {
  collectSupportedFilePaths,
  type FileTreeNode,
} from "@/features/file-tree/types";
import { journalNotePath } from "@/features/journal/journal-notes";
import { changeNote } from "@/features/library/change-note";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { indexMovedFile, indexSavedFile } from "@/lib/copper/index-saved";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import {
  footnoteChanges,
  withFreeFootnotes,
  withOwnFootnotes,
} from "../../../shared/footnotes";
import { leftLocked } from "../../../shared/locks";

const EVENT = "copper:section-move";
export type SectionMove = "to-new" | "to-note" | "split" | "merge";

export const requestSectionMove = (move: SectionMove) =>
  window.dispatchEvent(new CustomEvent(EVENT, { detail: move }));

/** Moves parts of the open note into other notes. */
export function useSectionMoves({
  vaultId,
  path,
  view,
  onOpen,
}: {
  vaultId: string;
  path: string;
  /** The editor, while it can be used. */
  view: EditorView | null;
  onOpen?: (path: string) => void;
}) {
  const queryClient = useQueryClient();
  const { requestName, nameDialog } = useFileNameDialog();
  const folder = path.split("/").slice(0, -1).join("/");

  const files = () =>
    collectSupportedFilePaths(
      queryClient.getQueryData<FileTreeNode>(vaultKeys.tree(vaultId)),
    );
  /** A free place in the folder of this note. */
  function newPath(title: string, taken = new Set<string>()) {
    const inside = [...files(), ...taken].flatMap((file) =>
      !folder
        ? [file]
        : file.startsWith(`${folder}/`)
          ? [file.slice(folder.length + 1)]
          : [],
    );
    const name = journalNotePath(title, new Set(inside));
    return folder ? `${folder}/${name}` : name;
  }
  async function create(target: string, text: string) {
    await copper.files.createFile(vaultId, target, text);
    await indexSavedFile(vaultId, target);
  }
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });

  function toNew(editor: EditorView) {
    const part = chosenPart(editor.state);
    if (!part)
      return showNotice({
        text: "Select some text, or put the cursor in a section first.",
      });
    requestName({
      title: "Move to a new note",
      description: "The text goes to a new note, and a link takes its place.",
      label: "Name of the note",
      initialValue: part.title,
      submitLabel: "Move",
      onReturnFocus: () => editor.focus(),
      onSubmit: async (name) => {
        const target = newPath(name);
        const text = withOwnFootnotes(part.text, editor.state.doc.toString());
        await create(
          target,
          partAsNote(
            { ...part, text },
            path,
            target,
            // A new name takes the place of the heading.
            name === part.title ? undefined : name,
          ),
        );
        const links = await loadNoteLinks(vaultId, [...files(), target]);
        replacePart(editor, part, links.write(path, target));
        await refresh();
        done(`Moved to “${fileStem(target)}”.`, target);
      },
    });
  }

  /** The text can have changed while the dialog was open. */
  function replacePart(
    editor: EditorView,
    part: { from: number; to: number; text: string },
    insert: string,
  ) {
    if (editor.state.sliceDoc(part.from, part.to) !== part.text)
      throw new Error(
        "The note changed meanwhile. The text was copied, but not taken away.",
      );
    const { doc } = editor.state;
    const moved = {
      changes: { from: part.from, to: part.to, insert },
      selection: { anchor: part.from + insert.length },
      scrollIntoView: true,
      userEvent: "delete.move",
    };
    // Footnotes go with the text that uses them, and the others stay.
    const rest = editor.state.update(moved).state.doc.toString();
    const { drop, add } = footnoteChanges(rest, doc.toString());
    const gap = /\n*$/.exec(rest)?.[0].length ?? 0;
    editor.dispatch(moved, {
      changes: [
        ...drop,
        ...(add
          ? [
              {
                from: rest.length,
                insert: `${"\n".repeat(Math.max(0, 2 - gap))}${add}\n`,
              },
            ]
          : []),
      ],
      sequential: true,
    });
  }

  const done = (text: string, target: string) =>
    showNotice({
      text,
      action: onOpen
        ? { label: "Open it", run: () => onOpen(target) }
        : undefined,
    });

  function pickNote(
    title: string,
    description: string,
    submitLabel: string,
    run: (target: string) => Promise<void>,
  ) {
    const notes = files().filter(
      (file) => isMarkdownPath(file) && file !== path,
    );
    requestName({
      title,
      description,
      label: "Note",
      submitLabel,
      suggestions: async () => notes.map((value) => ({ value })),
      onReturnFocus: () => view?.focus(),
      onSubmit: async (text) => {
        const wanted = text.toLowerCase();
        const target =
          notes.find((note) => note.toLowerCase() === wanted) ??
          notes.find((note) => fileStem(note).toLowerCase() === wanted);
        if (!target) throw new Error("Choose a note from the list.");
        await run(target);
      },
    });
  }

  function toNote(editor: EditorView) {
    const part = chosenPart(editor.state);
    if (!part)
      return showNotice({
        text: "Select some text, or put the cursor in a section first.",
      });
    pickNote(
      "Move to another note",
      "The text goes to the end of that note.",
      "Move",
      async (target) => {
        const moved = withOwnFootnotes(part.text, editor.state.doc.toString());
        await changeNote(queryClient, vaultId, target, (contents) =>
          withPart(
            contents,
            relocated(withFreeFootnotes(moved, contents), path, target),
          ),
        );
        replacePart(editor, part, "");
        await refresh();
        done(`Moved to “${fileStem(target)}”.`, target);
      },
    );
  }

  async function split(editor: EditorView) {
    const source = editor.state.doc.toString();
    const result = splitParts(source);
    if (!result)
      return showNotice({
        text: "This note has no two headings of the same level to split at.",
      });
    const { intro, parts } = result;
    if (
      !window.confirm(
        `Make ${parts.length} notes from the sections of this note? Links to them stay here.`,
      )
    )
      return;
    const made = new Set<string>();
    const known = files();
    for (const part of parts) {
      const target = newPath(part.title || fileStem(path), made);
      await create(
        target,
        partAsNote(
          { ...part, text: withOwnFootnotes(part.text, source) },
          path,
          target,
        ),
      );
      made.add(target);
    }
    const names = await loadNoteLinks(vaultId, [...known, ...made]);
    if (editor.state.doc.toString() !== source)
      throw new Error("The note changed meanwhile, so its text stays here.");
    const links = [...made].map((target) => `- ${names.write(path, target)}`);
    editor.dispatch({
      changes: {
        from: 0,
        to: source.length,
        insert: withOwnFootnotes(withPart(intro, links.join("\n")), source),
      },
      userEvent: "delete.move",
    });
    await refresh();
    showNotice({ text: `Made ${made.size} notes.` });
  }

  function merge() {
    pickNote(
      "Merge into another note",
      "This note becomes a section at the end of the other note. Links to it lead there, and this note goes to Archive.",
      "Merge",
      async (target) => {
        await flushOpenDocuments(vaultId);
        const links = await loadNoteLinks(vaultId, files());
        const [source] = await copper.files.read(vaultId, path);
        const title = fileStem(path);
        const body = withoutProperties(source).trim();
        const text = /^# /.test(body) ? body : `# ${title}\n\n${body}`;
        await changeNote(queryClient, vaultId, target, (contents) =>
          withPart(
            contents,
            relocated(
              withTopLevel(withFreeFootnotes(text, contents), 2),
              path,
              target,
            ),
          ),
        );
        const places = new Set(
          (await copper.backlinks.list(vaultId, path)).map(
            ({ sourcePath }) => sourcePath,
          ),
        );
        places.delete(path);
        let failed = 0;
        const locked: string[] = [];
        for (const place of places)
          await changeNote(queryClient, vaultId, place, (contents) =>
            relinked(contents, place, path, target, links),
          ).catch((cause: { code?: unknown }) => {
            if (cause.code === "locked") locked.push(place);
            else failed += 1;
          });
        const archived = await copper.files.archive(vaultId, path);
        await indexMovedFile(vaultId, path, archived);
        queryClient.removeQueries({ queryKey: fileKeys.detail(vaultId, path) });
        const warning = tellNoteMoved({ vaultId, from: path, to: archived });
        await refresh();
        onOpen?.(target);
        showNotice({
          text: [
            `Merged into “${fileStem(target)}”.`,
            failed ? `Couldn’t change the links in ${failed} notes.` : "",
            leftLocked(locked),
            warning,
          ]
            .filter(Boolean)
            .join(" "),
        });
      },
    );
  }

  const run = async (move: SectionMove) => {
    if (!view || view.state.readOnly) return;
    if (move === "to-new") toNew(view);
    else if (move === "to-note") toNote(view);
    else if (move === "split") await split(view);
    else merge();
  };
  const latest = { run };
  useEffect(() => {
    if (!view) return;
    const listen = (event: Event) =>
      void latest
        .run((event as CustomEvent<SectionMove>).detail)
        .catch((cause: unknown) => showNotice({ text: messageOf(cause) }));
    window.addEventListener(EVENT, listen);
    return () => window.removeEventListener(EVENT, listen);
  });
  return nameDialog;
}
