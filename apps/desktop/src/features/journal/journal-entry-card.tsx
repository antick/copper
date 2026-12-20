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
  SquareKanban,
  Trash2,
} from "lucide-react";
import { memo, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { JournalTextArea } from "@/features/journal/journal-composer";
import { JournalMarkdown } from "@/features/journal/journal-markdown";
import {
  formatJournalTime,
  formatJournalTimestamp,
} from "@/features/journal/journal-model";
import type { JournalEntry } from "@/lib/copper/journal";

export type JournalSaveResult = "saved" | "conflict" | "failed";

/**
 * Unsaved edits live outside the card, so they survive the card unmounting
 * when the entry is archived, moved or deleted by another program.
 */
const editDrafts = new Map<
  string,
  { vaultId: string; path: string; draft: string; baseHash: string }
>();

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
    editDrafts.delete(key);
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
  const onAction = (action: JournalEntryAction) =>
    handlers.onAction(entry, action);
  const draftKey = editDraftKey(vaultId, entry.path);
  const stored = editDrafts.get(draftKey);
  const [draft, setDraftState] = useState<string | null>(stored?.draft ?? null);
  // The disk version the draft is based on; saves are refused if it moved.
  const [baseHash, setBaseHashState] = useState(stored?.baseHash ?? "");
  const [conflict, setConflict] = useState(false);
  const editing = draft !== null;
  function remember(next: string | null, hash: string) {
    if (next === null) editDrafts.delete(draftKey);
    else
      editDrafts.set(draftKey, {
        vaultId,
        path: entry.path,
        draft: next,
        baseHash: hash,
      });
  }
  function setDraft(value: string | null) {
    setDraftState(value);
    remember(value, baseHash);
    if (value === null) setConflict(false);
  }
  function setBaseHash(hash: string) {
    setBaseHashState(hash);
    remember(draft, hash);
  }
  function startEditing() {
    const text = entry.body.replace(/\n$/, "");
    setBaseHashState(entry.hash);
    setConflict(false);
    setDraftState(text);
    remember(text, entry.hash);
  }
  const edited = entry.updated && entry.updated !== entry.created;
  const totalTasks = entry.openTasks + entry.doneTasks;

  async function save(hash = baseHash) {
    if (draft === null || !draft.trim()) return;
    if (!conflict && draft.trimEnd() === entry.body.trimEnd()) {
      setDraft(null);
      return;
    }
    const result = await handlers.onSave(entry, draft, hash);
    if (result === "saved") setDraft(null);
    else if (result === "conflict") setConflict(true);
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
              <JournalMarkdown source={entry.body} tasksDisabled />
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
                  disabled={busy}
                  onClick={() => {
                    setBaseHash(entry.hash);
                    void save(entry.hash);
                  }}
                >
                  Replace with mine
                </button>
              </div>
            </div>
          ) : null}
          <JournalTextArea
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
              disabled={busy || !draft.trim()}
            >
              {busy ? "Saving…" : "Save"}
            </button>
          </JournalTextArea>
        </form>
      ) : (
        <JournalMarkdown
          source={entry.body}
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
