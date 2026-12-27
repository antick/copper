import * as Dialog from "@radix-ui/react-dialog";
import { FilePlus2, FileText, Search, SquareTerminal } from "lucide-react";
import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type CommandId,
  commandDefinitions,
  runCommand,
  shortcutLabel,
} from "@/app/commands/registry";
import {
  EDITOR_COMMANDS,
  requestEditorCommand,
} from "@/features/editor/editor-commands";
import { keysOf } from "@/features/shortcuts/shortcut-store";
import { fileName, fileStem } from "@/lib/paths";
import { isMacPlatform } from "@/lib/platform";
import { keyLabel } from "../../../shared/key-names";

export interface PaletteNote {
  path: string;
  title: string;
  snippet?: string;
}

/** Where a note opens: in the usual tab, in one that stays, or beside. */
export type OpenPlace = "here" | "tab" | "side";

interface PaletteItem {
  id: string;
  label: string;
  detail?: string;
  hint?: string;
  icon: ReactNode;
  run: (place: OpenPlace) => void;
}
interface PaletteGroup {
  title: string;
  items: PaletteItem[];
}

const NOTE_LIMIT = 8;
const TEXT_LIMIT = 6;
const COMMAND_LIMIT = 8;
const SEARCH_PAUSE_MS = 150;
const icon = { size: 14, strokeWidth: 1.75, "aria-hidden": true } as const;

const placeOf = (event: {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}): OpenPlace =>
  event.altKey ? "side" : event.ctrlKey || event.metaKey ? "tab" : "here";

/** Every typed word has to appear. Lower is a better match. */
function score(text: string, query: string): number | undefined {
  const name = text.toLowerCase();
  const words = query.split(/\s+/);
  if (!words.every((word) => name.includes(word))) return undefined;
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  return words.every((word) => ` ${name}`.includes(` ${word}`)) ? 2 : 3;
}

