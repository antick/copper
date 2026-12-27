import type { EditorView } from "@codemirror/view";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Heading,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  type LucideIcon,
  Quote,
  Strikethrough,
  Table2,
} from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import {
  type ActiveFormats,
  activeFormats,
  type TextFormat,
} from "@/features/editor/active-formats";
import { editedCell, markCell } from "@/features/editor/extensions/tables";
import {
  applyMarkdownFormat,
  insertTable,
  type LineKind,
  toggleLines,
  turnLinesInto,
} from "@/features/editor/markdown-format";
import { SELECTION_EVENT } from "@/features/editor/outline-event";
import { guessPlatform } from "@/lib/copper/platform";
import { isMacPlatform } from "@/lib/platform";
import { keyLabel } from "../../../shared/key-names";
import "./format-bar.css";

const STYLES: { id: LineKind; label: string; keys?: string }[] = [
  { id: "text", label: "Text" },
  { id: "heading1", label: "Heading 1", keys: "Mod-1" },
  { id: "heading2", label: "Heading 2", keys: "Mod-2" },
  { id: "heading3", label: "Heading 3", keys: "Mod-3" },
];

interface Action {
  label: string;
  icon: LucideIcon;
  keys?: string;
  /** Undefined for actions that add something instead of formatting. */
  on?: (active: ActiveFormats) => boolean;
  run: (view: EditorView) => void;
  /** What it puts around text in a table cell. */
  mark?: string;
}

const lines = (
  kind: Exclude<LineKind, "text">,
  label: string,
  icon: LucideIcon,
  keys: string,
): Action => ({
  label,
  icon,
  keys,
  on: ({ line }) => line === kind,
  run: (view) => toggleLines(view, kind),
});
const text = (
  format: TextFormat,
  label: string,
  icon: LucideIcon,
  keys: string,
): Action => ({
  label,
  icon,
  keys,
  on: (active) => active.text.has(format),
  run: (view) => applyMarkdownFormat(view, format),
  mark: { bold: "**", italic: "*", strike: "~~", code: "`", link: undefined }[
    format
  ],
});

const GROUPS: Action[][] = [
  [
    lines("task", "Task", ListTodo, "Mod-Shift-9"),
    lines("list", "Bullet list", List, "Mod-Shift-8"),
    lines("ordered", "Numbered list", ListOrdered, "Mod-Shift-7"),
    lines("quote", "Quote", Quote, "Mod-Shift-."),
  ],
  [
    text("bold", "Bold", Bold, "Mod-b"),
    text("italic", "Italic", Italic, "Mod-i"),
    text("strike", "Strikethrough", Strikethrough, "Mod-Shift-x"),
    text("code", "Code", Code, "Mod-e"),
  ],
  [
    { ...text("link", "Link", Link, "Mod-k"), on: undefined },
    { label: "Table", icon: Table2, run: insertTable },
  ],
];

const same = (a: ActiveFormats, b: ActiveFormats) =>
  a.line === b.line &&
  a.text.size === b.text.size &&
  [...a.text].every((format) => b.text.has(format));

/** Formatting controls that float over the bottom of a note. */
export function FormatBar({ view }: { view: EditorView }) {
  const bar = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(() => activeFormats(view.state));
  /** The one button that Tab reaches. Arrow keys move between them. */
  const [stop, setStop] = useState(0);
  const mac = isMacPlatform(guessPlatform());

  useEffect(() => {
    const update = () =>
      setActive((current) => {
        const next = activeFormats(view.state);
        return same(current, next) ? current : next;
      });
    update();
    view.dom.addEventListener(SELECTION_EVENT, update);
    return () => view.dom.removeEventListener(SELECTION_EVENT, update);
  }, [view]);

  function run(action: (view: EditorView) => void, mark?: string) {
    const cell = editedCell(view);
    // A cell holds one line of text, so only marks around words fit in it.
    if (cell) {
      if (mark) markCell(view, cell, mark);
      return;
    }
    // A note is locked for a moment while Copper changes its file.
    if (!view.state.readOnly) action(view);
    if (!editedCell(view)) view.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    const buttons = [
      ...(bar.current?.querySelectorAll<HTMLElement>("[data-at]") ?? []),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape") {
      event.preventDefault();
      view.focus();
      return;
    }
    const last = buttons.length - 1;
    const next = {
      ArrowRight: at >= last ? 0 : at + 1,
      ArrowLeft: at <= 0 ? last : at - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (at < 0 || next === undefined) return;
    event.preventDefault();
    setStop(next);
    buttons[next]?.focus();
  }

  const style = STYLES.find(({ id }) => id === active.line) ?? STYLES[0];
  let index = 0;
  return (
    <div
      ref={bar}
      className="copper-format-bar"
      role="toolbar"
      aria-label="Formatting"
      onKeyDown={onKeyDown}
      // A click must not take the cursor or the selection from the note.
      onMouseDown={(event) => event.preventDefault()}
    >
      <DropdownMenu.Root>
        <Tooltip content="Text style">
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              data-at={0}
              tabIndex={stop === 0 ? 0 : -1}
              aria-label={`Text style: ${style.label}`}
              data-on={active.line.startsWith("heading") || undefined}
              onFocus={() => setStop(0)}
            >
              <Heading size={15} strokeWidth={1.75} aria-hidden />
              <ChevronDown size={11} aria-hidden />
            </button>
          </DropdownMenu.Trigger>
        </Tooltip>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="copper-menu"
            side="top"
            align="start"
            sideOffset={8}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              view.focus();
            }}
          >
            <DropdownMenu.RadioGroup value={style.id}>
              {STYLES.map(({ id, label, keys }) => (
                <DropdownMenu.RadioItem
                  key={id}
                  value={id}
                  className="copper-menu-item copper-menu-item-with-icon"
                  onSelect={() => run((editor) => turnLinesInto(editor, id))}
                >
                  <span className="copper-format-check">
                    <DropdownMenu.ItemIndicator>
                      <Check size={13} aria-hidden />
                    </DropdownMenu.ItemIndicator>
                  </span>
                  {label}
                  {keys ? (
                    <span className="copper-menu-hint">
                      {keyLabel(keys, mac)}
                    </span>
                  ) : null}
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {GROUPS.map((group) => (
        <div key={group[0].label} className="copper-format-group">
          {group.map(({ label, icon: Icon, keys, on, run: action, mark }) => {
            index += 1;
            const at = index;
            return (
              <Tooltip
                key={label}
                content={keys ? `${label} (${keyLabel(keys, mac)})` : label}
              >
                <button
                  type="button"
                  data-at={at}
                  tabIndex={stop === at ? 0 : -1}
                  aria-label={label}
                  aria-pressed={on?.(active)}
                  onFocus={() => setStop(at)}
                  onClick={() => run(action, mark)}
                >
                  <Icon size={15} strokeWidth={1.75} aria-hidden />
                </button>
              </Tooltip>
            );
          })}
        </div>
      ))}
    </div>
  );
}
