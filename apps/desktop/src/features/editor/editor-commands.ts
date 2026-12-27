/** Every command of the Markdown editor, for keys, menus and the palette. */
import { copyLineDown } from "@codemirror/commands";
import { foldAll, unfoldAll, unfoldCode } from "@codemirror/language";
import { Compartment, type Extension, Prec } from "@codemirror/state";
import { EditorView, keymap, ViewPlugin } from "@codemirror/view";
import { copyAs } from "@/features/editor/copy-as";
import { requestCutAside, requestCuts } from "@/features/editor/cuts-panel";
import {
  narrowToSelection,
  showWholeNote,
  zoomIn,
} from "@/features/editor/extensions/focus-range";
import {
  foldHere,
  foldToLevel,
} from "@/features/editor/extensions/lasting-folds";
import { editLinkHere } from "@/features/editor/extensions/link-popup";
import { FORMATTING_SHORTCUTS } from "@/features/editor/markdown-format";
import { requestNoteCheck } from "@/features/editor/note-check";
import { addVersion } from "@/features/editor/phrase-versions";
import { toggleSidePreview } from "@/features/editor/side-preview";
import {
  changeCase,
  clearFormatting,
  cycleCase,
  deleteBlock,
  deleteSentence,
  duplicateBlock,
  growSelection,
  indentLines,
  moveBySentence,
} from "@/features/editor/text-commands";
import { requestSectionMove } from "@/features/editor/use-section-moves";
import { requestFormulaEditor } from "@/features/formulas/formula-editor";
import {
  keysOf,
  onShortcutsChanged,
  shortcutChanges,
} from "@/features/shortcuts/shortcut-store";
import { guessPlatform } from "@/lib/copper/platform";
import { isMacPlatform } from "@/lib/platform";
import { keyOfEvent } from "../../../shared/key-names";

export interface EditorCommand {
  id: string;
  label: string;
  /** Keys it starts with. */
  keys: readonly string[];
  /** Ends in false to leave the key to the rest of the app. */
  run: (view: EditorView) => boolean;
}

const done = (run: (view: EditorView) => unknown) => (view: EditorView) => {
  run(view);
  return true;
};

const onMac = isMacPlatform(guessPlatform());
/** Option with a letter types a sign on a Mac, so it can't be a shortcut there. */
const sentenceKeys = (letter: string, arrow: string) =>
  onMac ? [`Mod-Alt-${arrow}`] : [`Alt-${letter}`];
/** Command, Shift and a bracket go to another tab on a Mac. */
const foldKeys = (bracket: string) =>
  onMac ? [`Mod-Alt-${bracket}`] : [`Mod-Shift-${bracket}`];

