import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, RotateCcw, Search, X } from "lucide-react";
import { type Dispatch, useEffect, useMemo, useRef, useState } from "react";
import { WorkspaceTopBar } from "@/components/shell/workspace-top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { PaneResizer } from "@/components/ui/pane-resizer";
import { Tooltip } from "@/components/ui/tooltip";
import {
  JournalComposer,
  type JournalTextAreaHandle,
} from "@/features/journal/journal-composer";
import {
  type JournalEntryAction,
  JournalEntryCard,
} from "@/features/journal/journal-entry-card";
import {
  filterJournalEntries,
  groupJournalEntries,
  journalActivity,
  journalTagTree,
  journalTargetLabel,
  localDayKey,
} from "@/features/journal/journal-model";
import {
  type JournalOpenMode,
  JournalSidebar,
} from "@/features/journal/journal-sidebar";
import {
  activeJournalTab,
  type JournalTabsAction,
  type JournalTabsState,
  journalTabId,
} from "@/features/journal/journal-tabs";
import {
  journalKeys,
  useJournalEntries,
  useJournalMutations,
} from "@/features/journal/queries";
import { TaskMutationError, TaskState } from "@/features/tasks/task-ui";
import { copper } from "@/lib/copper";
import type { JournalEntry } from "@/lib/copper/journal";
import type { JournalTabTarget, JournalView } from "@/lib/copper/settings";
import { isMacPlatform } from "@/lib/platform";
import {
  extractJournalTags,
  journalEntryTitle,
  toggleJournalChecklistLine,
} from "../../../shared/journal";

const PAGE_SIZE = 100;
/** Unsent composer text survives switching workspace modes in a session. */
const drafts = new Map<string, string>();

export type JournalNotice = {
  kind: "info" | "error";
  text: string;
  action?: { label: string; run: () => void };
};

function errorText(error: unknown, fallback: string) {
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message)
      : "";
  return message ? `${fallback}: ${message}` : fallback;
}

function isEditableTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

