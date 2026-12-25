import { wikiLinkParts } from "../../../shared/note-links";

/** The note and heading a wiki link names, without its link text. */
export function parseWikiLink(raw: string): [string, string | undefined] {
  const { note, heading } = wikiLinkParts(raw);
  return [note, heading ? heading.slice(1) : undefined];
}
