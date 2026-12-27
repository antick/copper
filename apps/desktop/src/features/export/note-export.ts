import {
  documentDraftKey,
  readDocumentDraft,
} from "@/features/editor/document-drafts";
import { renderedHeadingResolver } from "@/features/editor/heading-resolver";
import { embedTarget } from "@/features/embeds/note-part";
import { buildSite, pageLink, sitePaths } from "@/features/export/site-export";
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
  type ExportOptions,
  noteTitle,
  renderExportArticle,
} from "@/reader/export-document";
import { listedTodos, parseLiveList } from "../../../shared/live-list";
import {
  loadFirstCandidate,
  noteImageCandidates,
} from "../../../shared/note-image-path";
import { linkedPath, resolveVaultPath } from "../../../shared/vault-links";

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
  /** Address of a note in an export that can link to it. */
  lead?: (target: string | undefined, part: string) => string | undefined,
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
        : exportSource(vaultId, target, text, find, lead);
    },
    ...(lead
      ? {
          link: async (name) => {
            const { note, part } = embedTarget(name);
            return lead(await find(note).catch(() => undefined), part);
          },
          file: (address) => {
            const { note, part } = embedTarget(address);
            return lead(
              resolveVaultPath(
                path.split("/").slice(0, -1).join("/"),
                linkedPath(note),
              ) ?? undefined,
              linkedPath(part),
            );
          },
        }
      : {}),
    liveList: async (block) => {
      const { query, show, limit } = parseLiveList(block);
      const notes = (await copper.search.records(vaultId, query, path)).filter(
        (note) => note.path !== path,
      );
      const lines =
        show === "todos"
          ? listedTodos(
              await copper.noteTodos.list(vaultId),
              query,
              notes.map((note) => note.path),
            ).map((todo) => todo.text)
          : notes.map(({ title }) => title);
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

export const EXPORT_FORMATS = {
  pdf: "PDF",
  html: "HTML",
  docx: "Word",
  epub: "ePub",
  site: "Website",
} as const;
export type ExportKind = keyof typeof EXPORT_FORMATS;

export interface ExportPart {
  path: string;
  label: string;
}
export interface ExportChoice extends ExportOptions {
  format: ExportKind;
  /** Makes a list of the notes, even when there is only one. */
  collection?: boolean;
}

/** Rendered notes. With places, links between them lead to those files. */
async function renderParts(
  vaultId: string,
  parts: readonly ExportPart[],
  places: ReadonlyMap<string, string> | null = null,
) {
  const find = noteFinder(vaultId);
  const rendered = [];
  for (const { path, label } of parts) {
    const here = places?.get(path) ?? "";
    const article = await renderExportArticle(
      exportSource(
        vaultId,
        path,
        await readSource(vaultId, path),
        find,
        places
          ? (target, part) => {
              const page = target && places.get(target);
              if (!page) return undefined;
              const to = pageLink(here, page);
              return part ? `${to}#${encodeURIComponent(part)}` : to;
            }
          : undefined,
      ),
    );
    // A link inside the note can name a heading that is not there.
    if (places)
      for (const link of article.querySelectorAll('a[href^="#"]')) {
        const id = linkedPath(link.getAttribute("href")?.slice(1) ?? "");
        if (id && !article.querySelector(`#${CSS.escape(id)}`))
          link.replaceWith(...link.childNodes);
      }
    rendered.push({ path, label, article });
  }
  if (places) leadToHeadings(rendered, places);
  return rendered;
}

/** Turns the headings that links name into places on the pages of others. */
function leadToHeadings(
  notes: readonly { path: string; article: HTMLElement }[],
  places: ReadonlyMap<string, string>,
) {
  const pages = new Map(
    notes.map(({ path, article }) => [
      places.get(path) ?? "",
      {
        article,
        heading: renderedHeadingResolver(
          article.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"),
        ),
      },
    ]),
  );
  for (const { path, article } of notes) {
    const here = places.get(path) ?? "";
    const byLink = new Map(
      [...pages].map(([page, target]) => [pageLink(here, page), target]),
    );
    for (const link of article.querySelectorAll('a[href*="#"]')) {
      const [page = "", part = ""] = (link.getAttribute("href") ?? "").split(
        "#",
      );
      const target = byLink.get(page);
      if (!target) continue;
      const name = linkedPath(part);
      // A paragraph has a name of its own, such as `^plan`.
      if (name.startsWith("^"))
        for (const block of target.article.querySelectorAll<HTMLElement>(
          `[data-block="${CSS.escape(name.slice(1))}"]`,
        ))
          block.id ||= name.slice(1);
      const anchor = name.replace(/^\^/, "");
      const id = target.article.querySelector(`#${CSS.escape(anchor)}`)
        ? anchor
        : target.heading(name)?.id;
      link.setAttribute(
        "href",
        id ? `${page}#${encodeURIComponent(id)}` : page,
      );
    }
  }
}

/** Exports notes in one of the formats. Null when the user canceled. */
export async function exportAs(
  vaultId: string,
  title: string,
  parts: readonly ExportPart[],
  { format, look, contents, collection }: ExportChoice,
): Promise<string | null> {
  await flushForExport(vaultId);
  const done = (result: string) =>
    result === "saved" ? `${EXPORT_FORMATS[format]} export saved.` : null;
  const [only] = parts;
  if (!only) throw new Error("Select at least one note.");
  if (format === "pdf" || format === "html") {
    if (collection || parts.length > 1)
      return done(await exportNotes(vaultId, title, parts, format, { look }));
    const source = await readSource(vaultId, only.path);
    const html = await buildExportDocument(
      exportSource(vaultId, only.path, source),
      { look, contents },
    );
    return done(await copper.files.exportNote(format, title, html));
  }
  const paths = parts.map(({ path }) => path);
  if (format === "site") {
    const notes = await renderParts(vaultId, parts, sitePaths(paths));
    const folder = await copper.files.exportSite(
      title,
      buildSite(title, notes, look),
    );
    return folder && `The website is in ${folder}.`;
  }
  // These are large, so they load when they are first needed.
  let data: Uint8Array;
  if (format === "docx") {
    const { buildDocx } = await import("@/features/export/docx-export");
    const notes = await renderParts(vaultId, parts);
    data = await buildDocx(
      title,
      notes.map(({ article }) => article),
      look,
    );
  } else {
    const { buildEpub, chapterFile } = await import(
      "@/features/export/epub-export"
    );
    const files = new Map(paths.map((path, at) => [path, chapterFile(at)]));
    data = buildEpub(title, await renderParts(vaultId, parts, files), look);
  }
  return done(
    await copper.files.exportFile(format, title, bytesToBase64(data)),
  );
}

/** The first notes as they will look, for the preview. */
export async function previewParts(
  vaultId: string,
  parts: readonly ExportPart[],
): Promise<string> {
  await flushForExport(vaultId);
  return (await renderParts(vaultId, parts.slice(0, 2)))
    .map(({ article }) => article.outerHTML)
    .join("");
}

/** Several notes in this order as one document. */
export async function exportNotes(
  vaultId: string,
  title: string,
  parts: readonly { path: string; label: string }[],
  format: NoteExportFormat,
  options: ExportOptions = {},
) {
  await flushForExport(vaultId);
  async function* notes() {
    for (const { path, label } of parts) {
      const source = await readSource(vaultId, path);
      yield { ...exportSource(vaultId, path, source), label };
    }
  }
  const html = await buildCollectionDocument(title, notes(), options);
  return copper.files.exportNote(format, title, html);
}
