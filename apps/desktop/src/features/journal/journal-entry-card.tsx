import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Archive,
  ArchiveRestore,
  Clipboard,
  FileText,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Sparkles,
  SquareKanban,
  Trash2,
} from "lucide-react";
import { memo, useCallback, useSyncExternalStore } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  openAssistant,
  useAssistantReady,
} from "@/features/assistant/assistant-store";
import { JournalTextArea } from "@/features/journal/journal-composer";
import { JournalMarkdown } from "@/features/journal/journal-markdown";
import {
  formatJournalTime,
  formatJournalTimestamp,
} from "@/features/journal/journal-model";
import type { JournalEntry } from "@/lib/copper/journal";

export type JournalSaveResult = JournalEntry | "conflict" | "failed";

/**
 * Unsaved edits live outside the card, so they survive the card unmounting
 * when the entry is archived, moved or deleted by another program.
 */
interface EditDraft {
  vaultId: string;
  path: string;
  draft: string;
  baseHash: string;
  conflict: boolean;
  pending?: symbol;
}

const editDrafts = new Map<string, EditDraft>();
const editListeners = new Map<string, Set<() => void>>();

function writeEdit(key: string, edit: EditDraft | null) {
  if (edit) editDrafts.set(key, edit);
  else editDrafts.delete(key);
  for (const listener of editListeners.get(key) ?? []) listener();
}

function useEditDraft(key: string) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const listeners = editListeners.get(key) ?? new Set<() => void>();
      editListeners.set(key, listeners);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) editListeners.delete(key);
      };
    },
    [key],
  );
  return useSyncExternalStore(subscribe, () => editDrafts.get(key));
}

function editDraftKey(vaultId: string, path: string) {
  return `${vaultId}\u0000${path}`;
}

/** Removes and returns edit drafts whose entry is no longer active. */
export function takeOrphanedJournalEdits(
  vaultId: string,
  activePaths: ReadonlySet<string>,
): string[] {
  const orphaned: string[] = [];
  for (const [key, edit] of editDrafts) {
    if (edit.vaultId !== vaultId || activePaths.has(edit.path)) continue;
    writeEdit(key, null);
    if (edit.draft.trim()) orphaned.push(edit.draft);
  }
  return orphaned;
}

export type JournalEntryAction =
  | "copy"
  | "convert"
  | "promote"
  | "archive"
  | "restore"
  | "delete";

/**
 * Handlers shared by every card. They receive the entry, so the timeline can
 * pass one stable object and unchanged cards skip re-rendering.
 */
export interface JournalEntryHandlers {
  /** Saves only if the file still matches `expectedHash`. */
  onSave: (
    entry: JournalEntry,
    body: string,
    expectedHash: string,
  ) => Promise<JournalSaveResult>;
  onTogglePin: (entry: JournalEntry) => void;
  onToggleTask: (entry: JournalEntry, line: number) => void;
  onAction: (entry: JournalEntry, action: JournalEntryAction) => void;
  onSelectTag: (tag: string) => void;
  onOpenWikilink: (target: string) => void;
}

