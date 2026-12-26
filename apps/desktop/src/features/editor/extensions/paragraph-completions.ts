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
import { suggestedLink } from "@/features/editor/extensions/link-completions";
import { withBlockId } from "../../../../shared/note-blocks";
import type { ParagraphSuggestion } from "../../../../shared/paragraph-suggestion";

export interface ParagraphLinks {
  suggest: (text: string) => Promise<ParagraphSuggestion[]>;
  /** Names a paragraph of another note and returns its id. */
  name: (paragraph: ParagraphSuggestion) => Promise<string>;
}

const LABEL_LENGTH = 90;
/** Written text without the marks that would be noise in a list. */
const plain = (text: string) => {
  const line = text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/^\[[ xX]\]\s+/, "")
    .replace(/[*_`~=]{1,3}(?=\S)|(?<=\S)[*_`~=]{1,3}/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return line.length > LABEL_LENGTH
    ? `${line.slice(0, LABEL_LENGTH).trimEnd()}…`
    : line;
};

function apply(
  paragraph: ParagraphSuggestion,
  path: string,
  links: ParagraphLinks,
  onError?: (error: unknown) => void,
) {
  return (
    view: EditorView,
    _completion: Completion,
    from: number,
    to: number,
  ) => {
    const { doc } = view.state;
    // Take closing brackets that are already there.
    const end = doc.sliceString(to, to + 2) === "))" ? to + 2 : to;
    const typed = doc.sliceString(from, end);
    const linkTo = (id: string) =>
      suggestedLink(
        {
          path: paragraph.path,
          title: paragraph.title,
          heading: `^${id}`,
          link: paragraph.link === null ? null : `${paragraph.link}#^${id}`,
        },
        path,
      );
    if (paragraph.path === path) {
      try {
        const { id, at } = withBlockId(doc.toString(), paragraph);
        const insert = linkTo(id);
        const changes = view.state.changes([
          { from, to: end, insert },
          ...(at === undefined ? [] : [{ from: at, insert: ` ^${id}` }]),
        ]);
        view.dispatch({
          changes,
          selection: { anchor: changes.mapPos(end, 1) },
          userEvent: "input.complete",
        });
      } catch (error) {
        onError?.(error);
      }
      return;
    }
    void (async () => {
      const id = paragraph.id ?? (await links.name(paragraph));
      if (!view.dom.isConnected || view.state.sliceDoc(from, end) !== typed)
        throw new Error("The text changed, so no link was added.");
      const insert = linkTo(id);
      view.dispatch({
        changes: { from, to: end, insert },
        selection: { anchor: from + insert.length },
        userEvent: "input.complete",
      });
    })().catch((error: unknown) => onError?.(error));
  };
}

/** Suggests paragraphs of the Vault after `((`. */
export function paragraphCompletions(
  links: ParagraphLinks,
  path: string,
  onError?: (error: unknown) => void,
) {
  return async (
    context: CompletionContext,
  ): Promise<CompletionResult | null> => {
    const match = context.matchBefore(/\(\([^()\n]*/);
    if (!match) return null;
    const { state } = context;
    if (isPosInFence(state.doc, context.pos, fenceBlocksOf(state))) return null;
    const line = state.doc.lineAt(match.from);
    const before = state.doc.sliceString(line.from, match.from);
    // Inside code or a formula the brackets are only brackets.
    if (
      before.split("`").length % 2 === 0 ||
      before.split("$").length % 2 === 0
    )
      return null;
    const suggestions = (await links.suggest(match.text.slice(2))).filter(
      // The paragraph that is being written.
      ({ text }) => !text.includes(match.text),
    );
    if (context.aborted || !suggestions.length) return null;
    return {
      from: match.from,
      filter: false,
      options: suggestions.map((paragraph) => ({
        label: plain(paragraph.text) || paragraph.text,
        detail: paragraph.path === path ? "This note" : paragraph.title,
        type: "paragraph",
        section: { name: "Paragraphs", rank: 0 },
        apply: apply(paragraph, path, links, onError),
      })),
    };
  };
}
