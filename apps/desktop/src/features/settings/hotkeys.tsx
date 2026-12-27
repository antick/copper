import { RotateCcw, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  type CommandId,
  commandDefinitions,
  firstKeysOf,
} from "@/app/commands/registry";
import { IconButton } from "@/components/ui/icon-button";
import { EDITOR_COMMANDS } from "@/features/editor/editor-commands";
import { PASTE_PLAIN_KEY } from "@/features/editor/markdown-format";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import {
  parseShortcuts,
  type ShortcutChanges,
} from "@/features/shortcuts/shortcut-store";
import { isMacPlatform } from "@/lib/platform";
import { canBeShortcut, keyLabel, keyOfEvent } from "../../../shared/key-names";
import "./hotkeys.css";

interface Row {
  id: string;
  label: string;
  /** Keys it starts with. */
  first: readonly string[];
  /** What the platform calls those keys. */
  shown: string;
  /** Keys of the editor and of the rest of the app can be the same. */
  place: "app" | "editor";
  /** Used by one view alone, so it can't change here. */
  fixed?: boolean;
}

/** Keys that Tasks and search use in their own way. */
const FIXED = new Set<CommandId>([
  "new-issue",
  "set-issue-status",
  "set-issue-priority",
  "set-issue-labels",
  "next-issue",
  "previous-issue",
  "search-in-file",
  "recent-tab",
]);

export function shortcutRows(mac: boolean): Row[] {
  return [
    ...commandDefinitions.map((command) => ({
      id: command.id,
      label: command.label,
      first: firstKeysOf(command.id),
      shown: mac ? command.shortcut.mac : command.shortcut.default,
      place: "app" as const,
      fixed: FIXED.has(command.id),
    })),
    ...EDITOR_COMMANDS.map(({ id, label, keys }) => ({
      id,
      label,
      first: keys,
      shown: keyLabel(keys[0] ?? "", mac),
      place: "editor" as const,
    })),
    {
      id: "paste-plain",
      label: "Paste as plain text",
      first: [PASTE_PLAIN_KEY],
      shown: keyLabel(PASTE_PLAIN_KEY, mac),
      place: "editor",
      fixed: true,
    },
  ];
}

/** Another command that a key would reach in the same place. */
export function commandWithKey(
  rows: readonly Row[],
  changes: ShortcutChanges,
  row: Row,
  key: string,
): Row | undefined {
  return rows.find(
    (other) =>
      other.id !== row.id &&
      other.place === row.place &&
      (other.id in changes
        ? changes[other.id] === key
        : other.first.includes(key)),
  );
}

