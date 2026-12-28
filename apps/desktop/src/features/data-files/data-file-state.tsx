import type { ReactNode } from "react";
import type { useDrawingFile } from "@/features/boards/use-drawing-file";
import { EncodingBanner } from "@/features/editor/encoding-banner";
import { UnavailableDocumentDraft } from "@/features/editor/unavailable-document-draft";
import { LockBar } from "@/features/locks/lock-bar";
import { fileName } from "@/lib/paths";

/** What every view of a data file says while it loads, fails or conflicts. */
export function DataFileState({
  file,
  path,
  vaultId,
  children,
}: {
  file: ReturnType<typeof useDrawingFile>;
  path: string;
  vaultId: string;
  children: (contents: string) => ReactNode;
}) {
  if (file.orphan !== undefined)
    return (
      <UnavailableDocumentDraft
        contents={file.orphan}
        message={
          file.loadError instanceof Error ? file.loadError.message : undefined
        }
        onDiscard={file.discardOrphan}
      />
    );
  if (file.loadError)
    return (
      <div className="copper-image-state" role="alert">
        <strong>Couldn’t open {fileName(path)}</strong>
        <span>
          {file.loadError instanceof Error
            ? file.loadError.message
            : "The file could not be read."}
        </span>
      </div>
    );
  if (file.contents === undefined)
    return (
      <div className="copper-image-state" role="status">
        Opening {fileName(path)}…
      </div>
    );
  return (
    <>
      <LockBar vaultId={vaultId} path={path} />
      {file.state === "conflict" ? (
        <div className="copper-file-conflict" role="alert">
          <span>
            This file changed on disk. Editing is paused.
            {file.error ? ` That didn’t work: ${file.error}` : ""}
          </span>
          <button
            type="button"
            className="copper-text-button"
            onClick={() => void file.reload()}
          >
            Reload from disk
          </button>
          <button
            type="button"
            className="copper-text-button"
            onClick={() => void file.keepMine()}
          >
            Keep my changes
          </button>
        </div>
      ) : file.error ? (
        <div className="copper-file-conflict" role="status">
          Couldn’t save: {file.error}
        </div>
      ) : null}
      {file.encoding ? (
        <EncodingBanner
          encoding={file.encoding}
          onPick={file.readAs}
          onConvert={file.convertToUtf8}
        />
      ) : null}
      {children(file.contents)}
    </>
  );
}