export const JournalEntryCard = memo(function JournalEntryCard({
  entry,
  busy,
  saveShortcut,
  handlers,
  vaultId,
}: {
  entry: JournalEntry;
  busy: boolean;
  saveShortcut: string;
  handlers: JournalEntryHandlers;
  vaultId: string;
}) {
  const assistantReady = useAssistantReady();
  const onAction = (action: JournalEntryAction) =>
    handlers.onAction(entry, action);
  const draftKey = editDraftKey(vaultId, entry.path);
  const edit = useEditDraft(draftKey);
  const draft = edit?.draft ?? null;
  const baseHash = edit?.baseHash ?? "";
  const conflict = edit?.conflict;
  const editing = draft !== null;
  function setDraft(value: string | null) {
    if (edit)
      writeEdit(draftKey, value === null ? null : { ...edit, draft: value });
  }
  function startEditing() {
    writeEdit(draftKey, {
      vaultId,
      path: entry.path,
      draft: entry.body.replace(/\n$/, ""),
      baseHash: entry.hash,
      conflict: false,
    });
  }
  const edited = entry.updated && entry.updated !== entry.created;
  const totalTasks = entry.openTasks + entry.doneTasks;

  async function save(hash = baseHash) {
    if (
      !edit ||
      edit.pending ||
      busy ||
      !edit.draft.trim() ||
      editDrafts.get(draftKey) !== edit
    )
      return;
    if (!conflict && edit.draft.trimEnd() === entry.body.trimEnd()) {
      setDraft(null);
      return;
    }
    // Remounted cards may continue editing while the original save settles.
    const submitted = { ...edit, baseHash: hash, pending: Symbol() };
    writeEdit(draftKey, submitted);
    const result = await handlers.onSave(entry, edit.draft, hash);
    const current = editDrafts.get(draftKey);
    if (!current || current.pending !== submitted.pending) return;
    // Only advance a newer draft's base if read-back matches our own write.
    const ownWrite =
      typeof result !== "string" &&
      result.body.trimEnd() === submitted.draft.trimEnd();
    if (ownWrite && current === submitted) {
      writeEdit(draftKey, null);
      return;
    }
    writeEdit(draftKey, {
      ...current,
      pending: undefined,
      baseHash: ownWrite ? result.hash : current.baseHash,
      conflict:
        result === "conflict" || (typeof result !== "string" && !ownWrite),
    });
  }

  return (
    <article
      className="copper-journal-entry"
      data-entry-path={entry.path}
      tabIndex={-1}
      data-pinned={entry.pinned || undefined}
      data-archived={entry.archived || undefined}
      data-editing={editing || undefined}
      aria-label={`Journal entry, ${formatJournalTimestamp(entry.created)}`}
    >
      <header className="copper-journal-entry-header">
        {entry.pinned ? (
          <span className="copper-journal-pinned">
            <Pin size={12} strokeWidth={2} aria-hidden />
            Pinned
          </span>
        ) : null}
        <time
          dateTime={entry.created}
          title={formatJournalTimestamp(entry.created)}
        >
          {formatJournalTime(entry.created)}
        </time>
        {edited ? (
          <span
            className="copper-journal-edited"
            title={`Edited ${formatJournalTimestamp(entry.updated)}`}
          >
            · edited
          </span>
        ) : null}
        {totalTasks ? (
          <span
            className="copper-journal-progress"
            data-complete={entry.openTasks === 0 || undefined}
          >
            {entry.doneTasks}/{totalTasks}
          </span>
        ) : null}
        <span className="copper-header-spacer" />
        {!editing ? (
          <div className="copper-journal-entry-actions">
            {!entry.archived ? (
              <>
                <Tooltip content="Edit">
                  <IconButton
                    label="Edit entry"
                    disabled={busy}
                    onClick={startEditing}
                  >
                    <Pencil size={14} strokeWidth={1.75} />
                  </IconButton>
                </Tooltip>
                <Tooltip content={entry.pinned ? "Unpin" : "Pin"}>
                  <IconButton
                    label={entry.pinned ? "Unpin entry" : "Pin entry"}
                    aria-pressed={entry.pinned}
                    disabled={busy}
                    onClick={() => handlers.onTogglePin(entry)}
                  >
                    {entry.pinned ? (
                      <PinOff size={14} strokeWidth={1.75} />
                    ) : (
                      <Pin size={14} strokeWidth={1.75} />
                    )}
                  </IconButton>
                </Tooltip>
              </>
            ) : null}
            <DropdownMenu.Root>
              <Tooltip content="More actions">
                <DropdownMenu.Trigger asChild>
                  <IconButton label="More entry actions" disabled={busy}>
                    <MoreHorizontal size={15} strokeWidth={1.75} />
                  </IconButton>
                </DropdownMenu.Trigger>
              </Tooltip>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="copper-menu" align="end">
                  <MenuItem onSelect={() => onAction("copy")}>
                    <Clipboard size={14} strokeWidth={1.75} />
                    Copy text
                  </MenuItem>
                  {!entry.archived ? (
                    <>
                      <MenuItem onSelect={() => onAction("convert")}>
                        <SquareKanban size={14} strokeWidth={1.75} />
                        Convert to issue
                      </MenuItem>
                      <MenuItem onSelect={() => onAction("promote")}>
                        <FileText size={14} strokeWidth={1.75} />
                        Promote to note
                      </MenuItem>
                      {assistantReady ? (
                        <MenuItem
                          onSelect={() =>
                            openAssistant({ kind: "entry", entry })
                          }
                        >
                          <Sparkles size={14} strokeWidth={1.75} />
                          Suggest tags and issues…
                        </MenuItem>
                      ) : null}
                      <DropdownMenu.Separator className="copper-menu-separator" />
                      <MenuItem onSelect={() => onAction("archive")}>
                        <Archive size={14} strokeWidth={1.75} />
                        Archive
                      </MenuItem>
                    </>
                  ) : (
                    <>
                      <DropdownMenu.Separator className="copper-menu-separator" />
                      <MenuItem onSelect={() => onAction("restore")}>
                        <ArchiveRestore size={14} strokeWidth={1.75} />
                        Restore
                      </MenuItem>
                    </>
                  )}
                  <MenuItem destructive onSelect={() => onAction("delete")}>
                    <Trash2 size={14} strokeWidth={1.75} />
                    Delete…
                  </MenuItem>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        ) : null}
      </header>
      {editing ? (
        <form
          className="copper-journal-editor"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {conflict && entry.hash === baseHash ? (
            <p role="alert">
              This entry changed on disk. Save again to retry loading the latest
              version. Your draft is kept.
            </p>
          ) : conflict ? (
            <div className="copper-journal-conflict" role="alert">
              <p>
                This entry changed on disk while you were editing. The latest
                version is shown below; your text is kept in the editor.
              </p>
              <JournalMarkdown
                source={entry.body}
                tasksDisabled
                vaultId={vaultId}
              />
              <div className="copper-journal-conflict-actions">
                <button
                  type="button"
                  className="copper-text-button"
                  onClick={() => setDraft(null)}
                >
                  Discard my changes
                </button>
                <button
                  type="button"
                  className="copper-task-danger"
                  disabled={busy || Boolean(edit?.pending)}
                  onClick={() => {
                    void save(entry.hash);
                  }}
                >
                  Replace with mine
                </button>
              </div>
            </div>
          ) : null}
          <JournalTextArea
            vaultId={vaultId}
            label="Edit journal entry"
            value={draft}
            onChange={setDraft}
            onSubmit={() => void save()}
            onCancel={() => setDraft(null)}
            disabled={busy}
            autoFocus
          >
            <span className="copper-journal-hint" aria-hidden>
              {saveShortcut} to save · Esc to cancel
            </span>
            <button
              type="button"
              className="copper-text-button"
              onClick={() => setDraft(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="copper-task-primary"
              aria-label="Save changes"
              disabled={busy || Boolean(edit?.pending) || !draft.trim()}
            >
              {busy || edit?.pending ? "Saving…" : "Save"}
            </button>
          </JournalTextArea>
        </form>
      ) : (
        <JournalMarkdown
          source={entry.body}
          vaultId={vaultId}
          tasksDisabled={busy || entry.archived}
          onToggleTask={(line) => handlers.onToggleTask(entry, line)}
          onSelectTag={handlers.onSelectTag}
          onOpenWikilink={handlers.onOpenWikilink}
        />
      )}
    </article>
  );
});

function MenuItem({
  children,
  destructive,
  onSelect,
}: {
  children: React.ReactNode;
  destructive?: boolean;
  onSelect: () => void;
}) {
  return (
    <DropdownMenu.Item
      className={`copper-menu-item copper-menu-item-with-icon${destructive ? " copper-menu-item-danger" : ""}`}
      onSelect={onSelect}
    >
      {children}
    </DropdownMenu.Item>
  );
}