export function JournalWorkspace({
  vaultId,
  vaultName,
  platform,
  leftCollapsed,
  onToggleLeft,
  tabsState,
  onTabsAction,
  onOpenNote,
  onPromoteToNote,
  onOpenIssue,
}: {
  vaultId: string;
  vaultName?: string;
  platform?: string;
  leftCollapsed: boolean;
  onToggleLeft: () => void;
  tabsState: JournalTabsState;
  onTabsAction: Dispatch<JournalTabsAction>;
  /** Resolves a wikilink to a note and opens it; false when nothing matches. */
  onOpenNote: (target: string) => boolean;
  /** Creates a note from text and opens it in Notes; returns the note path. */
  onPromoteToNote: (title: string, body: string) => Promise<string>;
  onOpenIssue: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const entriesQuery = useJournalEntries(vaultId);
  const mutations = useJournalMutations(vaultId);
  const activeTab = activeJournalTab(tabsState);
  const target = activeTab.target;
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [draft, setDraftState] = useState(() => drafts.get(vaultId) ?? "");
  const [notice, setNotice] = useState<JournalNotice | null>(null);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<JournalEntry | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const composerRef = useRef<JournalTextAreaHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const saveShortcut = isMacPlatform(platform) ? "⌘↵" : "Ctrl+Enter";

  const entries = entriesQuery.data ?? [];
  const visible = useMemo(
    () => filterJournalEntries(entries, target, query),
    [entries, target, query],
  );
  const groups = useMemo(
    () => groupJournalEntries(visible.slice(0, limit), target),
    [visible, limit, target],
  );
  const activity = useMemo(() => journalActivity(entries), [entries]);
  const tags = useMemo(() => journalTagTree(entries), [entries]);
  const counts = useMemo(() => {
    const today = localDayKey(new Date());
    const active = entries.filter((entry) => !entry.archived);
    return {
      all: active.length,
      today: active.filter((entry) => localDayKey(entry.created) === today)
        .length,
      pinned: active.filter((entry) => entry.pinned).length,
      open: active.filter((entry) => entry.openTasks > 0).length,
      archived: entries.length - active.length,
    } satisfies Record<JournalView, number>;
  }, [entries]);
  const archivedView = target.kind === "view" && target.view === "archived";

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchInput), 120);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset paging when the view changes
  useEffect(() => setLimit(PAGE_SIZE), [target, query]);

  useEffect(() => {
    const focusComposer = () => composerRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableTarget(event.target)
      )
        return;
      if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key.toLowerCase() === "c" && !archivedView) {
        event.preventDefault();
        focusComposer();
      }
    };
    window.addEventListener("copper:new-journal-entry", focusComposer);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("copper:new-journal-entry", focusComposer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [archivedView]);

  function setDraft(value: string) {
    drafts.set(vaultId, value);
    setDraftState(value);
  }

  function open(next: JournalTabTarget, mode: JournalOpenMode = "current") {
    setNotice(null);
    if (mode === "tab")
      onTabsAction({ type: "open-pinned", id: journalTabId(), target: next });
    else onTabsAction({ type: "navigate", target: next });
  }

  async function withBusy<T>(id: string, run: () => Promise<T>) {
    setBusyIds((ids) => new Set(ids).add(id));
    try {
      return await run();
    } finally {
      setBusyIds((ids) => {
        const next = new Set(ids);
        next.delete(id);
        return next;
      });
    }
  }

  async function submit() {
    let body = draft.trim();
    if (!body || mutations.create.isPending) return;
    if (target.kind === "tag" && !extractJournalTags(body).includes(target.tag))
      body = `${body}\n\n#${target.tag}`;
    try {
      const created = await mutations.create.mutateAsync(body);
      setDraft("");
      const shown = filterJournalEntries([created], target, "").length > 0;
      setNotice(
        shown
          ? null
          : {
              kind: "info",
              text: "Entry saved to All entries.",
              action: {
                label: "Show",
                run: () => open({ kind: "view", view: "all" }),
              },
            },
      );
      composerRef.current?.focus();
    } catch (error) {
      setNotice({
        kind: "error",
        text: errorText(error, "Couldn’t save the entry"),
      });
    }
  }

  async function update(
    entry: JournalEntry,
    input: { body?: string; pinned?: boolean },
    failure: string,
  ) {
    try {
      await withBusy(entry.id, () =>
        mutations.update.mutateAsync({
          id: entry.id,
          input: { ...input, expectedHash: entry.hash || undefined },
        }),
      );
      return true;
    } catch (error) {
      setNotice({ kind: "error", text: errorText(error, failure) });
      void queryClient.invalidateQueries({
        queryKey: journalKeys.all(vaultId),
      });
      return false;
    }
  }

  async function runAction(entry: JournalEntry, action: JournalEntryAction) {
    setNotice(null);
    if (action === "delete") {
      setPendingDelete(entry);
      return;
    }
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(entry.body.trimEnd());
        setNotice({ kind: "info", text: "Entry text copied." });
      } else if (action === "archive") {
        await withBusy(entry.id, () => mutations.archive.mutateAsync(entry.id));
        setNotice({
          kind: "info",
          text: "Entry archived.",
          action: {
            label: "Undo",
            run: () => void runAction({ ...entry, archived: true }, "restore"),
          },
        });
      } else if (action === "restore") {
        await withBusy(entry.id, () => mutations.restore.mutateAsync(entry.id));
        setNotice({ kind: "info", text: "Entry restored." });
      } else if (action === "convert") {
        const issue = await withBusy(entry.id, async () => {
          const created = await copper.tasks.createIssue(vaultId, {
            title: journalEntryTitle(entry.body),
            body: entry.body,
          });
          await mutations.archive.mutateAsync(entry.id);
          return created;
        });
        void queryClient.invalidateQueries({
          queryKey: ["vault", vaultId, "tasks"],
        });
        setNotice({
          kind: "info",
          text: `Converted to ${issue.id}. The entry was archived.`,
          action: { label: "Open issue", run: () => onOpenIssue(issue.id) },
        });
      } else if (action === "promote") {
        await withBusy(entry.id, () =>
          onPromoteToNote(
            journalEntryTitle(entry.body, "Journal note"),
            entry.body,
          ),
        );
      }
    } catch (error) {
      const labels: Record<JournalEntryAction, string> = {
        copy: "Couldn’t copy the entry",
        archive: "Couldn’t archive the entry",
        restore: "Couldn’t restore the entry",
        convert: "Couldn’t convert the entry",
        promote: "Couldn’t create the note",
        delete: "Couldn’t delete the entry",
      };
      setNotice({ kind: "error", text: errorText(error, labels[action]) });
    }
  }

  async function confirmDelete() {
    const entry = pendingDelete;
    if (!entry) return;
    try {
      await withBusy(entry.id, () => mutations.remove.mutateAsync(entry.id));
      setPendingDelete(null);
      setNotice({ kind: "info", text: "Entry moved to Trash." });
    } catch (error) {
      setPendingDelete(null);
      setNotice({
        kind: "error",
        text: errorText(error, "Couldn’t delete the entry"),
      });
    }
  }

  const title = journalTargetLabel(target);
  const shownCount = visible.length;

  return (
    <div className="copper-panes-journal">
      {!leftCollapsed ? (
        <>
          <JournalSidebar
            platform={platform}
            vaultName={vaultName}
            leftCollapsed={false}
            onToggleLeft={onToggleLeft}
            activity={activity}
            counts={counts}
            tags={tags}
            target={target}
            onOpen={open}
          />
          <PaneResizer
            cssVar="--journal-nav-width"
            min={200}
            max={340}
            lineBelowHeader={isMacPlatform(platform)}
          />
        </>
      ) : null}
      <div className="copper-journal-main">
        <WorkspaceTopBar
          tabs={tabsState.tabs.map((tab) => ({
            id: tab.id,
            label: journalTargetLabel(tab.target),
            preview: tab.preview,
          }))}
          activeId={tabsState.activeTabId}
          tabListLabel="Open Journal tabs"
          onActivateTab={(id) => onTabsAction({ type: "activate", id })}
          onPinTab={(id) => onTabsAction({ type: "pin", id })}
          onCloseTab={(id) => onTabsAction({ type: "close", id })}
          onReorderTab={(from, to) =>
            onTabsAction({ type: "reorder", from, to })
          }
          canGoBack={activeTab.back.length > 0}
          canGoForward={activeTab.forward.length > 0}
          onBack={() => onTabsAction({ type: "back" })}
          onForward={() => onTabsAction({ type: "forward" })}
          onRestoreSidebar={leftCollapsed ? onToggleLeft : undefined}
          firstVisible={leftCollapsed}
          actions={
            <>
              <Tooltip content="New Journal tab">
                <IconButton
                  label="New Journal tab"
                  onClick={() =>
                    onTabsAction({
                      type: "open-preview",
                      id: journalTabId(),
                      target: { kind: "view", view: "all" },
                    })
                  }
                >
                  <Plus size={16} strokeWidth={1.75} />
                </IconButton>
              </Tooltip>
              <Tooltip content="Restore closed Journal tab">
                <IconButton
                  label="Restore closed Journal tab"
                  disabled={tabsState.closed.length === 0}
                  onClick={() => onTabsAction({ type: "reopen" })}
                >
                  <RotateCcw size={15} strokeWidth={1.75} />
                </IconButton>
              </Tooltip>
            </>
          }
        />
        <div className="copper-scroll copper-journal-scroll">
          <div className="copper-journal-column">
            <div className="copper-journal-toolbar">
              <h1>
                {title}
                <span className="copper-journal-count">{shownCount}</span>
              </h1>
              <label className="copper-task-search copper-journal-search">
                <Search size={14} aria-hidden />
                <input
                  ref={searchRef}
                  type="search"
                  aria-label="Search entries"
                  placeholder="Search entries…"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setSearchInput("");
                      event.currentTarget.blur();
                    }
                  }}
                />
                {searchInput ? (
                  <button
                    type="button"
                    className="copper-journal-search-clear"
                    aria-label="Clear search"
                    onClick={() => setSearchInput("")}
                  >
                    <X size={13} aria-hidden />
                  </button>
                ) : (
                  <kbd aria-hidden>/</kbd>
                )}
              </label>
            </div>
            {!archivedView ? (
              <JournalComposer
                ref={composerRef}
                value={draft}
                onChange={setDraft}
                onSubmit={() => void submit()}
                saving={mutations.create.isPending}
                shortcut={saveShortcut}
                defaultTag={target.kind === "tag" ? target.tag : undefined}
              />
            ) : null}
            <div className="copper-journal-notice-slot" aria-live="polite">
              {notice?.kind === "error" ? (
                <TaskMutationError message={notice.text} />
              ) : notice ? (
                <div className="copper-journal-notice" role="status">
                  <span>{notice.text}</span>
                  {notice.action ? (
                    <button
                      type="button"
                      className="copper-text-button"
                      onClick={() => {
                        const action = notice.action;
                        setNotice(null);
                        action?.run();
                      }}
                    >
                      {notice.action.label}
                    </button>
                  ) : null}
                  <IconButton label="Dismiss" onClick={() => setNotice(null)}>
                    <X size={13} strokeWidth={1.75} />
                  </IconButton>
                </div>
              ) : null}
            </div>
            {entriesQuery.isPending ? (
              <TaskState kind="loading" title="Loading Journal" />
            ) : entriesQuery.isError ? (
              <TaskState
                kind="error"
                title="Journal could not be loaded"
                action={
                  <button
                    type="button"
                    className="copper-text-button"
                    onClick={() => void entriesQuery.refetch()}
                  >
                    Retry
                  </button>
                }
              />
            ) : groups.length === 0 ? (
              <TaskState
                kind="empty"
                title={
                  query
                    ? "No entries match your search"
                    : archivedView
                      ? "No archived entries"
                      : entries.length === 0
                        ? "Your Journal is empty"
                        : `No entries in ${title}`
                }
                detail={
                  query
                    ? "Try a different word or clear the search."
                    : entries.length === 0
                      ? "Write your first entry above. It is saved as Markdown in this Vault."
                      : undefined
                }
              />
            ) : (
              <div className="copper-journal-timeline">
                {groups.map((group) => (
                  <section
                    key={group.key}
                    className="copper-journal-day"
                    aria-labelledby={`journal-day-${group.key}`}
                  >
                    <h2 id={`journal-day-${group.key}`}>{group.label}</h2>
                    {group.entries.map((entry) => (
                      <JournalEntryCard
                        key={entry.id}
                        entry={entry}
                        busy={busyIds.has(entry.id)}
                        saveShortcut={saveShortcut}
                        onSave={(body) =>
                          update(entry, { body }, "Couldn’t save the entry")
                        }
                        onTogglePin={() =>
                          void update(
                            entry,
                            { pinned: !entry.pinned },
                            entry.pinned
                              ? "Couldn’t unpin the entry"
                              : "Couldn’t pin the entry",
                          )
                        }
                        onToggleTask={(line) =>
                          void update(
                            entry,
                            {
                              body: toggleJournalChecklistLine(
                                entry.body,
                                line,
                              ),
                            },
                            "Couldn’t update the checklist",
                          )
                        }
                        onAction={(action) => void runAction(entry, action)}
                        onSelectTag={(tag) => open({ kind: "tag", tag })}
                        onOpenWikilink={(name) => {
                          if (!onOpenNote(name))
                            setNotice({
                              kind: "error",
                              text: `No note named “${name}” was found.`,
                            });
                        }}
                      />
                    ))}
                  </section>
                ))}
                {visible.length > limit ? (
                  <button
                    type="button"
                    className="copper-text-button copper-journal-more"
                    onClick={() => setLimit((value) => value + PAGE_SIZE)}
                  >
                    Show {Math.min(PAGE_SIZE, visible.length - limit)} more
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
      <Dialog.Root
        open={pendingDelete !== null}
        onOpenChange={(next) => !next && setPendingDelete(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="copper-task-dialog-overlay" />
          <Dialog.Content className="copper-task-management-dialog">
            <header className="copper-task-composer-header">
              <Dialog.Title>Delete entry</Dialog.Title>
              <Dialog.Close asChild>
                <IconButton label="Close">
                  <X size={16} aria-hidden />
                </IconButton>
              </Dialog.Close>
            </header>
            <Dialog.Description className="copper-task-confirm-copy">
              {pendingDelete
                ? `Delete “${journalEntryTitle(pendingDelete.body)}”? The entry file moves to the system Trash.`
                : null}
            </Dialog.Description>
            <footer className="copper-task-create-actions">
              <Dialog.Close asChild>
                <button type="button" className="copper-text-button">
                  Cancel
                </button>
              </Dialog.Close>
              <button
                type="button"
                className="copper-task-danger"
                disabled={pendingDelete ? busyIds.has(pendingDelete.id) : true}
                onClick={() => void confirmDelete()}
              >
                Delete entry
              </button>
            </footer>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