export const EDITOR_COMMANDS: readonly EditorCommand[] = [
  ...FORMATTING_SHORTCUTS.map(({ id, key, label, run }) => ({
    id,
    label,
    keys: [key],
    run,
  })),
  {
    id: "edit-link-here",
    label: "Edit the link at the cursor",
    keys: ["Mod-Alt-k"],
    run: editLinkHere,
  },
  {
    id: "edit-clear-format",
    label: "Clear formatting",
    keys: ["Mod-Shift-0"],
    run: clearFormatting,
  },
  {
    id: "edit-cycle-case",
    label: "Change letter case",
    keys: ["Shift-F3"],
    run: cycleCase,
  },
  {
    id: "edit-upper",
    label: "Capital letters",
    keys: [],
    run: changeCase("upper"),
  },
  {
    id: "edit-lower",
    label: "Small letters",
    keys: [],
    run: changeCase("lower"),
  },
  {
    id: "edit-title-case",
    label: "Title case",
    keys: [],
    run: changeCase("title"),
  },
  {
    id: "edit-sentence-case",
    label: "Sentence case",
    keys: [],
    run: changeCase("sentence"),
  },
  {
    id: "edit-grow-selection",
    label: "Select sentence, then block",
    keys: ["Mod-Shift-a"],
    run: growSelection,
  },
  {
    id: "edit-duplicate-block",
    label: "Duplicate block",
    keys: ["Mod-Shift-d"],
    run: duplicateBlock,
  },
  {
    id: "edit-copy-line",
    label: "Duplicate line",
    keys: [],
    run: copyLineDown,
  },
  {
    id: "edit-delete-block",
    label: "Delete block",
    keys: [],
    run: deleteBlock,
  },
  {
    id: "edit-next-sentence",
    label: "Go to end of sentence",
    keys: sentenceKeys("e", "ArrowRight"),
    run: moveBySentence(1),
  },
  {
    id: "edit-previous-sentence",
    label: "Go to start of sentence",
    keys: sentenceKeys("a", "ArrowLeft"),
    run: moveBySentence(-1),
  },
  {
    id: "edit-delete-sentence",
    label: "Delete sentence",
    keys: ["Alt-Shift-Backspace"],
    run: deleteSentence,
  },
  {
    id: "edit-zoom-in",
    label: "Zoom into section or list item",
    keys: ["Mod-."],
    run: zoomIn,
  },
  {
    id: "edit-narrow",
    label: "Show only the selected lines",
    keys: [],
    run: narrowToSelection,
  },
  {
    id: "edit-whole-note",
    label: "Show the whole note",
    keys: ["Mod-Alt-."],
    run: showWholeNote,
  },
  {
    id: "edit-fold",
    label: "Fold section",
    keys: foldKeys("["),
    run: foldHere,
  },
  {
    id: "edit-unfold",
    label: "Unfold section",
    keys: foldKeys("]"),
    run: unfoldCode,
  },
  { id: "edit-fold-all", label: "Fold everything", keys: [], run: foldAll },
  {
    id: "edit-unfold-all",
    label: "Unfold everything",
    keys: [],
    run: unfoldAll,
  },
  ...[1, 2, 3].map((level) => ({
    id: `edit-fold-${level}`,
    label: `Fold to heading ${level}`,
    keys: [],
    run: foldToLevel(level),
  })),
  {
    id: "edit-side-preview",
    label: "Show Markdown and result side by side",
    keys: ["Mod-Alt-/"],
    run: done(toggleSidePreview),
  },
  {
    id: "edit-check-note",
    label: "Check note for mistakes",
    keys: [],
    run: done(() => requestNoteCheck()),
  },
  {
    id: "edit-check-writing",
    label: "Check writing: long sentences, repeats and fillers",
    keys: [],
    run: done(() => requestNoteCheck("writing")),
  },
  {
    id: "edit-version",
    label: "Write another version of this phrase",
    keys: ["Mod-Alt-v"],
    run: addVersion,
  },
  {
    id: "edit-cut-aside",
    label: "Move to cuts",
    keys: ["Mod-Alt-x"],
    run: done(requestCutAside),
  },
  {
    id: "edit-cuts",
    label: "Show the cuts of this note",
    keys: [],
    run: done(requestCuts),
  },
  {
    id: "edit-formula",
    label: "Write or change a formula",
    keys: ["Mod-Alt-m"],
    run: done(requestFormulaEditor),
  },
  ...(
    [
      ["to-new", "Move section to a new note"],
      ["to-note", "Move section to another note"],
      ["split", "Split note at its headings"],
      ["merge", "Merge note into another note"],
    ] as const
  ).map(([move, label]) => ({
    id: `edit-section-${move}`,
    label,
    keys: [],
    run: done(() => requestSectionMove(move)),
  })),
  {
    id: "edit-copy-plain",
    label: "Copy as plain text",
    keys: [],
    run: done((view) => copyAs(view, "plain")),
  },
  {
    id: "edit-copy-html",
    label: "Copy as HTML",
    keys: [],
    run: done((view) => copyAs(view, "html")),
  },
  {
    id: "edit-copy-markdown",
    label: "Copy as Markdown",
    keys: [],
    run: done((view) => copyAs(view, "markdown")),
  },
];

const EVENT = "copper:editor-command";

/** Runs a command in the editor that has the focus of its workspace. */
export const requestEditorCommand = (id: string) =>
  window.dispatchEvent(new CustomEvent(EVENT, { detail: id }));

/** Runs requested commands in an editor. Returns how to stop. */
export function followEditorCommands(view: () => EditorView | null) {
  const listen = (event: Event) => {
    const target = view();
    const command = EDITOR_COMMANDS.find(
      ({ id }) => id === (event as CustomEvent<string>).detail,
    );
    if (!target || !command) return;
    command.run(target);
    target.focus();
  };
  window.addEventListener(EVENT, listen);
  return () => window.removeEventListener(EVENT, listen);
}

const bindings = () =>
  keymap.of(
    EDITOR_COMMANDS.flatMap(({ id, keys, run }) =>
      keysOf(id, keys).map((key) => ({ key, run })),
    ),
  );

/** The keys of all commands, which follow the user's changes. */
export function editorCommandKeys(): Extension {
  const place = new Compartment();
  return [
    Prec.high(place.of(bindings())),
    // A chosen key is known by its sign, which the editor's own keys miss on
    // some keyboards.
    EditorView.domEventHandlers({
      keydown(event, view) {
        const mac = isMacPlatform(guessPlatform());
        if (event.isComposing || (mac && event.ctrlKey)) return false;
        const pressed = keyOfEvent(event);
        const changes = shortcutChanges();
        const command =
          pressed && EDITOR_COMMANDS.find(({ id }) => changes[id] === pressed);
        return command ? command.run(view) : false;
      },
    }),
    keymap.of([
      { key: "Tab", run: indentLines(false), shift: indentLines(true) },
    ]),
    ViewPlugin.define((view) => ({
      destroy: onShortcutsChanged(() =>
        view.dispatch({ effects: place.reconfigure(bindings()) }),
      ),
    })),
  ];
}
