import type { EditorView } from "@codemirror/view";
import * as ContextMenu from "@radix-ui/react-context-menu";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Bold,
  BookPlus,
  ChevronRight,
  Clipboard,
  ClipboardType,
  Code,
  Copy,
  Heading,
  Link,
  ListPlus,
  type LucideIcon,
  MessageSquarePlus,
  Scissors,
  Sparkles,
  SpellCheck,
  Superscript,
  Trash2,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import {
  openAssistant,
  useAssistantReady,
} from "@/features/assistant/assistant-store";
import { insertFootnote } from "@/features/editor/extensions/footnotes";
import {
  headingAt,
  type NoteHeading,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import { startRewrite } from "@/features/editor/extensions/rewrite";
import {
  editTableSource,
  reshapeTable,
  type TablePlace,
  tablePlace,
} from "@/features/editor/extensions/tables";
import {
  applyMarkdownFormat,
  keyLabel,
  type LineKind,
  type MarkdownFormat,
  PASTE_PLAIN_KEY,
  turnLinesInto,
} from "@/features/editor/markdown-format";
import { copper } from "@/lib/copper";
import { guessPlatform } from "@/lib/copper/platform";
import { isMacPlatform } from "@/lib/platform";
import type { TableChange } from "../../../shared/table-edit";

const FORMATS: { id: MarkdownFormat; label: string; keys: string }[] = [
  { id: "bold", label: "Bold", keys: "Mod-b" },
  { id: "italic", label: "Italic", keys: "Mod-i" },
  { id: "strike", label: "Strikethrough", keys: "Mod-Shift-x" },
  { id: "code", label: "Code", keys: "Mod-e" },
  { id: "link", label: "Link", keys: "Mod-k" },
];
const KINDS: { id: LineKind; label: string; keys?: string }[] = [
  { id: "text", label: "Text" },
  { id: "heading1", label: "Heading 1", keys: "Mod-1" },
  { id: "heading2", label: "Heading 2", keys: "Mod-2" },
  { id: "heading3", label: "Heading 3", keys: "Mod-3" },
  { id: "list", label: "Bullet list", keys: "Mod-Shift-8" },
  { id: "ordered", label: "Numbered list", keys: "Mod-Shift-7" },
  { id: "task", label: "Task", keys: "Mod-Shift-9" },
  { id: "quote", label: "Quote", keys: "Mod-Shift-." },
];

function Item({
  icon: Icon,
  label,
  hint,
  disabled,
  onSelect,
}: {
  icon?: LucideIcon;
  label: string;
  hint?: string;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <ContextMenu.Item
      className="copper-menu-item copper-menu-item-with-icon"
      disabled={disabled}
      onSelect={onSelect}
    >
      {Icon ? <Icon size={14} strokeWidth={1.75} aria-hidden /> : null}
      {label}
      {hint ? <span className="copper-menu-hint">{hint}</span> : null}
    </ContextMenu.Item>
  );
}

function Submenu({
  icon: Icon,
  label,
  disabled,
  children,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <ContextMenu.Sub>
      <ContextMenu.SubTrigger
        className="copper-menu-item copper-menu-item-with-icon"
        disabled={disabled}
      >
        <Icon size={14} strokeWidth={1.75} aria-hidden />
        {label}
        <ChevronRight className="copper-menu-hint" size={13} aria-hidden />
      </ContextMenu.SubTrigger>
      <ContextMenu.Portal>
        <ContextMenu.SubContent className="copper-menu">
          {children}
        </ContextMenu.SubContent>
      </ContextMenu.Portal>
    </ContextMenu.Sub>
  );
}

interface Target {
  /** The cell that was clicked. */
  table: TablePlace | null;
  selected: string;
  /** A misspelled word that was clicked, with its corrections. */
  spelling?: { from: number; to: number; word: string; words: string[] };
  heading?: NoteHeading;
  readOnly: boolean;
}

function TableItems({
  place,
  writable,
  run,
}: {
  place: TablePlace;
  writable: boolean;
  run: (action: (view: EditorView) => void) => void;
}) {
  const { row, column, rows, columns, align } = place;
  const item = (
    label: string,
    icon: LucideIcon,
    change: TableChange,
    disabled = false,
  ) => (
    <Item
      icon={icon}
      label={label}
      disabled={!writable || disabled}
      onSelect={() => run((view) => reshapeTable(view, place, change))}
    />
  );
  return (
    <>
      {item(
        "Insert row above",
        BetweenHorizontalEnd,
        { kind: "insert-row", at: row },
        row === 0,
      )}
      {item("Insert row below", BetweenHorizontalStart, {
        kind: "insert-row",
        at: row + 1,
      })}
      {item("Insert column left", BetweenVerticalEnd, {
        kind: "insert-column",
        at: column,
      })}
      {item("Insert column right", BetweenVerticalStart, {
        kind: "insert-column",
        at: column + 1,
      })}
      <ContextMenu.Separator className="copper-menu-separator" />
      {(
        [
          ["left", "Align left", AlignLeft],
          ["center", "Align center", AlignCenter],
          ["right", "Align right", AlignRight],
        ] as const
      ).map(([side, label, Icon]) => (
        <Item
          key={side}
          icon={Icon}
          label={label}
          hint={align === side ? "✓" : undefined}
          disabled={!writable}
          onSelect={() =>
            run((view) =>
              reshapeTable(view, place, {
                kind: "align",
                column,
                side: align === side ? "" : side,
              }),
            )
          }
        />
      ))}
      <ContextMenu.Separator className="copper-menu-separator" />
      {item(
        "Delete row",
        Trash2,
        { kind: "delete-row", at: row },
        row === 0 || rows < 2,
      )}
      {item(
        "Delete column",
        Trash2,
        { kind: "delete-column", at: column },
        columns < 2,
      )}
      <ContextMenu.Separator className="copper-menu-separator" />
      <Item
        icon={Code}
        label="Edit as Markdown"
        onSelect={() => run((view) => editTableSource(view, place))}
      />
    </>
  );
}

function SpellingItems({
  spelling: { from, to, word, words },
  writable,
  view,
}: {
  spelling: NonNullable<Target["spelling"]>;
  writable: boolean;
  view: () => EditorView | null;
}) {
  const correct = (insert: string) => {
    const editor = view();
    // The note can change while the menu is open.
    if (editor?.state.sliceDoc(from, to) !== word) return;
    editor.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
      userEvent: "input.spelling",
    });
  };
  return (
    <>
      {words.map((item) => (
        <Item
          key={item}
          icon={SpellCheck}
          label={item}
          disabled={!writable}
          onSelect={() => correct(item)}
        />
      ))}
      {words.length ? null : (
        <Item
          icon={SpellCheck}
          label="No corrections"
          disabled
          onSelect={() => undefined}
        />
      )}
      <Item
        icon={BookPlus}
        label={`Add “${word}” to the dictionary`}
        onSelect={() => void copper.system.addSpellingWord(word)}
      />
      <ContextMenu.Separator className="copper-menu-separator" />
    </>
  );
}

