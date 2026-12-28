import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import {
  bracketMatching,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import {
  Annotation,
  Compartment,
  EditorState,
  Prec,
  Transaction,
} from "@codemirror/state";
import {
  crosshairCursor,
  drawSelection,
  EditorView,
  placeholder as editorPlaceholder,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from "@codemirror/view";
import { editorCommandKeys } from "@/features/editor/editor-commands";
import { copperHighlightStyle } from "@/features/editor/editor-highlight";
import { copperEditorTheme } from "@/features/editor/editor-theme";
import { editorTypography } from "@/features/editor/editor-typography";
import { blockDragHandle } from "@/features/editor/extensions/block-drag-handle";
import { blockMoveKeymap } from "@/features/editor/extensions/block-move";
import { formulaAsker } from "@/features/editor/extensions/calc-blocks";
import { calculations } from "@/features/editor/extensions/calculations";
import { codeLanguage } from "@/features/editor/extensions/code-language";
import {
  type EditorCompletions,
  editorCompletions,
} from "@/features/editor/extensions/completions";
import { dropCap } from "@/features/editor/extensions/drop-cap";
import { dropFiles } from "@/features/editor/extensions/drop-files";
import { fenceBlocksField } from "@/features/editor/extensions/fence-blocks";
import { partOfNote } from "@/features/editor/extensions/focus-range";
import { folding } from "@/features/editor/extensions/folding";
import { formattedCopy } from "@/features/editor/extensions/formatted-copy";
import { frontmatterErrors } from "@/features/editor/extensions/frontmatter-errors";
import { images } from "@/features/editor/extensions/images";
import {
  foldedText,
  lastingFolds,
} from "@/features/editor/extensions/lasting-folds";
import {
  type EditorLink,
  linkClicks,
} from "@/features/editor/extensions/link-clicks";
import { linkPopup } from "@/features/editor/extensions/link-popup";
import {
  type LinkPreview,
  linkPreviews,
} from "@/features/editor/extensions/link-previews";
import { links } from "@/features/editor/extensions/links";
import {
  type EmbedKind,
  embedLoader,
} from "@/features/editor/extensions/live-blocks";
import { livePreview } from "@/features/editor/extensions/live-preview";
import { markdownLanguageSupport } from "@/features/editor/extensions/markdown";
import { performanceMode } from "@/features/editor/extensions/performance-mode";
import {
  type QuietDim,
  quietWriting,
} from "@/features/editor/extensions/quiet-writing";
import { type Rewrite, rewrites } from "@/features/editor/extensions/rewrite";
import { richPaste } from "@/features/editor/extensions/rich-paste";
import { searchReplace } from "@/features/editor/extensions/search";
import { tags } from "@/features/editor/extensions/tags";
import {
  type EditorBoard,
  taskBoards,
} from "@/features/editor/extensions/task-boards";
import { textDirection } from "@/features/editor/extensions/text-direction";
import { wikiLinks } from "@/features/editor/extensions/wiki-links";
import { localImageLoader } from "@/features/editor/image-widget";
import {
  OUTLINE_EVENT,
  SELECTION_EVENT,
} from "@/features/editor/outline-event";
import { privateText } from "@/features/editor/private-mode";
import type { EmbedView } from "@/features/embeds/embed-view";

/** Keys of the editor library that Copper uses for its own commands. */
const APP_KEYS = new Set(["Mod-/", "Shift-Mod-\\"]);
const editorKeymap = defaultKeymap.filter(
  ({ key }) => !key || !APP_KEYS.has(key),
);

/**
 * Closes pairs as they are typed. An apostrophe is left out, because prose has
 * more of them than quotes.
 */
const closingPairs = [
  Prec.highest(
    EditorState.languageData.of(() => [
      { closeBrackets: { brackets: ["(", "[", "{", '"', "`", "```"] } },
    ]),
  ),
  closeBrackets(),
  keymap.of(closeBracketsKeymap),
];

const documentSync = Annotation.define<boolean>();

export interface CreateCopperEditorOptions {
  parent: HTMLElement;
  doc: string;
  path?: string;
  /** Names the note on this computer, to remember its folds. */
  notePlace?: string;
  mode?: "markdown" | "source";
  onDocChanged?: (contents: string) => void;
  loadImage?: (path: string) => Promise<string>;
  /** Turns a question in a calculation into a formula. */
  askFormula?: (question: string, above: string) => Promise<string>;
  /** Shows the note that a line such as `![[Note]]` names. */
  embed?: (target: string, resized: () => void, kind: EmbedKind) => EmbedView;
  onDropPaths?: (paths: string[]) => void;
  /** Images pasted from the clipboard. */
  onPasteImages?: (images: File[]) => void;
  /** Cmd/Ctrl+click on a link. */
  onOpenLink?: (link: EditorLink) => void;
  /** Loads what a link to a note leads to, shown while pointing at it. */
  onPreviewLink?: (link: EditorLink) => Promise<LinkPreview | null>;
  /** What the `/` and `[[` menus offer besides Markdown blocks. */
  completions?: EditorCompletions;
  /** Follows the passage that AI is rewriting. */
  onRewrite?: (rewrite: Rewrite | null) => void;
  /** Draws task boards. Without it they stay Markdown. */
  onBoards?: (boards: readonly EditorBoard[]) => void;
  livePreviewEnabled?: boolean;
  wrapping?: boolean;
  /** Offers answers to sums and keeps them right. On unless it is false. */
  calculate?: boolean;
  /** Marks misspelled words. On unless it is false. */
  spellCheck?: boolean;
  /** A small field: no line handles, folding or `/` menu. */
  compact?: boolean;
  /** Keys of the Vim editor. */
  vim?: boolean;
  ariaLabel?: string;
  placeholder?: string;
}

export function createCopperEditor({
  parent,
  doc,
  path,
  notePlace,
  mode = "markdown",
  onDocChanged,
  onDropPaths,
  onPasteImages,
  onOpenLink,
  onPreviewLink,
  completions: extraCompletions = {},
  onRewrite,
  onBoards,
  loadImage,
  embed,
  askFormula,
  livePreviewEnabled = true,
  wrapping = true,
  calculate = true,
  spellCheck = true,
  compact = false,
  vim = false,
  ariaLabel,
  placeholder,
}: CreateCopperEditorOptions): EditorView {
  const markdown = mode === "markdown";
  const completions = { addImages: onPasteImages, ...extraCompletions };
  const language = new Compartment();
  const presentation = new Compartment();
  const editable = new Compartment();
  const quiet = new Compartment();
  const sums = new Compartment();
  const spelling = new Compartment();
  const modal = new Compartment();
  const veil = new Compartment();
  const state = EditorState.create({
    doc,
    extensions: [
      presentation.of(
        presentationExtensions(
          markdown,
          livePreviewEnabled,
          wrapping,
          completions,
          compact,
          onBoards,
        ),
      ),
      // Its keys come before all others.
      modal.of([]),
      veil.of([]),
      editable.of([]),
      quiet.of([]),
      sums.of(markdown && calculate ? calculations : []),
      spelling.of(spellChecking(markdown && spellCheck)),
      markdown ? [textDirection, formattedCopy] : [],
      EditorState.transactionFilter.of((transaction) =>
        transaction.docChanged &&
        transaction.startState.readOnly &&
        !transaction.annotation(documentSync)
          ? []
          : transaction,
      ),
      highlightActiveLine(),
      history(),
      drawSelection(),
      EditorState.allowMultipleSelections.of(true),
      // Ctrl or Cmd with a click follows links, so Alt adds a cursor.
      EditorView.clickAddsSelectionRange.of((event) => event.altKey),
      rectangularSelection(),
      crosshairCursor(),
      indentOnInput(),
      bracketMatching(),
      markdown ? closingPairs : [],
      syntaxHighlighting(copperHighlightStyle),
      language.of(markdown ? markdownLanguageSupport() : []),
      copperEditorTheme,
      editorTypography(),
      EditorView.contentAttributes.of({
        "aria-label":
          ariaLabel ?? (markdown ? "Markdown editor" : "Source editor"),
      }),
      placeholder ? editorPlaceholder(placeholder) : [],
      markdown ? frontmatterErrors() : [],
      markdown ? fenceBlocksField : [],
      markdown ? codeLanguage : [],
      markdown ? images : [],
      loadImage ? localImageLoader.of(loadImage) : [],
      markdown && askFormula ? formulaAsker.of(askFormula) : [],
      markdown && embed ? embedLoader.of(embed) : [],
      markdown ? wikiLinks : [],
      markdown ? tags : [],
      markdown ? links : [],
      searchReplace(),
      performanceMode,
      // Keeps the line being written above the format bar.
      EditorView.scrollMargins.of((view) =>
        view.dom
          .closest(".copper-editor-document")
          ?.querySelector(".copper-format-bar")
          ? { bottom: 64 }
          : null,
      ),
      markdown && onDropPaths ? dropFiles(onDropPaths) : [],
      markdown ? richPaste(onPasteImages) : [],
      markdown && onRewrite ? rewrites(onRewrite) : [],
      markdown && onOpenLink
        ? [linkClicks(onOpenLink), compact ? [] : linkPopup]
        : [],
      markdown && onPreviewLink ? linkPreviews(onPreviewLink) : [],
      markdown ? editorCommandKeys() : [],
      markdown && !compact ? [partOfNote, foldedText] : [],
      markdown && !compact && notePlace ? lastingFolds(notePlace) : [],
      keymap.of([
        ...(markdown ? blockMoveKeymap : []),
        ...editorKeymap,
        ...historyKeymap,
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged)
          update.view.dom.dispatchEvent(new Event(OUTLINE_EVENT));
        if (update.docChanged || update.selectionSet)
          update.view.dom.dispatchEvent(new Event(SELECTION_EVENT));
        if (
          update.docChanged &&
          !update.transactions.some((transaction) =>
            transaction.annotation(documentSync),
          )
        ) {
          onDocChanged?.(update.state.doc.toString());
        }
      }),
    ],
  });

  const view = new EditorView({ state, parent });
  presentations.set(view, {
    compartment: presentation,
    editable,
    quiet,
    sums,
    spelling,
    modal,
    veil,
    markdown,
    completions,
    compact,
    onBoards,
  });
  if (vim) setCopperEditorVim(view, true);
  if (!markdown && path) {
    void loadSourceLanguage(path).then((support) => {
      if (support && view.dom.isConnected) {
        // Reconfiguring syntax support does not change the document and must
        // never make a newly opened file eligible for autosave.
        view.dispatch({ effects: language.reconfigure(support) });
      }
    });
  }
  return view;
}

async function loadSourceLanguage(path: string) {
  const fileName = path.split("/").at(-1) ?? path;
  const extension = fileName.includes(".")
    ? (fileName.split(".").at(-1)?.toLowerCase() ?? "")
    : "";
  const description = languages.find(
    (candidate) =>
      candidate.extensions.includes(extension) ||
      candidate.filename?.test(fileName),
  );
  return description?.load();
}

const presentations = new WeakMap<
  EditorView,
  {
    compartment: Compartment;
    editable: Compartment;
    quiet: Compartment;
    sums: Compartment;
    spelling: Compartment;
    modal: Compartment;
    veil: Compartment;
    vim?: boolean;
    markdown: boolean;
    completions: EditorCompletions;
    compact: boolean;
    onBoards: CreateCopperEditorOptions["onBoards"];
  }
>();
function presentationExtensions(
  markdown: boolean,
  preview: boolean,
  wrapping: boolean,
  completions: EditorCompletions,
  compact: boolean,
  onBoards: CreateCopperEditorOptions["onBoards"],
) {
  return [
    markdown && preview ? [] : [lineNumbers(), highlightActiveLineGutter()],
    markdown && preview ? livePreview() : [],
    markdown && preview && !compact ? dropCap : [],
    markdown && preview && onBoards ? taskBoards(onBoards) : [],
    markdown ? editorCompletions(completions, preview && !compact) : [],
    markdown && preview && !compact ? blockDragHandle : [],
    markdown && !compact ? folding(!preview) : [],
    wrapping ? EditorView.lineWrapping : [],
  ];
}
export function reconfigureCopperEditor(
  view: EditorView,
  preview: boolean,
  wrapping: boolean,
) {
  const presentation = presentations.get(view);
  if (presentation)
    view.dispatch({
      effects: presentation.compartment.reconfigure(
        presentationExtensions(
          presentation.markdown,
          preview,
          wrapping,
          presentation.completions,
          presentation.compact,
          presentation.onBoards,
        ),
      ),
    });
}

/** Turns answers to sums on or off. */
export function setCopperEditorCalculations(view: EditorView, on: boolean) {
  const presentation = presentations.get(view);
  if (presentation?.markdown)
    view.dispatch({
      effects: presentation.sums.reconfigure(on ? calculations : []),
    });
}

const spellChecking = (on: boolean) =>
  EditorView.contentAttributes.of({ spellcheck: String(on) });

/** Turns the marks under misspelled words on or off. */
export function setCopperEditorSpellCheck(view: EditorView, on: boolean) {
  const presentation = presentations.get(view);
  if (presentation?.markdown)
    view.dispatch({
      effects: presentation.spelling.reconfigure(spellChecking(on)),
    });
}

/** Turns the keys of the Vim editor on or off. They load on first use. */
export function setCopperEditorVim(view: EditorView, on: boolean) {
  const presentation = presentations.get(view);
  if (!presentation || presentation.vim === on) return;
  presentation.vim = on;
  void (on ? import("@/features/editor/extensions/vim-keys") : undefined)?.then(
    ({ vimKeys }) => {
      if (presentation.vim && view.dom.isConnected)
        view.dispatch({ effects: presentation.modal.reconfigure(vimKeys()) });
    },
  );
  if (!on) view.dispatch({ effects: presentation.modal.reconfigure([]) });
}

/** Blurs all text but the sentence being written, or shows it again. */
export function setCopperEditorPrivate(view: EditorView, on: boolean) {
  const presentation = presentations.get(view);
  if (presentation)
    view.dispatch({
      effects: presentation.veil.reconfigure(on ? privateText : []),
    });
}

/** Turns quiet writing on with what to fade, or off with null. */
export function setCopperEditorQuiet(view: EditorView, dim: QuietDim | null) {
  const presentation = presentations.get(view);
  if (presentation)
    view.dispatch({
      effects: [
        presentation.quiet.reconfigure(dim ? quietWriting(dim) : []),
        EditorView.scrollIntoView(view.state.selection.main.head, {
          y: "center",
        }),
      ],
    });
}

export function setCopperEditorReadOnly(view: EditorView, readOnly: boolean) {
  const presentation = presentations.get(view);
  if (presentation)
    view.dispatch({
      effects: presentation.editable.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
}

/** Only what differs, so the cursor and the place on screen stay. */
function changedPart(before: string, after: string) {
  // The editor has no Windows line endings to compare with.
  if (after.includes("\r"))
    return { from: 0, to: before.length, insert: after };
  const least = Math.min(before.length, after.length);
  let start = 0;
  while (start < least && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < least - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++;
  return {
    from: start,
    to: before.length - end,
    insert: after.slice(start, after.length - end),
  };
}

export function syncCopperEditorDocument(view: EditorView, contents: string) {
  const current = view.state.doc.toString();
  if (current === contents) return;
  view.dispatch({
    changes: changedPart(current, contents),
    annotations: [
      Transaction.addToHistory.of(false),
      documentSync.of(true),
      Transaction.remote.of(true),
    ],
  });
}
