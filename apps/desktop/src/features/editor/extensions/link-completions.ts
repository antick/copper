import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import type { LinkSuggestion } from "@/lib/copper/search";
import {
  linkTarget,
  relativePath,
  unarchivedPath,
} from "../../../../shared/vault-links";

export type SuggestLinks = (text: string) => Promise<LinkSuggestion[]>;

/** The link text to insert for a suggestion in the note at `path`. */
export function suggestedLink(
  suggestion: LinkSuggestion,
  path: string,
): string {
  const { link, alias, heading, title } = suggestion;
  if (link !== null) return `[[${link}${alias ? `|${alias}` : ""}]]`;
  const target = linkTarget(
    relativePath(unarchivedPath(path), unarchivedPath(suggestion.path)),
  );
  return `[${(alias ?? title).replace(/[[\]]/g, "")}](${target}${heading ? `#${encodeURIComponent(heading)}` : ""})`;
}

function applyLink(insert: string) {
  return (
    view: EditorView,
    _completion: Completion,
    from: number,
    to: number,
  ) => {
    const { doc } = view.state;
    // Take closing brackets that are already there.
    const end = doc.sliceString(to, to + 2) === "]]" ? to + 2 : to;
    view.dispatch({
      changes: { from, to: end, insert },
      selection: { anchor: from + insert.length },
      userEvent: "input.complete",
    });
  };
}

/** Suggests notes and headings after `[[`. */
export function linkCompletions(suggest: SuggestLinks, path: string) {
  return async (
    context: CompletionContext,
  ): Promise<CompletionResult | null> => {
    const match = context.matchBefore(/\[\[[^[\]|\n]*/);
    if (!match) return null;
    const { state } = context;
    if (isPosInFence(state.doc, context.pos, fenceBlocksOf(state))) return null;
    // An odd number of backticks before the brackets means inline code.
    const before = state.doc.lineAt(match.from);
    const ticks = state.doc.sliceString(before.from, match.from).split("`");
    if (ticks.length % 2 === 0) return null;
    const suggestions = await suggest(match.text.slice(2));
    if (context.aborted || suggestions.length === 0) return null;
    const options = suggestions.map((suggestion): Completion => {
      const { heading, title, alias } = suggestion;
      const folder = suggestion.path.split("/").slice(0, -1).join("/");
      return {
        label: heading ?? alias ?? title,
        detail: heading ? title : alias ? title : folder,
        type: heading ? "heading" : "note",
        section: heading
          ? { name: "Headings", rank: 1 }
          : { name: "Notes", rank: 0 },
        apply: applyLink(suggestedLink(suggestion, path)),
      };
    });
    return { from: match.from, options, filter: false };
  };
}