function best<T>(
  items: readonly T[],
  query: string,
  textsOf: (item: T) => string[],
  limit: number,
): T[] {
  return items
    .flatMap((item) => {
      const scores = textsOf(item).flatMap((text) => score(text, query) ?? []);
      return scores.length ? [{ item, score: Math.min(...scores) }] : [];
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(({ item }) => item);
}

/**
 * Commands and notes in one list. `first` picks the group on top. A leading
 * `>` leaves only commands.
 */
export function CommandMenu({
  open,
  onClose,
  platform,
  canRenameFile,
  editorCommands = false,
  unavailableCommands = [],
  first = "commands",
  notes = [],
  searchText,
  onOpenNote,
  onCreateNote,
}: {
  open: boolean;
  onClose: () => void;
  platform?: string;
  canRenameFile: boolean;
  /** A note is open for writing. */
  editorCommands?: boolean;
  /** Commands that do not apply to the current workspace or file. */
  unavailableCommands?: readonly CommandId[];
  first?: "commands" | "notes";
  /** Notes by last change, newest first. */
  notes?: readonly PaletteNote[];
  /** Finds notes by their text. */
  searchText?: (query: string) => Promise<PaletteNote[]>;
  onOpenNote?: (path: string, place: OpenPlace) => void;
  onCreateNote?: (title: string) => void;
}) {
  const listId = useId();
  const before = useRef<Element | null>(null);
  const chosen = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ query: string; notes: PaletteNote[] }>({
    query: "",
    notes: [],
  });
  const commandsOnly = input.trimStart().startsWith(">");
  const query = input.trimStart().replace(/^>/, "").trim();
  const needle = query.toLowerCase();

  useEffect(() => {
    if (open) return;
    setInput("");
    setActive(0);
    setFound({ query: "", notes: [] });
  }, [open]);

  useEffect(() => {
    if (!open || !searchText || commandsOnly || query.length < 2) return;
    let current = true;
    const timer = window.setTimeout(() => {
      searchText(query).then(
        (result) => {
          if (current) setFound({ query, notes: result });
        },
        // Titles and commands still work without the index.
        () => undefined,
      );
    }, SEARCH_PAUSE_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [open, searchText, commandsOnly, query]);

  const groups = useMemo<PaletteGroup[]>(() => {
    const noteItem = (note: PaletteNote, detail: string): PaletteItem => ({
      id: `note:${note.path}`,
      label: note.title || fileStem(note.path),
      detail,
      icon: <FileText {...icon} />,
      run: (place) => onOpenNote?.(note.path, place),
    });
    const folderOf = (path: string) =>
      path.slice(0, Math.max(0, path.length - fileName(path).length - 1));
    const available = commandDefinitions.filter(
      (command) =>
        command.id !== "command-palette" &&
        command.id !== "quick-open" &&
        (command.id !== "rename-file" || canRenameFile) &&
        !unavailableCommands.includes(command.id),
    );
    const commands: PaletteGroup = {
      title: "Commands",
      items: (needle
        ? best(
            available,
            needle,
            (command) => [command.label, command.id],
            commandsOnly ? available.length : COMMAND_LIMIT,
          )
        : available
      ).map((command) => ({
        id: command.id,
        label: command.label,
        hint: shortcutLabel(command, platform),
        icon: <SquareTerminal {...icon} />,
        run: () => runCommand(command.id),
      })),
    };
    // They are many, so they only show for what someone types.
    if (needle && editorCommands)
      commands.items.push(
        ...best(
          EDITOR_COMMANDS,
          needle,
          (command) => [command.label],
          COMMAND_LIMIT,
        ).map(({ id, label, keys }) => ({
          id,
          label,
          hint: keyLabel(keysOf(id, keys)[0] ?? "", isMacPlatform(platform)),
          icon: <SquareTerminal {...icon} />,
          run: () => requestEditorCommand(id),
        })),
      );
    if (commandsOnly || !onOpenNote) return [commands];
    const titled = needle
      ? best(
          notes,
          needle,
          (note) => [note.title, fileStem(note.path)],
          NOTE_LIMIT,
        )
      : notes.slice(0, NOTE_LIMIT);
    const shown = new Set(titled.map((note) => note.path));
    const named: PaletteGroup = {
      title: needle ? "Notes" : "Recent notes",
      items: titled.map((note) => noteItem(note, folderOf(note.path))),
    };
    const written: PaletteGroup = {
      title: "In notes",
      items:
        found.query === query
          ? found.notes
              .filter((note) => note.snippet && !shown.has(note.path))
              .slice(0, TEXT_LIMIT)
              .map((note) => noteItem(note, note.snippet ?? ""))
          : [],
    };
    const create: PaletteGroup = {
      title: "Create",
      items:
        query && onCreateNote
          ? [
              {
                id: "create-note",
                label: `Create note “${query}”`,
                icon: <FilePlus2 {...icon} />,
                run: () => onCreateNote(query),
              },
            ]
          : [],
    };
    return (
      first === "notes"
        ? [named, written, commands, create]
        : [commands, named, written, create]
    ).filter((group) => group.items.length > 0);
  }, [
    canRenameFile,
    commandsOnly,
    first,
    found,
    needle,
    notes,
    onCreateNote,
    onOpenNote,
    platform,
    query,
    unavailableCommands,
    editorCommands,
  ]);
  const items = groups.flatMap((group) => group.items);
  const selected = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    if (open)
      document
        .getElementById(`${listId}-${selected}`)
        ?.scrollIntoView?.({ block: "nearest" });
  }, [listId, open, selected]);

  function choose(item: PaletteItem | undefined, place: OpenPlace = "here") {
    if (!item) return;
    chosen.current = true;
    onClose();
    item.run(place);
  }

  let index = -1;
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="copper-command-backdrop" />
        <Dialog.Content
          className="copper-command-menu"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            before.current = document.activeElement;
            event.preventDefault();
            inputRef.current?.focus();
            chosen.current = false;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // What a command focused keeps the focus.
            if (chosen.current && document.activeElement !== document.body)
              return;
            if (before.current instanceof HTMLElement) before.current.focus();
          }}
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <div className="copper-command-input">
            <Search size={15} strokeWidth={1.75} aria-hidden="true" />
            <input
              ref={inputRef}
              value={input}
              role="combobox"
              aria-label="Find a note or command"
              aria-expanded={items.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={
                items.length ? `${listId}-${selected}` : undefined
              }
              autoComplete="off"
              spellCheck={false}
              placeholder="Find a note or run a command"
              onChange={(event) => {
                setInput(event.target.value);
                setActive(0);
              }}
              onKeyDown={(event) => {
                // Enter and arrows belong to the input method while composing.
                if (event.nativeEvent.isComposing) return;
                const last = items.length - 1;
                const move: Record<string, number> = {
                  ArrowDown: selected >= last ? 0 : selected + 1,
                  ArrowUp: selected <= 0 ? last : selected - 1,
                  PageDown: Math.min(last, selected + 8),
                  PageUp: Math.max(0, selected - 8),
                };
                if (Object.hasOwn(move, event.key)) {
                  event.preventDefault();
                  setActive(Math.max(0, move[event.key] ?? 0));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  choose(items[selected], placeOf(event));
                }
              }}
            />
          </div>
          <div className="copper-command-list" role="listbox" id={listId}>
            {groups.map((group) => (
              <div key={group.title} role="group" aria-label={group.title}>
                <div className="copper-command-group" aria-hidden="true">
                  {group.title}
                </div>
                {group.items.map((item) => {
                  index += 1;
                  const at = index;
                  return (
                    <div
                      key={`${group.title}:${item.id}`}
                      id={`${listId}-${at}`}
                      role="option"
                      tabIndex={-1}
                      aria-selected={at === selected}
                      className="copper-command-item"
                      onPointerMove={() => setActive(at)}
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={(event) => choose(item, placeOf(event))}
                    >
                      {item.icon}
                      <span className="copper-command-label">{item.label}</span>
                      {item.detail ? (
                        <span className="copper-command-detail">
                          {item.detail}
                        </span>
                      ) : null}
                      {item.hint ? <kbd>{item.hint}</kbd> : null}
                    </div>
                  );
                })}
              </div>
            ))}
            {items.length === 0 ? (
              <p className="copper-empty">Nothing found.</p>
            ) : null}
          </div>
          <div className="copper-command-footer" aria-hidden="true">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> Move
            </span>
            <span>
              <kbd>↵</kbd> Open
            </span>
            {items[selected]?.id.startsWith("note:") ? (
              <>
                <span>
                  <kbd>{platform === "macos" ? "⌘↵" : "Ctrl+↵"}</kbd> New tab
                </span>
                <span>
                  <kbd>{platform === "macos" ? "⌥↵" : "Alt+↵"}</kbd> To the side
                </span>
              </>
            ) : null}
            <span>
              <kbd>&gt;</kbd> Commands only
            </span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
