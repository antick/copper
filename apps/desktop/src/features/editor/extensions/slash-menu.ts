import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import { insertFootnote } from "@/features/editor/extensions/footnotes";
import { frontmatterEnd } from "@/features/editor/extensions/live-preview-decorations";
import { requestFormulaEditor } from "@/features/formulas/formula-editor";

import { NEW_BOARD } from "../../../../shared/task-board";

/** Opens once the menu is gone, or it would take the focus back. */
const writeFormula = () => {
  window.setTimeout(requestFormulaEditor);
  return true;
};

const SLASH_ITEMS = [
  { label: "Heading 1", apply: "# ", type: "heading" },
  { label: "Heading 2", apply: "## ", type: "heading" },
  { label: "Heading 3", apply: "### ", type: "heading" },
  { label: "Bullet list", apply: "- ", type: "list" },
  { label: "Numbered list", apply: "1. ", type: "list" },
  { label: "Task", apply: "- [ ] ", type: "task" },
  { label: "Quote", apply: "> ", type: "quote" },
  { label: "Code block", apply: "```\n\n```", type: "code" },
  { label: "Divider", apply: "---\n", type: "divider" },
  {
    label: "Table",
    apply: "| Column | Column |\n| --- | --- |\n|  |  |\n",
    type: "table",
  },
  { label: "Task board", apply: NEW_BOARD, type: "board" },
  { label: "Callout", block: "> [!note]\n> ¦", type: "callout" },
  { label: "Formula", block: "$$\n¦\n$$", type: "formula" },
  { label: "Formula editor", run: writeFormula, type: "formula" },
  {
    label: "Diagram",
    block: "```mermaid\nflowchart LR\n  ¦Start --> End\n```",
    type: "diagram",
  },
  { label: "Calculation", block: "```calc\n¦\n```", type: "calculation" },
  {
    label: "Live list",
    block: "```query\n¦\nshow: list\n```",
    type: "query",
  },
  { label: "Fact card", block: "```card\n¦\n```", type: "card" },
  { label: "Contents", block: "[toc]\n¦", type: "contents" },
  { label: "Footnote", run: insertFootnote, type: "footnote" },
  { label: "Image", type: "image" },
  { label: "Link", insert: "[¦](https://)", type: "link" },
] as const;

/** Where the cursor goes in text that is inserted. */
const CURSOR = "¦";

function putText(view: EditorView, from: number, to: number, text: string) {
  const at = text.indexOf(CURSOR);
  const insert = text.replace(CURSOR, "");
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + (at < 0 ? insert.length : at) },
    userEvent: "input.complete",
    scrollIntoView: true,
  });
}

/** Puts a block on lines of its own, apart from the text around it. */
function putBlock(view: EditorView, from: number, to: number, block: string) {
  const { doc } = view.state;
  const line = doc.lineAt(from);
  const above = line.number > 1 ? doc.line(line.number - 1).text.trim() : "";
  const written = doc.sliceString(line.from, from).trim();
  const rest = doc.sliceString(to, line.to).trim();
  const below = line.number < doc.lines ? doc.line(line.number + 1).text : "";
  const before = written ? "\n\n" : above ? "\n" : "";
  const last = line.to === doc.length && !rest;
  const after = rest ? "\n\n" : below.trim() || last ? "\n" : "";
  putText(
    view,
    written ? from : line.from,
    rest ? to : line.to,
    before + block + after,
  );
}

const slashApply =
  (item: (typeof SLASH_ITEMS)[number], pickImage?: () => void) =>
  (view: EditorView, _: Completion, from: number, to: number) => {
    if ("block" in item) putBlock(view, from, to, item.block);
    else if ("run" in item) {
      view.dispatch({ changes: { from, to } });
      item.run(view);
    } else if ("insert" in item) putText(view, from, to, item.insert);
    else if (pickImage) {
      view.dispatch({ changes: { from, to } });
      pickImage();
    } else putText(view, from, to, "![¦]()");
  };

export interface EditorTemplate {
  name: string;
  /** Reads the template. */
  load: () => Promise<string>;
  /** Fills in its fields, which can ask the user something. */
  fill?: (text: string) => Promise<string>;
}

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;

/**
 * Puts a template where the slash was typed. Its properties only fit at the
 * top of a note, so they are left out when the note already has text.
 */
