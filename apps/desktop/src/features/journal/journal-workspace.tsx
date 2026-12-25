import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Sparkles, X } from "lucide-react";
import {
  type Dispatch,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { WorkspaceTopBar } from "@/components/shell/workspace-top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { PaneResizer } from "@/components/ui/pane-resizer";
import {
  openAssistant,
  useAssistantReady,
} from "@/features/assistant/assistant-store";
import { JournalFocus } from "@/features/focus/links";
import {
  appendJournalComposerDraft,
  JournalComposerPanel,
  type JournalTextAreaHandle,
} from "@/features/journal/journal-composer";
import {
  type JournalEntryAction,
  JournalEntryCard,
  type JournalEntryHandlers,
  type JournalSaveResult,
  takeOrphanedJournalEdits,
} from "@/features/journal/journal-entry-card";
import {
  filterJournalEntries,
  groupJournalEntries,
  journalActivity,
  journalTagTree,
  journalTargetLabel,
  localDayKey,
} from "@/features/journal/journal-model";
import type { JournalNavigationAction } from "@/features/journal/journal-navigation";
import { JournalSearchField } from "@/features/journal/journal-search";
import { JournalSidebar } from "@/features/journal/journal-sidebar";
import {
  useJournalEntries,
  useJournalMutations,
  useJournalProblems,
} from "@/features/journal/queries";
import { useLocalDay } from "@/features/journal/use-local-day";
import { TaskState } from "@/features/tasks/task-ui";
import { copper } from "@/lib/copper";
import type { JournalEntry } from "@/lib/copper/journal";
import type {
  JournalNavigation,
  JournalTarget,
  JournalView,
} from "@/lib/copper/settings";
import { isMacPlatform } from "@/lib/platform";
import { DOCUMENT_CONFLICT_CODE } from "../../../shared/document-save";
import {
  extractJournalTags,
  journalEntryTitle,
  journalTagMatches,
  normalizeJournalTag,
  toggleJournalChecklistLine,
} from "../../../shared/journal";

const PAGE_SIZE = 100;

// Opening the created note unmounts Journal. Keep failed indexing retries
// available when the user returns to the same Vault in this session.
const pendingNotes = new Map<string, string>();

// A promotion outlives the workspace that started it. Publish immutable
// snapshots so a remounted card stays busy through the final cache refresh.
let activePromotions: ReadonlySet<string> = new Set();
const promotionListeners = new Set<() => void>();

function promotionKey(vaultId: string, entry: JournalEntry) {
  return `${vaultId}\u0000${entry.path}\u0000${entry.hash}`;
}

function subscribePromotions(listener: () => void) {
  promotionListeners.add(listener);
  return () => {
    promotionListeners.delete(listener);
  };
}

function setPromoting(key: string, active: boolean) {
  const next = new Set(activePromotions);
  if (active) next.add(key);
  else next.delete(key);
  activePromotions = next;
  for (const listener of promotionListeners) listener();
}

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

/** Keys typed into fields, menus or dialogs are not workspace shortcuts. */
function isEditableTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
      target.closest('[role="menu"], [role="dialog"], [role="alertdialog"]') !==
        null)
  );
}

