import { FileText } from "lucide-react";
import { requestNoteLine } from "@/features/editor/note-heading-requests";
import type { Backlink } from "@/lib/copper/backlinks";
import { fileStem } from "@/lib/paths";
import { excerptStart } from "../../../shared/citation";
export function BacklinkButton({
  link,
  vaultId,
  onOpen,
}: {
  link: Backlink;
  vaultId?: string;
  onOpen?: (path: string) => void;
}) {
  const { column, excerpt } = link;
  const offset = column === undefined ? 0 : column - excerptStart(column);
  const citation =
    column === undefined
      ? undefined
      : excerpt?.slice(offset).match(/^\[\[.*?\]\]/)?.[0];
  return (
    <button
      type="button"
      className="copper-source-reference"
      onClick={() => {
        if (vaultId && link.line && link.excerpt)
          requestNoteLine(vaultId, link.sourcePath, {
            line: link.line,
            raw: citation ?? link.excerpt,
            column: citation ? column : undefined,
            partial: true,
          });
        onOpen?.(link.sourcePath);
      }}
    >
      <span>
        <FileText size={12} strokeWidth={1.75} /> {fileStem(link.sourcePath)}
      </span>
      {link.section && <small>{link.section}</small>}
      {excerpt && (
        <span>
          {citation ? (
            <>
              {excerpt.slice(0, offset)}
              <mark>{citation}</mark>
              {excerpt.slice(offset + citation.length)}
            </>
          ) : (
            excerpt
          )}
        </span>
      )}
      {column !== undefined && (
        <small>
          Line {link.line}, column {column + 1}
        </small>
      )}
    </button>
  );
}