/** The right-click menu of a Markdown editor. */
export function EditorContextMenu({
  view,
  path,
  onLinkToHeading,
  onMakeTask,
  onAnnotations,
  children,
}: {
  view: () => EditorView | null;
  path: string;
  /** Copies a link to a heading of this note. */
  onLinkToHeading: (heading: NoteHeading) => void;
  onAnnotations: (add: boolean) => void;
  onMakeTask: (text: string) => void;
  children: ReactNode;
}) {
  const assistantReady = useAssistantReady();
  const [target, setTarget] = useState<Target | null>(null);
  // Actions that open their own controls must keep the focus they take.
  const keepFocus = useRef(false);
  const mac = isMacPlatform(guessPlatform());

  function open(event: React.MouseEvent) {
    const editor = view();
    // The rewrite controls and search have their own fields.
    if (
      !editor ||
      (event.target as HTMLElement).closest(
        ".copper-rewrite, .cm-panel, .cm-tooltip",
      )
    )
      return;
    const table = tablePlace(event.target as HTMLElement);
    if (table) {
      setTarget({ table, selected: "", readOnly: editor.state.readOnly });
      return;
    }
    const at = editor.posAtCoords({ x: event.clientX, y: event.clientY });
    const { main } = editor.state.selection;
    if (at !== null && (main.empty || at < main.from || at > main.to))
      editor.dispatch({ selection: { anchor: at } });
    const { state } = editor;
    const { from, to } = state.selection.main;
    const headings = noteHeadings(state);
    const clicked = from === to ? state.wordAt(from) : null;
    const word = clicked ? state.sliceDoc(clicked.from, clicked.to) : "";
    const words =
      word && editor.contentDOM.spellcheck
        ? window.copperDesktop?.spelling?.(word)
        : null;
    setTarget({
      table: null,
      selected: state.sliceDoc(from, to),
      heading: headingAt(headings, state.doc.lineAt(from).to),
      readOnly: state.readOnly,
      ...(clicked && words
        ? {
            spelling: {
              from: clicked.from,
              to: clicked.to,
              word,
              words: words.slice(0, 5),
            },
          }
        : {}),
    });
  }

  const act = (run: (editor: EditorView) => void) => () => {
    const editor = view();
    if (editor) run(editor);
  };
  /** Runs after the menu has closed, once the editor has focus again. */
  const clipboard = (command: "cut" | "copy" | "paste" | "paste-plain") =>
    act((editor) => {
      keepFocus.current = true;
      window.setTimeout(() => {
        editor.focus();
        void copper.system.editSelection(command);
      });
    });
  const writable = Boolean(target && !target.readOnly);
  const line = () => {
    const editor = view();
    return editor
      ? editor.state.doc.lineAt(editor.state.selection.main.head).text
      : "";
  };

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild onContextMenu={open}>
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className="copper-menu copper-editor-menu"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!keepFocus.current) view()?.focus();
            keepFocus.current = false;
          }}
        >
          {target?.table ? (
            <TableItems
              place={target.table}
              writable={writable}
              run={(action) =>
                act((editor) => {
                  // The cell takes the focus once the menu has closed.
                  keepFocus.current = true;
                  window.setTimeout(() => action(editor));
                })()
              }
            />
          ) : (
            <>
              {target?.spelling ? (
                <SpellingItems
                  spelling={target.spelling}
                  writable={writable}
                  view={view}
                />
              ) : null}
              <Item
                icon={Scissors}
                label="Cut"
                hint={keyLabel("Mod-X", mac)}
                disabled={!writable || !target?.selected}
                onSelect={clipboard("cut")}
              />
              <Item
                icon={Copy}
                label="Copy"
                hint={keyLabel("Mod-C", mac)}
                disabled={!target?.selected}
                onSelect={clipboard("copy")}
              />
              <Item
                icon={Clipboard}
                label="Paste"
                hint={keyLabel("Mod-V", mac)}
                disabled={!writable}
                onSelect={clipboard("paste")}
              />
              <Item
                icon={ClipboardType}
                label="Paste as plain text"
                hint={keyLabel(PASTE_PLAIN_KEY, mac)}
                disabled={!writable}
                onSelect={clipboard("paste-plain")}
              />
              <ContextMenu.Separator className="copper-menu-separator" />
              <Submenu icon={Bold} label="Format" disabled={!writable}>
                {FORMATS.map(({ id, label, keys }) => (
                  <Item
                    key={id}
                    label={label}
                    hint={keyLabel(keys, mac)}
                    onSelect={act((editor) => applyMarkdownFormat(editor, id))}
                  />
                ))}
              </Submenu>
              <Item
                icon={Superscript}
                label="Insert footnote"
                disabled={!writable}
                onSelect={act((editor) => insertFootnote(editor))}
              />
              <Submenu icon={Heading} label="Turn into" disabled={!writable}>
                {KINDS.map(({ id, label, keys }) => (
                  <Item
                    key={id}
                    label={label}
                    hint={keys && keyLabel(keys, mac)}
                    onSelect={act((editor) => turnLinesInto(editor, id))}
                  />
                ))}
              </Submenu>
              {target?.heading?.id ? (
                <Item
                  icon={Link}
                  label="Copy link to this heading"
                  onSelect={() =>
                    target.heading && onLinkToHeading(target.heading)
                  }
                />
              ) : null}
              <ContextMenu.Separator className="copper-menu-separator" />
              {target?.selected.trim() ? (
                <Item
                  icon={MessageSquarePlus}
                  label="Annotate selection…"
                  onSelect={() => {
                    keepFocus.current = true;
                    onAnnotations(true);
                  }}
                />
              ) : null}
              <Item
                icon={MessageSquarePlus}
                label="Annotations…"
                onSelect={() => {
                  keepFocus.current = true;
                  onAnnotations(false);
                }}
              />
              {assistantReady ? (
                <>
                  <Item
                    icon={Sparkles}
                    label="Rewrite with AI…"
                    disabled={!writable || !target?.selected.trim()}
                    onSelect={act((editor) => {
                      keepFocus.current = startRewrite(editor);
                    })}
                  />
                  <Item
                    icon={Sparkles}
                    label="Explain with AI"
                    disabled={!target?.selected.trim()}
                    onSelect={() => {
                      keepFocus.current = true;
                      openAssistant({
                        kind: "explain",
                        path,
                        quote: target?.selected.trim() ?? "",
                      });
                    }}
                  />
                </>
              ) : null}
              <Item
                icon={ListPlus}
                label="Create issue from text"
                disabled={!(target?.selected.trim() || line().trim())}
                onSelect={() =>
                  onMakeTask(target?.selected.trim() || line().trim())
                }
              />
            </>
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
