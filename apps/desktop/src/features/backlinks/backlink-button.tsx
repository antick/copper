import { FileText } from "lucide-react";
import { requestNoteLine } from "@/features/editor/note-heading-requests";
import type { Backlink } from "@/lib/copper/backlinks";
import { fileStem } from "@/lib/paths";
export function BacklinkButton({
  link,
  vaultId,
  onOpen,
}: {
  link: Backlink;
  vaultId?: string;
  onOpen?: (path: string) => void;
}) {
  return (
    <button
      type="button"
      className="copper-source-reference"
      onClick={() => {
        if (vaultId && link.line && link.excerpt)
          requestNoteLine(vaultId, link.sourcePath, {
            line: link.line,
            raw: link.excerpt,
            partial: true,
          });
        onOpen?.(link.sourcePath);
      }}
    >
      <span>
        <FileText size={12} strokeWidth={1.75} /> {fileStem(link.sourcePath)}
      </span>
      {link.section && <small>{link.section}</small>}
      {link.excerpt && <span>{link.excerpt}</span>}
    </button>
  );
}
