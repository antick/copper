import {
  documentDraftKey,
  readDocumentDraft,
} from "@/features/editor/document-drafts";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import {
  buildExportDocument,
  bytesToBase64,
  type ExportFormat,
  noteTitle,
} from "@/reader/export-document";

export {
  noteTitle,
  stripFrontmatter,
  wikiLinksToText,
} from "@/reader/export-document";

export type NoteExportFormat = ExportFormat;

/** Resolve a Markdown link reference relative to the note that contains it. */
export function resolveVaultPath(notePath: string, ref: string) {
  const parts = notePath.split("/").slice(0, -1);
  for (const piece of decodeURIComponent(ref.split(/[?#]/)[0]).split("/")) {
    if (piece === "..") {
      if (!parts.pop()) return undefined;
    } else if (piece && piece !== ".") parts.push(piece);
  }
  return parts.length ? parts.join("/") : undefined;
}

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
  return buildExportDocument({
    title: noteTitle(path),
    source,
    image: async (ref) => {
      const target = resolveVaultPath(path, ref);
      return target ? vaultImageDataUrl(vaultId, target) : undefined;
    },
  });
}

/**
 * Read what the editor shows: save pending edits first, and fall back to the
 * recovery draft when the save cannot complete.
 */
export async function readNoteForExport(vaultId: string, path: string) {
  try {
    await flushOpenDocuments(vaultId);
  } catch {
    // A remaining draft is exported below; other notes' drafts do not matter.
  }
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
