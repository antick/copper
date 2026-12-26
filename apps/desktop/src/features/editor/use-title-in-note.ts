import { useQuery } from "@tanstack/react-query";
import { fileKeys } from "@/features/editor/file-keys";
import { sameName } from "@/features/search/plain-snippet";
import { copper } from "@/lib/copper";
import { fileStem } from "@/lib/paths";

/** Whether a note starts with a heading that says its file name. */
export function useTitleInNote(vaultId?: string, path?: string): boolean {
  // The editor reads the file. This only follows what it has.
  const { data } = useQuery<[string, unknown], Error, boolean>({
    queryKey: fileKeys.detail(vaultId ?? "", path ?? ""),
    // Keep a valid read function on the shared query for rename invalidation.
    enabled: false,
    queryFn: () => copper.files.read(vaultId ?? "", path ?? ""),
    select: ([source]) => {
      const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n/, "");
      const heading = /^\s*#[ \t]+(.+)/.exec(body)?.[1] ?? "";
      return sameName(heading.replace(/[*_`]/g, ""), fileStem(path ?? ""));
    },
  });
  return Boolean(path && data);
}
