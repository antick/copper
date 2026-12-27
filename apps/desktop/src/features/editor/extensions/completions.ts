import {
  autocompletion,
  type Completion,
  type CompletionSource,
} from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import { calcCompletions } from "@/features/editor/extensions/calc-blocks";
import { emojiCompletions } from "@/features/editor/extensions/emoji-completions";
import { formulaCompletions } from "@/features/editor/extensions/formula-completions";
import {
  linkCompletions,
  type SuggestLinks,
} from "@/features/editor/extensions/link-completions";
import {
  type ParagraphLinks,
  paragraphCompletions,
} from "@/features/editor/extensions/paragraph-completions";
import {
  type EditorTemplate,
  slashCompletions,
} from "@/features/editor/extensions/slash-menu";

export interface EditorCompletions {
  /** Vault path of the note, for links that need a relative path. */
  path?: string;
  suggestLinks?: SuggestLinks;
  /** Paragraphs that `((` can link to. */
  paragraphs?: ParagraphLinks;
  templates?: () => EditorTemplate[];
  onError?: (error: unknown) => void;
  /** Saves images chosen from the computer and puts them in the note. */
  addImages?: (images: File[]) => void;
}

/** Asks for pictures from the computer. */
function pickImages(add: (images: File[]) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.multiple = true;
  input.onchange = () => {
    const files = [...(input.files ?? [])];
    if (files.length) add(files);
  };
  input.click();
}

/** Path data of the icons in the menu, drawn on a 24px grid. */
const ICONS: Record<string, string> = {
  note: "M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM14 2v6h6M8 13h8M8 17h8",
  heading: "M6 4v16M18 4v16M6 12h12",
  list: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01",
  task: "M9 11l3 3 9-9M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9",
  quote: "M5 5v14M10 8h10M10 12h10M10 16h6",
  code: "M16 18l6-6-6-6M8 6l-6 6 6 6",
  divider: "M4 12h16",
  table: "M3 4h18v16H3zM3 10h18M10 4v16",
  board: "M3 4h5v16H3zM10 4h5v10h-5zM17 4h4v13h-4z",
  callout:
    "M12 9v4M12 17h.01M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  formula: "M18 7V4H6l6 8-6 8h12v-3",
  diagram: "M3 3h7v7H3zM14 14h7v7h-7zM6.5 10v4a3 3 0 0 0 3 3H14",
  calculation:
    "M4 2h16v20H4zM8 6h8M8 11h.01M12 11h.01M16 11h.01M8 16h.01M12 16h.01M16 16h.01",
  contents: "M4 6h16M8 12h12M8 18h12M4 12h.01M4 18h.01",
  footnote:
    "M4 19l8-8M12 19l-8-8M20 12h-4c0-1.5.4-2 1.5-2.5S20 8.3 20 7a1.9 1.9 0 0 0-3.8-.4",
  image:
    "M3 4h18v16H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 16l-5-5L6 20",
  paragraph: "M4 6h16M4 10h16M4 14h16M4 18h9",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  template: "M6 2h12v20H6zM9 7h6M9 11h6M9 15h4",
};
const SVG = "http://www.w3.org/2000/svg";

function icon(completion: Completion) {
  if (completion.type === "formula" && "symbol" in completion) return null;
  // The label starts with the emoji itself.
  if (completion.type === "emoji") return null;
  const node = document.createElement("span");
  node.className = "cm-copper-completion-icon";
  node.setAttribute("aria-hidden", "true");
  const data = ICONS[completion.type ?? ""];
  if (!data) return node;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", data);
  svg.append(path);
  node.append(svg);
  return node;
}

/** Shows what a formula command looks like. */
function symbol(completion: Completion) {
  if (completion.type !== "formula" || !("symbol" in completion)) return null;
  const node = document.createElement("span");
  node.className = "cm-copper-completion-symbol";
  node.setAttribute("aria-hidden", "true");
  node.textContent = String(completion.symbol);
  return node;
}

/** The menus for `/` blocks and templates and for `[[` links. */
export function editorCompletions(
  {
    path,
    suggestLinks,
    paragraphs,
    templates,
    onError,
    addImages,
  }: EditorCompletions,
  slash: boolean,
) {
  const sources: CompletionSource[] = [
    formulaCompletions,
    calcCompletions,
    emojiCompletions,
  ];
  if (slash)
    sources.push((context) =>
      slashCompletions(
        context,
        templates?.() ?? [],
        onError,
        addImages && (() => pickImages(addImages)),
      ),
    );
  if (suggestLinks) sources.push(linkCompletions(suggestLinks, path ?? ""));
  if (paragraphs)
    sources.push(paragraphCompletions(paragraphs, path ?? "", onError));
  return [
    autocompletion({
      override: sources,
      activateOnTyping: true,
      icons: false,
      addToOptions: [
        { render: icon, position: 20 },
        { render: symbol, position: 20 },
      ],
    }),
    menuTheme,
  ];
}

const menuTheme = EditorView.theme({
  ".cm-tooltip.cm-tooltip-autocomplete": {
    zIndex: "60",
    border: "1px solid var(--border-subtle)",
    borderRadius: "10px",
    backgroundColor: "var(--elevated-bg)",
    color: "var(--text-primary)",
    boxShadow: "0 10px 30px rgba(28, 27, 25, 0.16)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    minWidth: "220px",
    maxWidth: "min(420px, 90vw)",
    maxHeight: "min(320px, 45vh)",
    padding: "5px",
    fontFamily: "var(--font-sans, inherit)",
    fontSize: "13px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    display: "flex",
    alignItems: "center",
    gap: "9px",
    padding: "5px 8px",
    borderRadius: "6px",
    lineHeight: "18px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--nav-selected-bg)",
    color: "var(--nav-selected-fg)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > completion-section": {
    display: "block",
    border: "0",
    padding: "8px 8px 4px",
    color: "var(--text-tertiary)",
    fontSize: "10.5px",
    fontWeight: "650",
    letterSpacing: "0.07em",
    opacity: "1",
    textTransform: "uppercase",
  },
  ".cm-copper-completion-icon": {
    display: "inline-flex",
    flex: "none",
    width: "15px",
    height: "15px",
    color: "var(--text-tertiary)",
  },
  ".cm-copper-completion-symbol": {
    flex: "none",
    minWidth: "30px",
    textAlign: "center",
    fontFamily: "KaTeX_Main, serif",
    fontSize: "15px",
  },
  "li[aria-selected] .cm-copper-completion-icon": { color: "inherit" },
  ".cm-copper-completion-icon svg": {
    width: "15px",
    height: "15px",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.75",
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
  ".cm-completionLabel": {
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  ".cm-completionDetail": {
    overflow: "hidden",
    marginLeft: "auto",
    paddingLeft: "14px",
    color: "var(--text-tertiary)",
    fontSize: "11.5px",
    fontStyle: "normal",
    textOverflow: "ellipsis",
  },
  "li[aria-selected] .cm-completionDetail": { color: "inherit" },
  ".cm-tooltip.cm-completionInfo": {
    border: "1px solid var(--border-subtle)",
    borderRadius: "10px",
    backgroundColor: "var(--elevated-bg)",
    color: "var(--text-secondary)",
    margin: "0 6px",
    padding: "10px 12px",
    boxShadow: "0 10px 30px rgba(28, 27, 25, 0.16)",
  },
  ".cm-copper-template-preview": {
    overflow: "hidden",
    maxHeight: "260px",
    margin: "0",
    fontFamily: "var(--font-sans, inherit)",
    fontSize: "12px",
    lineHeight: "1.55",
    whiteSpace: "pre-wrap",
  },
});
