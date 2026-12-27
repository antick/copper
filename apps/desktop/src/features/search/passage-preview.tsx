import { useQuery } from "@tanstack/react-query";
import { fileKeys } from "@/features/editor/file-keys";
import { copper } from "@/lib/copper";
import type { SearchHit } from "@/lib/copper/search";
import type { Passage } from "../../../shared/passage-search";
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
/** Text around a match, or null when the note changed since the search. */
function around(text: string, { line = 1, column, match }: Passage) {
  let start = 0;
  for (let at = 1; at < line; at++) {
    start = text.indexOf("\n", start) + 1;
    if (!start) return null;
  }
  const at = start + column;
  if (!text.startsWith(match, at)) return null;
  return {
    before: text.slice(Math.max(0, at - 160), at),
    match,
    after: text.slice(at + match.length, at + match.length + 260),
  };
}

export function PassagePreview({
  vaultId,
  note,
  query,
  at,
  onOpen,
}: {
  vaultId: string;
  note: SearchHit;
  query: string;
  /** The match to show. Without it the first one is looked up. */
  at?: Passage;
  onOpen: () => void;
}) {
  const doc = useQuery({
    queryKey: fileKeys.detail(vaultId, note.path),
    queryFn: () => copper.files.read(vaultId, note.path),
    // A PDF is no text, and the search has what its page says.
    enabled: !/\.pdf$/i.test(note.path),
  });
  const { before, match, after } =
    at?.item || at?.page
      ? {
          before: at.text.slice(0, at.from),
          match: at.text.slice(at.from, at.to),
          after: at.text.slice(at.to),
        }
      : ((at?.line && doc.data ? around(doc.data[0], at) : null) ??
        passage(doc.data?.[0] ?? note.snippet, query));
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
