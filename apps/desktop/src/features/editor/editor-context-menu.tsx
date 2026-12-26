import type { EditorView } from "@codemirror/view";
import * as ContextMenu from "@radix-ui/react-context-menu";
import {
  Bold,
  ChevronRight,
  Clipboard,
  ClipboardType,
  Copy,
  Heading,
  Link,
  ListPlus,
  type LucideIcon,
  MessageSquarePlus,
  Scissors,
  Sparkles,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import {
  openAssistant,
  useAssistantReady,
} from "@/features/assistant/assistant-store";
import {
  headingAt,
  type NoteHeading,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import { startRewrite } from "@/features/editor/extensions/rewrite";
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
  selected: string;
  heading?: NoteHeading;
  readOnly: boolean;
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
    const at = editor.posAtCoords({ x: event.clientX, y: event.clientY });
    const { main } = editor.state.selection;
    if (at !== null && (main.empty || at < main.from || at > main.to))
      editor.dispatch({ selection: { anchor: at } });
    const { state } = editor;
    const { from, to } = state.selection.main;
    const headings = noteHeadings(state);
    setTarget({
      selected: state.sliceDoc(from, to),
      heading: headingAt(headings, state.doc.lineAt(from).to),
      readOnly: state.readOnly,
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
              onSelect={() => target.heading && onLinkToHeading(target.heading)}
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
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