export function insertTemplate(
  view: EditorView,
  template: string,
  from: number,
  to: number,
) {
  const { doc } = view.state;
  const empty = !(doc.sliceString(0, from) + doc.sliceString(to)).trim();
  const body = template.replace(FRONTMATTER, "").replace(/^\s*\n/, "");
  if (empty) {
    view.dispatch({
      changes: { from: 0, to: doc.length, insert: template },
      selection: { anchor: template.length },
      userEvent: "input.complete",
      scrollIntoView: true,
    });
    return;
  }
  const at = Math.max(from, frontmatterEnd(doc) + 1);
  // Text after the slash on the same line starts a paragraph of its own.
  const rest = doc.sliceString(to, doc.lineAt(to).to);
  const insert = body.replace(/\n+$/, "") + (rest.trim() ? "\n\n" : "");
  view.dispatch({
    changes: { from: at, to: Math.max(at, to), insert },
    selection: { anchor: at + insert.length },
    userEvent: "input.complete",
    scrollIntoView: true,
  });
}

function templateCompletion(
  template: EditorTemplate,
  onError: (error: unknown) => void,
): Completion {
  return {
    label: template.name,
    type: "template",
    section: { name: "Templates", rank: 0 },
    info: () => templatePreview(template),
    apply(view, _completion, from, to) {
      const doc = view.state.doc;
      void template
        .load()
        .then((text) => template.fill?.(text) ?? text)
        .then((text) => {
          // The note can change while the template loads.
          if (view.dom.isConnected && view.state.doc === doc)
            insertTemplate(view, text, from, to);
        })
        .catch(onError);
    },
  };
}

/** What each block looks like as Markdown, for the box beside the menu. */
const EXAMPLES: Record<string, string> = {
  "Heading 1": "# The title of a note",
  "Heading 2": "## A section",
  "Heading 3": "### A part of a section",
  "Bullet list": "- One thing\n- Another thing",
  "Numbered list": "1. First\n2. Second",
  Task: "- [ ] Something to do\n- [x] Something done",
  Quote: "> Words of someone else",
  "Code block": "```js\nconst x = 1;\n```",
  Divider: "A line between two parts",
  Table: "| Name | Day |\n| ---- | --- |\n| Mina | Fri |",
  "Task board": "Columns with cards to drag",
  Callout: "> [!tip] Good to know\n> A colored box.\n\n[!tip]- starts closed.",
  Formula: "$$\nE = mc^2\n$$",
  "Formula editor": "Write a formula the way it looks",
  Diagram: "flowchart LR\n  Start --> End",
  Calculation: "price = 12\nprice * 3 =",
  "Live list": "tag:work has:todo\n\nNotes that match a search",
  Contents: "A list of the headings",
  Footnote: "Words[^1]\n\n[^1]: The note",
  Image: "A picture from this computer",
  Link: "[Words](https://example.com)",
};

function slashExample(label: string) {
  const node = document.createElement("pre");
  node.className = "cm-copper-template-preview";
  node.textContent = EXAMPLES[label] ?? label;
  return node;
}

async function templatePreview(template: EditorTemplate) {
  const node = document.createElement("pre");
  node.className = "cm-copper-template-preview";
  try {
    node.textContent = (await template.load()).trim().slice(0, 600);
  } catch {
    node.textContent = "This template could not be read.";
  }
  return node;
}

export function slashCompletions(
  context: CompletionContext,
  templates: readonly EditorTemplate[] = [],
  onError: (error: unknown) => void = () => undefined,
  pickImage?: () => void,
): CompletionResult | null {
  const match = context.matchBefore(/(^|\s)\/[^\s]*/);
  if (!match) {
    return null;
  }
  const slash = match.text.lastIndexOf("/");
  const from = match.from + slash;
  const query = match.text.slice(slash + 1).toLowerCase();
  const matches = (label: string) => label.toLowerCase().includes(query);
  const options: Completion[] = [
    ...templates
      .filter((template) => matches(template.name))
      .map((template) => templateCompletion(template, onError)),
    ...SLASH_ITEMS.filter((item) => matches(item.label)).map((item) => ({
      label: item.label,
      type: item.type,
      apply: "apply" in item ? item.apply : slashApply(item, pickImage),
      info: () => slashExample(item.label),
      ...(templates.length ? { section: { name: "Blocks", rank: 1 } } : {}),
    })),
  ];
  if (options.length === 0) {
    return null;
  }
  return { from, options, filter: false };
}
