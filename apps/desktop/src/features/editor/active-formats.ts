import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import { KIND_MARK, type LineKind } from "@/features/editor/markdown-format";

export type TextFormat = "bold" | "italic" | "strike" | "code" | "link";

export interface ActiveFormats {
  line: LineKind;
  text: ReadonlySet<TextFormat>;
}

const NODES: Record<string, TextFormat> = {
  StrongEmphasis: "bold",
  Emphasis: "italic",
  Strikethrough: "strike",
  InlineCode: "code",
  Link: "link",
};

/** The formats that hold the whole selection, and the kind of its first line. */
export function activeFormats(state: EditorState): ActiveFormats {
  const { from, to } = state.selection.main;
  const text = new Set<TextFormat>();
  // The marks count too: a cursor beside a bold word is still in the bold.
  for (const side of [1, -1] as const) {
    let node: ReturnType<typeof syntaxTree>["topNode"] | null = syntaxTree(
      state,
    ).resolveInner(from, side);
    for (; node; node = node.parent) {
      const format = NODES[node.name];
      if (format && node.from <= from && node.to >= to) text.add(format);
    }
  }
  // A dash or number sign in a code block is only text.
  const line = isPosInFence(state.doc, from, fenceBlocksOf(state))
    ? undefined
    : (Object.keys(KIND_MARK) as (keyof typeof KIND_MARK)[]).find((kind) =>
        KIND_MARK[kind].test(state.doc.lineAt(from).text),
      );
  return { line: line ?? "text", text };
}
