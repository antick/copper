/** Shows a PDF, a board, a sketch, a table, sound or video inside a note. */

import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { delimiterOf } from "@/features/data-files/csv-delimiter";
import { hasDataView } from "@/features/data-files/data-file-pane";
import { readData } from "@/features/data-files/data-value";
import { fileKeys } from "@/features/editor/file-keys";
import { BoardDrawing } from "@/features/embeds/board-drawing";
import type { EmbedView } from "@/features/embeds/embed-view";
import { collectSupportedFilePaths } from "@/features/file-tree/types";
import { MediaPlayer } from "@/features/media/media-player";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import { fileName } from "@/lib/paths";
import { parseCsv } from "../../../shared/csv";
import { kindOfName } from "../../../shared/file-kinds";
import { findVaultFile } from "../../../shared/find-vault-file";
import "./file-embed.css";

const PdfPage = lazy(() => import("@/features/embeds/pdf-page"));
const SketchPicture = lazy(() => import("@/features/embeds/sketch-picture"));

const TABLE_ROWS = 50;
const TEXT_LINES = 60;

export function FileEmbed({
  vaultId,
  from,
  name,
  part,
  note,
  onOpen,
}: {
  vaultId: string;
  /** Vault path of the note that shows the file. */
  from: string;
  name: string;
  /** Text after `#`, such as `page=3`. */
  part: string;
  /** Finds and shows a note with this name, for when there is no such file. */
  note?: {
    find: (name: string) => Promise<string | null | undefined>;
    show: () => EmbedView;
  };
  onOpen: (path: string, page?: number) => void;
}) {
  const tree = useQuery({
    queryKey: vaultKeys.tree(vaultId),
    queryFn: () => copper.files.tree(vaultId),
    staleTime: 30_000,
  });
  const path = useMemo(
    () =>
      tree.data &&
      findVaultFile(collectSupportedFilePaths(tree.data), from, name),
    [tree.data, from, name],
  );
  const named = useQuery({
    queryKey: ["vault", vaultId, "notes", "embed", "file", name],
    queryFn: async () => (await note?.find(name)) ?? null,
    enabled: Boolean(note && tree.isSuccess && !path),
  });
  if (!path && note && named.data) return <NoteEmbed show={note.show} />;
  if (!path)
    return (
      <p className="note-embed-message">
        {tree.isPending || named.isLoading
          ? `Opening ${name}…`
          : tree.isError
            ? "The files of this Vault can’t be read."
            : `There is no file named “${name}”.`}
      </p>
    );
  const kind = kindOfName(path);
  const page = Number(/(?:^|&)page=(\d+)/.exec(part)?.[1]) || undefined;
  return (
    <section className="copper-file-embed" aria-label={fileName(path)}>
      {kind === "audio" || kind === "video" ? (
        <MediaPlayer
          vaultId={vaultId}
          path={path}
          embedded
          note={/\.(md|markdown)$/i.test(from) ? from : undefined}
        />
      ) : (
        <Suspense fallback={<p className="note-embed-message">Opening…</p>}>
          {kind === "pdf" ? (
            <PdfPage vaultId={vaultId} path={path} page={page ?? 1} />
          ) : (
            <TextEmbed vaultId={vaultId} path={path} />
          )}
        </Suspense>
      )}
      <button
        type="button"
        className="note-embed-source"
        aria-label={`Open ${fileName(path)}`}
        onClick={() => onOpen(path, page)}
      >
        {fileName(path)}
        {page ? `, page ${page}` : ""}
      </button>
    </section>
  );
}

function NoteEmbed({ show }: { show: () => EmbedView }) {
  const host = useRef<HTMLDivElement>(null);
  const first = useRef(show);
  useEffect(() => {
    const view = first.current();
    host.current?.replaceChildren(view.dom);
    return view.destroy;
  }, []);
  return <div ref={host} />;
}

function TextEmbed({ vaultId, path }: { vaultId: string; path: string }) {
  const file = useQuery({
    queryKey: fileKeys.detail(vaultId, path),
    queryFn: () => copper.files.read(vaultId, path),
  });
  if (file.isPending) return <p className="note-embed-message">Opening…</p>;
  if (file.isError)
    return <p className="note-embed-message">{messageOf(file.error)}</p>;
  const [text] = file.data;
  const kind = kindOfName(path);
  if (kind === "canvas") return <BoardDrawing contents={text} />;
  if (kind === "sketch") return <SketchPicture path={path} contents={text} />;
  if (/\.[ct]sv$/i.test(path))
    return <SmallTable vaultId={vaultId} path={path} text={text} />;
  return <SomeText path={path} text={text} />;
}

function SmallTable({
  vaultId,
  path,
  text,
}: {
  vaultId: string;
  path: string;
  text: string;
}) {
  const { rows } = useMemo(
    () => parseCsv(text, delimiterOf(vaultId, path, text)),
    [vaultId, text, path],
  );
  const [head = [], ...body] = rows;
  return (
    <div className="copper-embed-table">
      <table>
        <thead>
          <tr>
            {head.map(({ value }, column) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Columns have no other name.
              <th key={column} scope="col">
                {value}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.slice(0, TABLE_ROWS).map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Rows have no other name.
            <tr key={index}>
              {head.map((_, column) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: Columns have no other name.
                <td key={column}>{row[column]?.value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {body.length > TABLE_ROWS ? (
        <p className="note-embed-message">
          {body.length - TABLE_ROWS} more rows are in the file.
        </p>
      ) : null}
    </div>
  );
}

function SomeText({ path, text }: { path: string; text: string }) {
  const shown = useMemo(() => {
    if (!/\.jsonc?$/i.test(path) || !hasDataView(path)) return text;
    try {
      return JSON.stringify(readData(path, text), null, 2);
    } catch {
      return text;
    }
  }, [path, text]);
  const lines = shown.split("\n");
  return (
    <pre className="copper-embed-text">
      {lines.slice(0, TEXT_LINES).join("\n")}
      {lines.length > TEXT_LINES ? "\n…" : ""}
    </pre>
  );
}

/** Runs once the element is near the part of the page on screen. */
export function useNearView<T extends Element>() {
  const host = useRef<T>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !host.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "300px" },
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [near]);
  return { host, near };
}
