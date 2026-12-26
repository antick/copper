import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";

const MOST = 40;
let names: Promise<[name: string, emoji: string][]> | undefined;

/** The names are many, so they load with the first colon. */
const load = () => {
  names ??= import("markdown-it-emoji/lib/data/full.mjs").then(
    ({ default: data }) => Object.entries(data),
  );
  return names;
};

/** Offers emoji for a colon and two letters, such as `:ro`. */
export async function emojiCompletions(
  context: CompletionContext,
): Promise<CompletionResult | null> {
  // A colon after a letter is most often a time, an address or a property.
  const match = context.matchBefore(/(?:^|[\s([{"'*_~])::?[a-z\d_+-]{2,}/i);
  if (!match || match.text.includes("::")) return null;
  const { state } = context;
  if (isPosInFence(state.doc, context.pos, fenceBlocksOf(state))) return null;
  const from = match.from + match.text.indexOf(":");
  const query = match.text.slice(match.text.indexOf(":") + 1).toLowerCase();
  const found = (await load())
    .filter(([name]) => name.includes(query))
    .sort(
      ([a], [b]) =>
        Number(b.startsWith(query)) - Number(a.startsWith(query)) ||
        a.length - b.length ||
        a.localeCompare(b),
    )
    .slice(0, MOST);
  if (!found.length || context.aborted) return null;
  return {
    from,
    filter: false,
    options: found.map(
      ([name, emoji]): Completion => ({
        label: `${emoji}  ${name.replaceAll("_", " ")}`,
        type: "emoji",
        apply: emoji,
      }),
    ),
  };
}
