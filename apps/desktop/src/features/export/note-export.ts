import {
  documentDraftKey,
  readDocumentDraft,
} from "@/features/editor/document-drafts";
import {
  loadFirstCandidate,
  noteImageCandidates,
} from "@/features/editor/note-image-path";
import { collectSupportedFilePaths } from "@/features/file-tree/types";
import {
  journalLinkableNotes,
  resolveNoteLink,
} from "@/features/journal/journal-notes";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import {
  buildCollectionDocument,
  buildExportDocument,
  bytesToBase64,
  type ExportFormat,
  noteTitle,
} from "@/reader/export-document";
import { parseLiveList } from "../../../shared/live-list";

export { noteTitle, stripFrontmatter } from "@/reader/export-document";

export type NoteExportFormat = ExportFormat;

async function vaultImageDataUrl(vaultId: string, path: string) {
  const [metadata, bytes] = await Promise.all([
    copper.files.binaryMetadata(vaultId, path),
    copper.files.readBinary(vaultId, path),
  ]);
  if (!metadata.mimeType.startsWith("image/")) return undefined;
  return `data:${metadata.mimeType};base64,${bytesToBase64(bytes)}`;
}

/** Build a standalone HTML document for a note, with its Vault images embedded. */
export function buildNoteExport(vaultId: string, path: string, source: string) {
  return buildExportDocument(exportSource(vaultId, path, source));
}

/** Finds notes by name. The list of notes is read only when one is needed. */
function noteFinder(vaultId: string) {
  let notes: ReturnType<typeof journalLinkableNotes> | undefined;
  return async (name: string) => {
    notes ??= journalLinkableNotes(
      ...(await Promise.all([
        copper.files.tree(vaultId).then(collectSupportedFilePaths),
        copper.search.notes(vaultId, "all"),
      ])),
    );
    return resolveNoteLink(notes, name);
  };
}

function exportSource(
  vaultId: string,
  path: string,
  source: string,
  find = noteFinder(vaultId),
): Parameters<typeof buildExportDocument>[0] {
  return {
    title: noteTitle(path),
    path,
    source,
    note: async (name) => {
      const target = await find(name).catch(() => undefined);
      if (!target) return undefined;
      const text = await readSource(vaultId, target).catch(() => undefined);
      return text === undefined
        ? undefined
        : exportSource(vaultId, target, text, find);
    },
    liveList: async (block) => {
      const { query, show, limit } = parseLiveList(block);
      const notes = await copper.search.records(vaultId, query, path);
      const paths = new Map(notes.map((note, at) => [note.path, at]));
      const lines =
        show === "todos"
          ? (await copper.noteTodos.list(vaultId))
              .filter(
                (todo) =>
                  paths.has(todo.path) && todo.done === /has:done/.test(query),
              )
              .map((todo) => todo.text)
          : notes
              .filter((note) => note.path !== path)
              .map(({ title }) => title);
      return lines.slice(0, limit);
    },
    image: (ref: string) =>
      loadFirstCandidate(noteImageCandidates(path, ref), (target) =>
        vaultImageDataUrl(vaultId, target),
      ),
  };
}

/**
 * Read what the editor shows: save pending edits first, and fall back to the
 * recovery draft when the save cannot complete.
 */
export async function readNoteForExport(vaultId: string, path: string) {
  await flushForExport(vaultId);
  return readSource(vaultId, path);
}
async function flushForExport(vaultId: string) {
  try {
    await flushOpenDocuments(vaultId);
  } catch {
    // A remaining draft is exported below; other notes' drafts do not matter.
  }
}
async function readSource(vaultId: string, path: string) {
  const draft = readDocumentDraft(documentDraftKey(vaultId, path));
  if (draft) return draft.contents;
  const [contents] = await copper.files.read(vaultId, path);
  return contents;
}

export type NoteExportResult = "saved" | "canceled";

export async function exportNote(
  vaultId: string,
  path: string,
  format: NoteExportFormat,
): Promise<NoteExportResult> {
  const source = await readNoteForExport(vaultId, path);
  const html = await buildNoteExport(vaultId, path, source);
  return copper.files.exportNote(format, noteTitle(path), html);
}

export async function exportFolder(
  vaultId: string,
  folder: string,
  paths: string[],
  format: NoteExportFormat,
) {
  return exportNotes(
    vaultId,
    folder.split("/").at(-1) || "Notes",
    paths.map((path) => ({
      path,
      label: path
        .slice(folder ? folder.length + 1 : 0)
        .replace(/\.(md|markdown)$/i, ""),
    })),
    format,
  );
}

/** Several notes in this order as one document. */
export async function exportNotes(
  vaultId: string,
  title: string,
  parts: readonly { path: string; label: string }[],
  format: NoteExportFormat,
) {
  await flushForExport(vaultId);
  async function* notes() {
    for (const { path, label } of parts) {
      const source = await readSource(vaultId, path);
      yield { ...exportSource(vaultId, path, source), label };
    }
  }
  const html = await buildCollectionDocument(title, notes());
  return copper.files.exportNote(format, title, html);
}
