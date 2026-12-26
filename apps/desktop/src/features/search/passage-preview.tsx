import { useQuery } from "@tanstack/react-query";
import { fileKeys } from "@/features/editor/file-keys";
import { copper } from "@/lib/copper";
import type { SearchHit } from "@/lib/copper/search";
import { matchPosition } from "./match-position";

export function passage(text: string, query: string) {
  const { at, length, from } = matchPosition(text, query);
  if (at < 0)
    return { before: text.slice(from, from + 420), match: "", after: "" };
  return {
    before: text.slice(Math.max(from, at - 160), at),
    match: text.slice(at, at + length),
    after: text.slice(at + length, at + length + 260),
  };
}
export function PassagePreview({
  vaultId,
  note,
  query,
  onOpen,
}: {
  vaultId: string;
  note: SearchHit;
  query: string;
  onOpen: () => void;
}) {
  const doc = useQuery({
    queryKey: fileKeys.detail(vaultId, note.path),
    queryFn: () => copper.files.read(vaultId, note.path),
  });
  const { before, match, after } = passage(
    doc.data?.[0] ?? note.snippet,
    query,
  );
  return (
    <section aria-label="Match preview" className="copper-match-preview">
      <button className="copper-text-button" type="button" onClick={onOpen}>
        {note.title || note.path} ↗
      </button>
      <p>
        {before}
        <mark>{match}</mark>
        {after}
      </p>
    </section>
  );
}