export function HotkeysSettings({
  platform,
  place,
}: {
  platform?: string;
  place: Row["place"];
}) {
  const mac = isMacPlatform(platform);
  const settings = useSettings();
  const save = useSaveSettings();
  const rows = useMemo(() => shortcutRows(mac), [mac]);
  const changes = parseShortcuts(settings.shortcuts ?? "");
  const [recording, setRecording] = useState<string>();
  const [hint, setHint] = useState<{ id: string; text: string }>();
  const [query, setQuery] = useState("");

  function store(next: Record<string, string>) {
    save.mutate({
      ...settings,
      shortcuts: Object.keys(next).length ? JSON.stringify(next) : "",
    });
  }
  function record(row: Row, key: string) {
    if (!canBeShortcut(key)) {
      setHint({
        id: row.id,
        text: `Use ${mac ? "⌘ or ⌥" : "Ctrl or Alt"} with another key, or a function key.`,
      });
      return;
    }
    setRecording(undefined);
    const taken = commandWithKey(rows, changes, row, key);
    if (taken?.fixed) {
      setHint({
        id: row.id,
        text: `“${taken.label}” always uses ${keyLabel(key, mac)}.`,
      });
      return;
    }
    // The other command gives its key away.
    store({ ...changes, ...(taken ? { [taken.id]: "" } : {}), [row.id]: key });
    tell(row, taken, key);
  }
  /** Gives a command its first keys back, also when another one took them. */
  function reset(row: Row) {
    const { [row.id]: _gone, ...rest } = changes;
    const taken = rows.find(
      ({ id, place: other }) =>
        other === row.place && row.first.includes(rest[id] ?? ""),
    );
    store(taken ? { ...rest, [taken.id]: "" } : rest);
    tell(row, taken, taken ? rest[taken.id] : "");
  }
  /** Says which command lost its key to another one. */
  function tell(row: Row, taken: Row | undefined, key: string) {
    setHint(
      taken
        ? {
            id: row.id,
            text: `“${taken.label}” used ${keyLabel(key, mac)} and has no shortcut now.`,
          }
        : undefined,
    );
  }
  const wanted = query.trim().toLowerCase();
  const shown = rows.filter(
    (row) =>
      row.place === place &&
      (!wanted ||
        row.label.toLowerCase().includes(wanted) ||
        row.shown.toLowerCase().includes(wanted)),
  );
  return (
    <>
      <div className="copper-hotkey-tools">
        <label>
          <Search size={13} aria-hidden="true" />
          <input
            type="search"
            aria-label={
              place === "app" ? "Find a command" : "Find an editor command"
            }
            placeholder="Find a command"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {rows.some((row) => row.place === place && row.id in changes) ? (
          <button
            type="button"
            className="copper-text-button"
            onClick={() => {
              const mine = new Set(
                rows.filter((row) => row.place === place).map(({ id }) => id),
              );
              setHint(undefined);
              store(
                Object.fromEntries(
                  Object.entries(changes).filter(([id]) => !mine.has(id)),
                ),
              );
            }}
          >
            Reset all
          </button>
        ) : null}
      </div>
      <table className="copper-hotkey-table">
        <thead>
          <tr>
            <th>Command</th>
            <th>Shortcut</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => {
            const changed = row.id in changes;
            const label = changed ? keyLabel(changes[row.id], mac) : row.shown;
            const active = recording === row.id;
            return (
              <tr key={row.id}>
                <td>
                  {row.label}
                  {hint?.id === row.id ? (
                    <p role="status">{hint.text}</p>
                  ) : null}
                </td>
                <td>
                  {row.fixed ? (
                    <span>{label}</span>
                  ) : (
                    <span className="copper-hotkey-edit">
                      <button
                        type="button"
                        className="copper-hotkey-key"
                        data-changed={changed || undefined}
                        aria-label={
                          active
                            ? `Press the new keys for ${row.label}, or Escape to cancel`
                            : `${row.label}: ${label || "no shortcut"}. Change it`
                        }
                        onClick={() => {
                          setHint(undefined);
                          setRecording(row.id);
                        }}
                        onBlur={() => setRecording(undefined)}
                        onKeyDown={(event) => {
                          if (!active || event.key === "Tab") return;
                          event.preventDefault();
                          event.stopPropagation();
                          if (event.key === "Escape") setRecording(undefined);
                          else {
                            const key = keyOfEvent(event.nativeEvent);
                            if (key) record(row, key);
                          }
                        }}
                      >
                        {active ? "Press keys…" : label || "Add"}
                      </button>
                      {label && !active ? (
                        <IconButton
                          label={`Turn off the shortcut of ${row.label}`}
                          onClick={() => {
                            setHint(undefined);
                            store({ ...changes, [row.id]: "" });
                          }}
                        >
                          <X size={13} />
                        </IconButton>
                      ) : null}
                      {changed && !active ? (
                        <IconButton
                          label={`Reset the shortcut of ${row.label}`}
                          onClick={() => reset(row)}
                        >
                          <RotateCcw size={13} />
                        </IconButton>
                      ) : null}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {shown.length ? null : (
        <p className="copper-empty">No command matches.</p>
      )}
    </>
  );
}
