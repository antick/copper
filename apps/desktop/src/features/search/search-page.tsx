import { useQueries } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { fileKeys } from "@/features/editor/file-keys";
import { requestNoteLine } from "@/features/editor/note-heading-requests";
import { JournalMarkdown } from "@/features/journal/journal-markdown";
import { requestPdfPage } from "@/features/library/pdf-page-requests";
import {
  openVaultSearch,
  searchPageQuery,
  tagQuery,
  useSearchPageRequests,
} from "@/features/search/open-search";
import { passagePlace, searchWords } from "@/features/search/passage-results";
import { usePassages } from "@/features/search/queries";
import { copper } from "@/lib/copper";
import type { PassageHit } from "@/lib/copper/search";
import { messageOf } from "@/lib/message-of";
import { noteParagraphs } from "../../../shared/note-blocks";
import type { Passage } from "../../../shared/passage-search";
import "./search-page.css";

const PAGE = 25;

interface Block {
  /** One-based line of the file. */
  line: number;
  heading?: string;
  text: string;
}

/** Whole paragraphs, list items and lines around the matches of a note. */
export function matchingBlocks(
  source: string,
  passages: PassageHit["passages"] = [],
): Block[] {
  const lines = source.split("\n");
  const paragraphs = noteParagraphs(source);
  const blocks = new Map<number, Block>();
  for (const { line, heading } of passages) {
    if (!line) continue;
    const at = line - 1;
    const paragraph = paragraphs.find(({ from, to }) => from <= at && at <= to);
    const from = paragraph?.from ?? at;
    if (blocks.has(from)) continue;
    blocks.set(from, {
      line: from + 1,
      heading,
      text: lines.slice(from, (paragraph?.to ?? at) + 1).join("\n"),
    });
  }
  return [...blocks.values()].sort((a, b) => a.line - b.line);
}

function PdfPassages({
  pdf,
  onOpen,
}: {
  pdf: PassageHit;
  onOpen: (passage?: Passage) => void;
}) {
  return (
    <article>
      <h2>
        <button type="button" onClick={() => onOpen(pdf.passages?.[0])}>
          {pdf.title}
        </button>
        <small>{pdf.path}</small>
      </h2>
      {pdf.passages?.map((passage) => (
        <div key={passage.page} className="copper-search-block">
          <button
            type="button"
            className="copper-text-button"
            onClick={() => onOpen(passage)}
          >
            {passagePlace(passage)}
          </button>
          <p>
            {passage.text.slice(0, passage.from)}
            <mark>{passage.text.slice(passage.from, passage.to)}</mark>
            {passage.text.slice(passage.to)}
          </p>
        </div>
      ))}
    </article>
  );
}

/** Matching passages of many notes, to read one after the other. */
export function SearchPage({
  vaultId,
  onOpen,
}: {
  vaultId: string;
  onOpen: (path: string) => void;
}) {
  const [query, setQuery] = useState(searchPageQuery);
  const [limit, setLimit] = useState(PAGE);
  useSearchPageRequests(setQuery);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another search starts at the top
  useEffect(() => setLimit(PAGE), [query]);
  const found = usePassages(vaultId, query, {});
  const notes = useMemo(
    () => (found.data ?? []).filter(({ kind }) => kind !== "board"),
    [found.data],
  );
  const shown = notes.slice(0, limit);
  const texts = useQueries({
    queries: shown.map(({ path, kind }) => ({
      queryKey: fileKeys.detail(vaultId, path),
      queryFn: () => copper.files.read(vaultId, path),
      // The search has the text of a PDF already.
      enabled: kind !== "pdf",
    })),
  });
  return (
    <section className="copper-search-page" aria-label="Search results">
      <header>
        <h1>{query}</h1>
        <p role="status">
          {found.isPending
            ? "Searching…"
            : `${notes.length} ${
                notes.some(({ kind }) => kind === "pdf")
                  ? "notes and PDFs"
                  : notes.length === 1
                    ? "note"
                    : "notes"
              }`}
          <button
            type="button"
            className="copper-text-button"
            onClick={() => openVaultSearch(query)}
          >
            Change search
          </button>
        </p>
      </header>
      {found.isError ? (
        <p role="alert">Couldn’t search: {messageOf(found.error)}</p>
      ) : null}
      {shown.map((note, at) => {
        if (note.kind === "pdf")
          return (
            <PdfPassages
              key={note.path}
              pdf={note}
              onOpen={(passage) => {
                if (passage?.page)
                  requestPdfPage({
                    vaultId,
                    path: note.path,
                    page: passage.page,
                    words: searchWords(query, passage),
                  });
                onOpen(note.path);
              }}
            />
          );
        const source = texts[at]?.data?.[0];
        const blocks =
          source === undefined ? [] : matchingBlocks(source, note.passages);
        const go = (line?: number) => {
          if (line && source !== undefined)
            requestNoteLine(vaultId, note.path, {
              line,
              raw: source.split("\n")[line - 1] ?? "",
            });
          onOpen(note.path);
        };
        return (
          <article key={note.path}>
            <h2>
              <button type="button" onClick={() => go()}>
                {note.title}
              </button>
              <small>{note.path}</small>
            </h2>
            {texts[at]?.isError ? (
              <p>This note can’t be read.</p>
            ) : (
              (blocks.length
                ? blocks
                : [{ line: 0, text: note.snippet, heading: undefined }]
              ).map((block) => (
                <div key={block.line} className="copper-search-block">
                  {block.line ? (
                    <button
                      type="button"
                      className="copper-text-button"
                      onClick={() => go(block.line)}
                    >
                      {block.heading ?? `Line ${block.line}`}
                    </button>
                  ) : null}
                  <JournalMarkdown
                    source={block.text}
                    vaultId={vaultId}
                    tasksDisabled
                    onSelectTag={(tag) => openVaultSearch(tagQuery(tag))}
                  />
                </div>
              ))
            )}
          </article>
        );
      })}
      {notes.length > limit ? (
        <button
          type="button"
          className="copper-text-button"
          onClick={() => setLimit(limit + PAGE)}
        >
          Show more notes
        </button>
      ) : null}
    </section>
  );
}