export function JournalWorkspace({
  vaultId,
  vaultName,
  platform,
  leftCollapsed,
  onToggleLeft,
  navigation,
  onNavigate,
  onOpenNote,
  onCreateNote,
  onOpenNotePath,
  onOpenIssue,
  revealPath,
  onRevealed,
  calendar,
  onCalendarChange,
}: {
  vaultId: string;
  vaultName?: string;
  platform?: string;
  leftCollapsed: boolean;
  onToggleLeft: () => void;
  navigation: JournalNavigation;
  onNavigate: Dispatch<JournalNavigationAction>;
  /** Resolves a wikilink to a note and opens it; false when nothing matches. */
  onOpenNote: (target: string) => boolean;
  /** Opens an exact Vault path without interpreting wikilink syntax. */
  onOpenNotePath: (path: string) => void;
  onCreateNote: (title: string, body: string) => Promise<string>;
  onOpenIssue: (id: string) => void;
  /** An entry to scroll to and focus, from a link in a note. */
  revealPath?: string;
  onRevealed?: () => void;
  /** The sidebar shows a month calendar in place of the activity grid. */
  calendar?: boolean;
  onCalendarChange?: (calendar: boolean) => void;
}) {
  const assistantReady = useAssistantReady();
  const queryClient = useQueryClient();
  const entriesQuery = useJournalEntries(vaultId);
  const problemsQuery = useJournalProblems(vaultId);
  const problems = problemsQuery.data ?? [];
  const mutations = useJournalMutations(vaultId);
  const target = navigation.target;
  // A numeric parent such as 2026/work's "2026" is a filter, but #2026
  // alone is an issue reference. Never append a tag that changes on parse.
  const filterOnly =
    target.kind === "tag" && normalizeJournalTag(target.tag) !== target.tag;
  const defaultTag =
    target.kind === "tag" && !filterOnly ? target.tag : undefined;
  const [searchVersion, setSearchVersion] = useState(0);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<JournalNotice | null>(null);
  const promotions = useSyncExternalStore(
    subscribePromotions,
    () => activePromotions,
  );
  const [busyPaths, setBusyPaths] = useState<ReadonlySet<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<JournalEntry | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const composerRef = useRef<JournalTextAreaHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  // Set after a delete: where focus goes when the dialog closes.
  const focusAfterDialog = useRef<string | null>(null);
  const saveShortcut = isMacPlatform(platform) ? "⌘↵" : "Ctrl+Enter";

  const entries = entriesQuery.data ?? [];
  // Date-based views (Today, day labels, heatmap, streak) follow the clock.
  const now = useLocalDay();
  const visible = useMemo(
    () => filterJournalEntries(entries, target, query, now),
    [entries, target, query, now],
  );
  const { groups, hidden } = useMemo(
    () => groupJournalEntries(visible, target, now, limit),
    [visible, limit, target, now],
  );
  const activity = useMemo(() => journalActivity(entries, now), [entries, now]);
  const tags = useMemo(() => journalTagTree(entries), [entries]);
  const counts = useMemo(() => {
    const today = localDayKey(now);
    const active = entries.filter((entry) => !entry.archived);
    return {
      all: active.length,
      today: active.filter((entry) => localDayKey(entry.created) === today)
        .length,
      pinned: active.filter((entry) => entry.pinned).length,
      open: active.filter((entry) => entry.openTasks > 0).length,
      archived: entries.length - active.length,
    } satisfies Record<JournalView, number>;
  }, [entries, now]);
  const archivedView = target.kind === "view" && target.view === "archived";

  // An entry being edited was archived, moved or deleted elsewhere: keep the
  // unsaved text by moving it into the composer.
  useEffect(() => {
    if (!entriesQuery.data) return;
    const active = new Set(
      entriesQuery.data
        .filter((entry) => !entry.archived)
        .map((entry) => entry.path),
    );
    const orphaned = takeOrphanedJournalEdits(vaultId, active);
    if (!orphaned.length) return;
    for (const text of orphaned) appendJournalComposerDraft(vaultId, text);
    setNotice({
      kind: "info",
      text: "An entry you were editing was archived or deleted elsewhere. Your unsaved text was moved to the composer.",
    });
  }, [entriesQuery.data, vaultId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset paging when the view changes
  useEffect(() => setLimit(PAGE_SIZE), [target, query]);

  const pendingCapture = useRef(false);
  useEffect(() => {
    if (!archivedView && pendingCapture.current) {
      pendingCapture.current = false;
      composerRef.current?.focus();
    }
    const focusComposer = () => {
      if (!archivedView) return composerRef.current?.focus();
      pendingCapture.current = true;
      setNotice(null);
      onNavigate({ type: "navigate", target: { kind: "view", view: "all" } });
    };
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
  }, [archivedView, onNavigate]);

  function open(next: JournalTarget) {
    setNotice(null);
    onNavigate({ type: "navigate", target: next });
  }

  async function withBusy<T>(path: string, run: () => Promise<T>) {
    setBusyPaths((paths) => new Set(paths).add(path));
    try {
      return await run();
    } finally {
      setBusyPaths((paths) => {
        const next = new Set(paths);
        next.delete(path);
        return next;
      });
    }
  }

  async function submit(text: string): Promise<boolean> {
    let body = text.trimEnd();
    if (!body || mutations.create.isPending) return false;
    if (defaultTag && !journalTagMatches(extractJournalTags(body), defaultTag))
      body = `${body}\n\n#${defaultTag}`;
    try {
      const created = await mutations.create.mutateAsync(body);
      const shown =
        filterJournalEntries([created], target, query, now).length > 0;
      setNotice(
        shown
          ? null
          : {
              kind: "info",
              text: "Entry saved to All entries.",
              action: {
                label: "Show",
                run: () => {
                  setQuery("");
                  setSearchVersion((version) => version + 1);
                  open({ kind: "view", view: "all" });
                },
              },
            },
      );
      composerRef.current?.focus();
      return true;
    } catch (error) {
      setNotice({
        kind: "error",
        text: errorText(error, "Couldn’t save the entry"),
      });
      return false;
    }
  }

  async function update(
    entry: JournalEntry,
    input: { body?: string; pinned?: boolean },
    failure: string,
    options: { expectedHash?: string; inlineConflict?: boolean } = {},
  ): Promise<JournalSaveResult> {
    const expectedHash = options.expectedHash ?? entry.hash;
    try {
      return await withBusy(entry.path, () =>
        mutations.update.mutateAsync({
          path: entry.path,
          input: { ...input, expectedHash },
        }),
      );
    } catch (error) {
      if ((error as { code?: string }).code === DOCUMENT_CONFLICT_CODE) {
        // The editor shows the latest version and asks what to keep.
        if (options.inlineConflict) return "conflict";
        setNotice({
          kind: "error",
          text: `${failure}: the entry changed on disk. Try again on the latest version.`,
        });
        return "conflict";
      }
      setNotice({ kind: "error", text: errorText(error, failure) });
      return "failed";
    }
  }

  /** The entry shown after `path` in the timeline, or before it if last. */
  function neighbourPath(path: string): string | null {
    const paths = Array.from(
      timelineRef.current?.querySelectorAll<HTMLElement>("[data-entry-path]") ??
        [],
      (element) => element.dataset.entryPath ?? "",
    );
    const index = paths.indexOf(path);
    if (index < 0) return null;
    return paths[index + 1] ?? paths[index - 1] ?? null;
  }

  /**
   * After an entry leaves the timeline its controls are gone; move keyboard
   * focus to its neighbour, or to the composer when none is left.
   */
  function focusAfterRemoval(path: string | null) {
    window.requestAnimationFrame(() => {
      const target = path
        ? Array.from(
            timelineRef.current?.querySelectorAll<HTMLElement>(
              "[data-entry-path]",
            ) ?? [],
          ).find((element) => element.dataset.entryPath === path)
        : undefined;
      if (target) target.focus();
      else if (composerRef.current) composerRef.current.focus();
      else searchRef.current?.focus();
    });
  }

  // Indexing a missing path successfully removes its stale row. Check the
  // file itself before navigating to a previously created note.
  async function verifyPromotedNote(
    entry: JournalEntry,
    key: string,
    path: string,
  ) {
    try {
      await copper.files.read(vaultId, path);
      return true;
    } catch (error) {
      if ((error as { code?: string })?.code === "not_found") {
        setNotice({
          kind: "error",
          text: `Couldn’t find ${path}. It may have been moved, renamed or deleted. Restore it and retry, or create a new note.`,
          action: {
            label: "Create new note",
            run: () => {
              const current = latest.current.entries.find(
                (row) => row.path === entry.path,
              );
              if (
                current?.hash !== entry.hash ||
                pendingNotes.get(key) !== path
              ) {
                setNotice({
                  kind: "info",
                  text: "The entry changed. Promote it again from the timeline.",
                });
                return;
              }
              void latest.current.runAction(current, "promote", true);
            },
          },
        });
      } else {
        setNotice({
          kind: "error",
          text: errorText(
            error,
            `Couldn’t read ${path}. Promote again to retry`,
          ),
        });
      }
      return false;
    }
  }

  async function runAction(
    entry: JournalEntry,
    action: JournalEntryAction,
    createNewNote = false,
  ) {
    setNotice(null);
    if (action === "delete") {
      setPendingDelete(entry);
      return;
    }
    const next = neighbourPath(entry.path);
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(entry.body.trimEnd());
        setNotice({ kind: "info", text: "Entry text copied." });
      } else if (action === "archive") {
        const archived = await withBusy(entry.path, () =>
          mutations.archive.mutateAsync({ path: entry.path }),
        );
        focusAfterRemoval(next);
        setNotice({
          kind: "info",
          text: "Entry archived.",
          action: {
            label: "Undo",
            run: () => void runAction(archived, "restore"),
          },
        });
      } else if (action === "restore") {
        await withBusy(entry.path, () =>
          mutations.restore.mutateAsync(entry.path),
        );
        focusAfterRemoval(next);
        setNotice({ kind: "info", text: "Entry restored." });
      } else if (action === "convert") {
        // Two steps: create the issue, then archive the entry. If the second
        // step fails the issue still exists, so say so instead of inviting a
        // retry that would create a duplicate issue.
        const issue = await withBusy(entry.path, () =>
          copper.tasks.createIssue(vaultId, {
            title: journalEntryTitle(entry.body),
            journalSource: `${entry.path}@${entry.hash}`,
            body: entry.body,
          }),
        );
        void queryClient.invalidateQueries({
          queryKey: ["vault", vaultId, "tasks"],
        });
        const openIssue = {
          label: "Open issue",
          run: () => onOpenIssue(issue.id),
        };
        try {
          await withBusy(entry.path, () =>
            mutations.archive.mutateAsync({
              path: entry.path,
              expectedHash: entry.hash,
            }),
          );
          focusAfterRemoval(next);
          setNotice({
            kind: "info",
            text: `Converted to ${issue.id}. The entry was archived.`,
            action: openIssue,
          });
        } catch (error) {
          setNotice({
            kind: "error",
            text: errorText(
              error,
              `Created ${issue.id}, but the entry was not archived`,
            ),
            action: openIssue,
          });
        }
      } else if (action === "promote") {
        const key = promotionKey(vaultId, entry);
        if (activePromotions.has(key)) return;
        const request = ++navigationRequest.current;
        setPromoting(key, true);
        try {
          const pending = createNewNote ? undefined : pendingNotes.get(key);
          const path =
            pending ??
            (await onCreateNote(
              journalEntryTitle(entry.body, "Journal note"),
              entry.body,
            ));
          try {
            await copper.search.indexFile(vaultId, path);
          } catch (error) {
            pendingNotes.set(key, path);
            setNotice({
              kind: "error",
              text: errorText(
                error,
                `Created ${path}, but indexing failed. Promote again to retry indexing`,
              ),
              action: {
                label: "Open note",
                run: () =>
                  void withBusy(entry.path, async () => {
                    const openRequest = ++navigationRequest.current;
                    if (
                      (await verifyPromotedNote(entry, key, path)) &&
                      openRequest === navigationRequest.current
                    )
                      onOpenNotePath(path);
                  }),
              },
            });
            return;
          }
          if (pending && !(await verifyPromotedNote(entry, key, path))) return;
          pendingNotes.delete(key);
          await queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });
          if (request === navigationRequest.current) onOpenNotePath(path);
        } finally {
          setPromoting(key, false);
        }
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
    const next = neighbourPath(entry.path);
    try {
      await withBusy(entry.path, () =>
        mutations.remove.mutateAsync(entry.path),
      );
      focusAfterDialog.current = next ?? "";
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

  // Finish file work even if the user has moved on, but never navigate
  // from an unmounted workspace or supersede a newer note request.
  const navigationRequest = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: changing views also cancels pending navigation
  useLayoutEffect(() => {
    return () => {
      navigationRequest.current += 1;
    };
  }, [target]);

  // One stable handler object for every card; it always calls the latest
  // closures, so memoised cards re-render only when their entry changes.
  const latest = useRef({
    entries,
    update,
    runAction,
    open,
    onOpenNote,
    onOpenNotePath,
    setNotice,
  });
  latest.current = {
    entries,
    update,
    runAction,
    open,
    onOpenNote,
    onOpenNotePath,
    setNotice,
  };
  const cardHandlers = useMemo<JournalEntryHandlers>(
    () => ({
      onSave: (entry, body, hash) =>
        latest.current.update(entry, { body }, "Couldn’t save the entry", {
          expectedHash: hash,
          inlineConflict: true,
        }),
      onTogglePin: (entry) =>
        void latest.current.update(
          entry,
          { pinned: !entry.pinned },
          entry.pinned ? "Couldn’t unpin the entry" : "Couldn’t pin the entry",
        ),
      onToggleTask: (entry, line) =>
        void latest.current.update(
          entry,
          { body: toggleJournalChecklistLine(entry.body, line) },
          "Couldn’t update the checklist",
        ),
      onAction: (entry, action) => void latest.current.runAction(entry, action),
      onSelectTag: (tag) => latest.current.open({ kind: "tag", tag }),
      onOpenWikilink: async (name) => {
        const request = ++navigationRequest.current;
        if (latest.current.onOpenNote(name)) return;
        const title = name.split("#")[0].trim();
        try {
          const path =
            title && (await copper.search.notePathByTitle(vaultId, title));
          if (request !== navigationRequest.current) return;
          if (path) {
            latest.current.onOpenNotePath(path);
            return;
          }
        } catch (error) {
          if (request === navigationRequest.current)
            latest.current.setNotice({
              kind: "error",
              text: errorText(error, "Couldn’t look up the note"),
            });
          return;
        }

        latest.current.setNotice({
          kind: "error",
          text: `No note named “${name}” was found.`,
        });
      },
    }),
    [vaultId],
  );

  const title = journalTargetLabel(target);
  const shownCount = visible.length;

  function summarize() {
    if (!visible.length) return;
    openAssistant({
      kind: "entries",
      title: query.trim() ? `${title}, “${query.trim()}”` : title,
      entries: visible,
    });
  }
  const summarizeRef = useRef(summarize);
  summarizeRef.current = summarize;
  useEffect(() => {
    const run = () => summarizeRef.current();
    window.addEventListener("copper:summarize-journal", run);
    return () => window.removeEventListener("copper:summarize-journal", run);
  }, []);

  // Show an entry that a link points at, however far down it is.
  const loaded = !entriesQuery.isPending;
  useEffect(() => {
    if (!revealPath || !loaded) return;
    const index = visible.findIndex((entry) => entry.path === revealPath);
    if (index < 0) {
      if (query) {
        setQuery("");
        setSearchVersion((version) => version + 1);
        return;
      }
      setNotice({
        kind: "error",
        text: "That Journal entry no longer exists here. It may have been archived or deleted.",
      });
    } else if (index >= limit) {
      setLimit(index + 1);
      return;
    } else {
      const card = Array.from(
        timelineRef.current?.querySelectorAll<HTMLElement>(
          "[data-entry-path]",
        ) ?? [],
      ).find((element) => element.dataset.entryPath === revealPath);
      card?.focus();
      card?.scrollIntoView({ block: "center" });
    }
    onRevealed?.();
  }, [revealPath, loaded, visible, limit, query, onRevealed]);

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
            calendar={calendar}
            onCalendarChange={onCalendarChange}
            today={localDayKey(now)}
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
          title={title}
          canGoBack={navigation.back.length > 0}
          canGoForward={navigation.forward.length > 0}
          onBack={() => onNavigate({ type: "back" })}
          onForward={() => onNavigate({ type: "forward" })}
          onRestoreSidebar={leftCollapsed ? onToggleLeft : undefined}
          firstVisible={leftCollapsed}
        />
        <div className="copper-scroll copper-journal-scroll">
          <div className="copper-journal-column">
            <div className="copper-journal-toolbar">
              <h1>
                {title}
                <span className="copper-journal-count">{shownCount}</span>
              </h1>
              <JournalSearchField
                key={searchVersion}
                ref={searchRef}
                onQueryChange={setQuery}
              />
              {assistantReady ? (
                <button
                  type="button"
                  className="copper-text-button copper-journal-summarize"
                  disabled={shownCount === 0}
                  onClick={summarize}
                >
                  <Sparkles size={14} strokeWidth={1.75} aria-hidden />
                  Summarize
                </button>
              ) : null}
            </div>
            {!archivedView && <JournalFocus />}
            {!archivedView ? (
              <JournalComposerPanel
                ref={composerRef}
                draftKey={vaultId}
                onSubmit={submit}
                saving={mutations.create.isPending}
                shortcut={saveShortcut}
                defaultTag={filterOnly ? null : defaultTag}
              />
            ) : null}
            {problemsQuery.isError ? (
              <div
                role="alert"
                className="copper-task-error copper-journal-notice"
              >
                <span>Couldn’t check for unreadable Journal files.</span>
                <button
                  type="button"
                  className="copper-text-button"
                  disabled={problemsQuery.isFetching}
                  onClick={() => void problemsQuery.refetch()}
                >
                  Retry loading warnings
                </button>
              </div>
            ) : null}
            {problems.length ? (
              <details className="copper-journal-problems">
                <summary>
                  <AlertTriangle size={14} aria-hidden />
                  {problems.length === 1
                    ? "1 Journal file couldn’t be read"
                    : `${problems.length} Journal files couldn’t be read`}
                </summary>
                <p>
                  These files are in the Journal folder but are not shown. Fix
                  or move them, and they will appear once readable.
                </p>
                <ul>
                  {problems.map((problem) => (
                    <li key={problem.path}>
                      <code>{problem.path}</code>
                      <span>{problem.reason}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <div className="copper-journal-notice-slot" aria-live="polite">
              {mutations.indexPending ? (
                <div
                  className="copper-task-error copper-journal-notice"
                  role="alert"
                >
                  <AlertTriangle size={14} aria-hidden />
                  <span>Changes saved to disk, but indexing failed.</span>
                  <button
                    type="button"
                    className="copper-text-button"
                    disabled={mutations.repairing}
                    onClick={() =>
                      mutations.repair.mutate(undefined, {
                        onSuccess: () =>
                          setNotice(
                            (current) =>
                              current ?? {
                                kind: "info",
                                text: "Entry indexed.",
                              },
                          ),
                      })
                    }
                  >
                    Retry indexing
                  </button>
                </div>
              ) : null}
              {notice ? (
                <div
                  className={
                    notice.kind === "error"
                      ? "copper-task-error copper-journal-notice"
                      : "copper-journal-notice"
                  }
                  role={notice.kind === "error" ? "alert" : "status"}
                >
                  {notice.kind === "error" ? (
                    <AlertTriangle size={14} aria-hidden />
                  ) : null}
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
              <div className="copper-journal-timeline" ref={timelineRef}>
                {groups.map((group) => (
                  <section
                    key={group.key}
                    className="copper-journal-day"
                    aria-labelledby={`journal-day-${group.key}`}
                  >
                    <h2 id={`journal-day-${group.key}`}>{group.label}</h2>
                    {group.entries.map((entry) => (
                      <JournalEntryCard
                        key={entry.path}
                        entry={entry}
                        busy={
                          busyPaths.has(entry.path) ||
                          promotions.has(promotionKey(vaultId, entry))
                        }
                        saveShortcut={saveShortcut}
                        handlers={cardHandlers}
                        vaultId={vaultId}
                      />
                    ))}
                  </section>
                ))}
                {hidden > 0 ? (
                  <button
                    type="button"
                    className="copper-text-button copper-journal-more"
                    onClick={() => setLimit((value) => value + PAGE_SIZE)}
                  >
                    Show {Math.min(PAGE_SIZE, hidden)} more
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
          <Dialog.Content
            className="copper-task-management-dialog"
            onCloseAutoFocus={(event) => {
              // The deleted entry's menu button is gone; focus its neighbour.
              if (focusAfterDialog.current === null) return;
              event.preventDefault();
              const path = focusAfterDialog.current || null;
              focusAfterDialog.current = null;
              focusAfterRemoval(path);
            }}
          >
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
                disabled={
                  pendingDelete ? busyPaths.has(pendingDelete.path) : true
                }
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
