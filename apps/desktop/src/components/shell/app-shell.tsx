import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { registerCommand } from "@/app/commands/registry";
import { ActivityRail } from "@/components/shell/activity-rail";
import {
  isNotePage,
  type NotePage,
  SEARCH_NAV,
} from "@/components/shell/note-pages";
import { NotesWorkspace } from "@/components/shell/notes-workspace";
import { NoticeBar, showNotice } from "@/components/shell/notice";
import { StatusBar } from "@/components/shell/status-bar";
import { useStayOnTop } from "@/components/shell/stay-on-top";
import { useAppShellCommands } from "@/components/shell/use-app-shell-commands";
import { useNoteWorkspaceActions } from "@/components/shell/use-note-workspace-actions";
import { CommandMenu } from "@/components/ui/command-menu";
import { VaultSearchDialog } from "@/components/ui/vault-search-dialog";
import { AssistantPanel } from "@/features/assistant/assistant-panel";
import {
  closeAssistant,
  selectedText,
  useAssistant,
} from "@/features/assistant/assistant-store";
import { ASSISTANT_KEY, useAssistantSetup } from "@/features/assistant/queries";
import { RequestGate } from "@/features/assistant/request-gate";
import { loadRates } from "@/features/calculations/rates";
import { CalendarWorkspace } from "@/features/calendar/calendar-workspace";
import { followMarks } from "@/features/editor/note-marks";
import { setQuietMode, useQuietMode } from "@/features/editor/quiet-mode";
import { RecordingBar } from "@/features/editor/recording-bar";
import { ExportDialogHost } from "@/features/export/export-dialog";
import { useVaultTree } from "@/features/file-tree/queries";
import {
  collectSupportedFilePaths,
  findFileNode,
  type SupportedFileKind,
} from "@/features/file-tree/types";
import { FocusNavigationGuard, FocusProvider } from "@/features/focus/provider";
import { FocusWorkspace } from "@/features/focus/workspace";
import { NoteHistoryDialog } from "@/features/git/note-history-dialog";
import {
  initialJournalNavigation,
  journalNavigationReducer,
} from "@/features/journal/journal-navigation";
import {
  journalLinkableNotes,
  journalNotePath,
  resolveNoteLink,
} from "@/features/journal/journal-notes";
import { JournalWorkspace } from "@/features/journal/journal-workspace";
import { ClipPageDialog } from "@/features/library/clip-page-dialog";
import { useLock } from "@/features/locks/locks";
import { LocksDialog } from "@/features/locks/locks-dialog";
import {
  useMoveNote,
  useSavedSearchNotes,
} from "@/features/note-views/queries";
import { ReadAloudBar } from "@/features/read-aloud/read-aloud-bar";
import { REVIEW_NAV } from "@/features/review/queries";
import {
  favoriteHits,
  isArchivedPath,
} from "@/features/search/notes-from-tree";
import {
  useSearchPageRequests,
  useVaultSearchRequests,
} from "@/features/search/open-search";
import { useNoteList } from "@/features/search/queries";
import {
  savedSearchIdOfNav,
  savedSearchNav,
  useSavedSearches,
} from "@/features/search/use-saved-searches";
import type { SettingsPath } from "@/features/settings/settings-layout";
import { SettingsOverlay } from "@/features/settings/settings-overlay";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import { ShortcutSheet } from "@/features/shortcuts/shortcut-sheet";
import { LayoutsDialog } from "@/features/tabs/layouts-dialog";
import { RecentTabs } from "@/features/tabs/recent-tabs";
import {
  editorPanes,
  emptySession,
  sessionReducer,
} from "@/features/tabs/session-reducer";
import { useTaskIssues } from "@/features/tasks/queries";
import { TaskSourceProvider } from "@/features/tasks/task-source";
import {
  initialTaskTabsState,
  legacyTaskFields,
  legacyTaskTarget,
  taskTabId,
  taskTabsReducer,
} from "@/features/tasks/task-tabs";
import { TasksWorkspace } from "@/features/tasks/tasks-workspace";
import {
  setFolderTemplates,
  useFolderTemplates,
} from "@/features/templates/folder-template";
import {
  NewFromTemplateDialog,
  SAMPLE_TEMPLATE,
} from "@/features/templates/new-from-template-dialog";
import { templatePaths, withoutTemplates } from "@/features/templates/template";
import { TemplateQuestions } from "@/features/templates/template-questions";
import { UnusedImagesDialog } from "@/features/unused-images/unused-images-dialog";
import { WhatsNewCard } from "@/features/updates/whats-new";
import { invalidateIndexedViews, vaultKeys } from "@/features/vault/queries";
import {
  VaultCheckHost,
  VaultGreeting,
} from "@/features/vault-check/vault-check-dialog";
import { useAppRequest } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import {
  normalizeHiddenFolders,
  renameSettingFolders,
} from "@/lib/copper/attachment-folder";
import {
  type FolderStyles,
  normalizeFolderStyles,
  renameFolderStyles,
} from "@/lib/copper/folder-styles";
import { renameFolderTemplates } from "@/lib/copper/folder-templates";
import { indexSavedFile } from "@/lib/copper/index-saved";
import { canGroupChange, type NoteView } from "@/lib/copper/note-views";
import { guessPlatform } from "@/lib/copper/platform";
import type { SavedSearch } from "@/lib/copper/saved-searches";
import { renameSearchFolders } from "@/lib/copper/saved-searches";
import type { WorkspaceMode } from "@/lib/copper/settings";
import type {
  IssueColumnId,
  IssueViewDefinition,
} from "@/lib/copper/task-settings";
import { kindOfName } from "../../../shared/file-kinds";
import { linkedFile } from "../../../shared/find-vault-file";
import {
  isArchivedJournalPath,
  isJournalSourcePath,
} from "../../../shared/journal";
import type { PropertyScalar } from "../../../shared/moved-value";
import { isTaskSourcePath } from "../../../shared/task-paths";
import type { TodayLayout } from "../../../shared/today-sections";

/** The place of a folder that is shown as a view. */
const FOLDER_VIEW_NAV = "folder-view";

export { uniqueNotePath } from "@/components/shell/use-note-workspace-actions";

const folderOf = ({ filters }: SavedSearch) =>
  filters?.find(({ property }) => property === "folder")?.value;

/** The cards of a folder are called after it. */
function renameFolderView(view: SavedSearch, from: string, to: string) {
  const [next] = renameSearchFolders([view], from, to);
  const folder = folderOf(next);
  return folder && folder !== folderOf(view)
    ? { ...next, name: folder.split("/").at(-1) ?? next.name }
    : next;
}

export function AppShell({
  children,
  vaultName = "Vault",
  vaultId,
}: {
  children?: ReactNode;
  vaultName?: string;
  vaultId?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const settings = useSettings();
  const saveSettings = useSaveSettings();
  const waitingIssues =
    useTaskIssues(vaultId).data?.filter((issue) => issue.waiting).length ?? 0;
  const appInfo = useQuery({
    queryKey: ["app-info"],
    queryFn: () => copper.system.appInfo(),
  });
  const [session, dispatch] = useReducer(
    sessionReducer,
    emptySession,
    (initial) => ({
      ...initial,
      rightCollapsed:
        typeof window !== "undefined" && window.innerWidth <= 1100,
    }),
  );
  const sessionDirty = useRef(false);
  const validateRestoredSession = useRef(false);
  const [restoredVaultId, setRestoredVaultId] = useState<string | null>(null);
  function updateSession(action: Parameters<typeof sessionReducer>[1]) {
    if (action.type !== "restore") {
      sessionDirty.current = true;
    }
    dispatch(action);
  }
  const [nav, setNav] = useState("all");
  const [folder, setFolder] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [listSearchOpen, setListSearchOpen] = useState(false);
  /** A saved search is on screen as a table or board, not behind a note. */
  const [viewOpen, setViewOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [clipOpen, setClipOpen] = useState(false);
  const [folderStyles, setFolderStyles] = useState<FolderStyles>({});
  const folderTemplates = useFolderTemplates();
  /** A folder shown as a view, which is not saved. */
  const [folderView, setFolderView] = useState<SavedSearch>();
  const [journalCalendar, setJournalCalendar] = useState(false);
  const [todayLayout, setTodayLayout] = useState<TodayLayout>();
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [vaultSearchOpen, setVaultSearchOpen] = useState(false);
  const [vaultSearchQuery, setVaultSearchQuery] = useState<string>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPage, setSettingsPage] = useState<SettingsPath>();
  const [revealedEntry, setRevealedEntry] = useState<string>();
  const assistant = useAssistant();
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("notes");
  const [taskTabs, dispatchTaskTabs] = useReducer(
    taskTabsReducer,
    initialTaskTabsState,
  );
  const [journalView, dispatchJournalView] = useReducer(
    journalNavigationReducer,
    initialJournalNavigation,
  );
  const [taskProjectOrder, setTaskProjectOrder] = useState<string[]>([]);
  const [taskPinnedProjects, setTaskPinnedProjects] = useState<string[]>([]);
  const [taskViews, setTaskViews] = useState<IssueViewDefinition[]>([]);
  const [taskListColumnWidths, setTaskListColumnWidths] = useState<
    Partial<Record<IssueColumnId, number>>
  >({});
  const [indexState, setIndexState] = useState<"idle" | "indexing" | "error">(
    "idle",
  );
  const [livePreviewEnabled, setLivePreviewEnabled] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);
  const allNotes = useNoteList(vaultId, "all", "");
  const archiveNotes = useNoteList(vaultId, "Archive", "");
  const vaultTree = useVaultTree(vaultId);
  const selectedPath = session.activePath;
  useAssistantSetup(vaultId, selectedPath);
  const selectedNode = findFileNode(vaultTree.data, selectedPath);
  const activeFileKind = fileKindForPath(selectedPath, selectedNode?.fileKind);
  const activeIsArchived = Boolean(
    selectedPath && isArchivedPath(selectedPath),
  );
  const activeIsMarkdown = activeFileKind === "markdown";
  function showNotes() {
    setSettingsOpen(false);
    setWorkspaceMode("notes");
  }
  /** Shows the editor, also when a table or board is in its place. */
  function activateNotes() {
    showNotes();
    setViewOpen(false);
  }
  const savedSearches = useSavedSearches({
    onOpen: (search) => openSavedSearch(search),
    onDeleted: (id) => {
      setNav((current) => (current === savedSearchNav(id) ? "all" : current));
    },
  });
  // The note list shows a saved search. Without one, Vault search does.
  function openSavedSearch(search: SavedSearch) {
    showNotes();
    setViewOpen(true);
    // The Vault search dialog has no filters, so a view never opens there.
    if (
      settings.navigationLayout === "note-list" ||
      search.view ||
      search.filters?.length ||
      !search.query
    ) {
      setNav(savedSearchNav(search.id));
      setFolder("");
      setSearchInput("");
      return;
    }
    setVaultSearchQuery(search.query);
    setVaultSearchOpen(true);
  }
  const activeSavedSearch =
    nav === FOLDER_VIEW_NAV
      ? folderView
      : savedSearches.find(savedSearchIdOfNav(nav));
  const savedSearchResults = useSavedSearchNotes(vaultId, activeSavedSearch);
  const shownView =
    activeSavedSearch &&
    viewOpen &&
    (activeSavedSearch.view || settings.navigationLayout === "tree")
      ? { search: activeSavedSearch, notes: savedSearchResults.records }
      : undefined;
  const moveNote = useMoveNote(vaultId);
  const page = viewOpen && isNotePage(nav) ? nav : undefined;
  function openPage(id: NotePage) {
    showNotes();
    setNav(id);
    setFolder("");
    setSearchInput("");
    setViewOpen(true);
  }

  useVaultSearchRequests((query) => {
    setVaultSearchQuery(query);
    setVaultSearchOpen(true);
  });
  useSearchPageRequests(() => openPage(SEARCH_NAV));
  useAppRequest(
    "new-note",
    ({ title, contents, folder: place }) =>
      void noteActions.createNamedNote(title, contents, place),
  );
  // The newest list is read when the command runs, not when it registers.
  const randomNote = useRef<() => void>(() => undefined);
  randomNote.current = () => {
    const others = withoutTemplates(
      allNotes.data ?? [],
      settings.templatesFolder,
    ).filter(({ path }) => path !== selectedPath);
    const note = others[Math.floor(Math.random() * others.length)];
    if (note) noteActions.openPreview(note.path);
  };
  useEffect(
    () => registerCommand("random-note", () => randomNote.current()),
    [],
  );
  useAppRequest("open-settings", ({ page }) => {
    setSettingsPage(page as SettingsPath);
    setSettingsOpen(true);
  });
  useAppRequest("show-tabs", activateNotes);
  useAppRequest("open-note", ({ path }) => openLinkedPath(path));

  /** Opens an issue file in Tasks, or false when it is not an issue. */
  async function openIssueFile(path: string) {
    if (!vaultId) return false;
    const issues = await copper.tasks.listIssues(vaultId);
    const issue = issues.find((item) => item.path === path);
    if (!issue) return false;
    openIssue(issue.id);
    return true;
  }
  function openIssue(id: string) {
    setSettingsOpen(false);
    setWorkspaceMode("tasks");
    dispatchTaskTabs({
      type: "open-pinned",
      id: taskTabId(),
      target: { kind: "issue", issue: id },
    });
  }

  /** Shows the notes of a folder as cards. */
  function showFolderCards(path: string) {
    showNotes();
    setFolderView({
      id: FOLDER_VIEW_NAV,
      name: path.split("/").at(-1) || "All notes",
      query: "",
      view: "cards",
      filters: path ? [{ property: "folder", test: "is", value: path }] : [],
    });
    setNav(FOLDER_VIEW_NAV);
    setFolder("");
    setSearchInput("");
    setViewOpen(true);
  }

  function changeView(search: SavedSearch, view: NoteView) {
    if (search.id === FOLDER_VIEW_NAV)
      setFolderView({
        id: search.id,
        name: search.name,
        query: search.query,
        ...view,
      });
    else savedSearches.changeView(search.id, view);
    setViewOpen(true);
  }

  /** Creates a note whose properties already match the view's filters. */
  function createInView(
    search: SavedSearch,
    chosen: Record<string, PropertyScalar>,
  ) {
    const filters = (search.filters ?? []).filter(
      ({ test, value }) => test === "is" && value.trim(),
    );
    const filtered = (name: string) =>
      filters.find(({ property }) => property === name)?.value.trim();
    const tag = filtered("tags");
    const values = {
      ...Object.fromEntries(
        filters
          .filter(({ property }) => canGroupChange(property))
          .map(({ property, value }) => [property, value.trim()]),
      ),
      ...chosen,
    };
    void noteActions.createNote(
      filtered("folder") ?? "",
      Object.fromEntries(
        Object.entries(values).filter(([, value]) => value !== ""),
      ),
      tag,
    );
  }
  const cardsFolder =
    nav === FOLDER_VIEW_NAV && folderView
      ? (folderOf(folderView) ?? "")
      : undefined;
  const noteActions = useNoteWorkspaceActions({
    activateNotes,
    vaultId,
    session,
    // The list beside the cards of a folder is a list of that folder.
    ...(cardsFolder === undefined
      ? { nav, folder }
      : { nav: "folder", folder: cardsFolder }),
    notes: allNotes.data ?? [],
    activeIsMarkdown,
    updateSession,
    onPathRenamed: (from, to) => {
      setFolderStyles((current) => renameFolderStyles(current, from, to));
      setFolderTemplates((current) => renameFolderTemplates(current, from, to));
      setFolderView(
        (current) => current && renameFolderView(current, from, to),
      );
      savedSearches.renameFolder(from, to);
      const next = renameSettingFolders(settings, from, to);
      if (next !== settings) saveSettings.mutate(next);
      // Recaps in a renamed folder follow it.
      void queryClient.invalidateQueries({ queryKey: ASSISTANT_KEY });
    },
  });
  const quiet = useQuietMode();
  const stayOnTop = useStayOnTop();
  const canWriteQuietly =
    workspaceMode === "notes" &&
    !settingsOpen &&
    !shownView &&
    !page &&
    activeIsMarkdown;
  useEffect(() => {
    if (quiet.on && !canWriteQuietly) setQuietMode(false);
  }, [quiet.on, canWriteQuietly]);
  // The main process leaves hidden folders out, so ask it again.
  const hiddenKey = [
    ...(settings.hiddenFolders ?? []),
    settings.showEveryFile,
    settings.useGitignore,
  ].join("\n");
  const lastHidden = useRef(hiddenKey);
  useEffect(() => {
    if (lastHidden.current === hiddenKey) return;
    lastHidden.current = hiddenKey;
    void queryClient.invalidateQueries({
      queryKey: ["vault", vaultId, "notes"],
    });
    if (vaultId)
      void queryClient.invalidateQueries({ queryKey: vaultKeys.tree(vaultId) });
  }, [hiddenKey, queryClient, vaultId]);
  useEffect(() => {
    // The main process decides when to download. Asking often only matters
    // after a try without a connection.
    const load = () =>
      void loadRates(settings.currencyRates).catch(() => undefined);
    load();
    if (!settings.currencyRates) return;
    const timer = window.setInterval(load, 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [settings.currencyRates]);
  const templates = templatePaths(
    collectSupportedFilePaths(vaultTree.data),
    settings.templatesFolder,
  );

  useEffect(() => {
    setNav("all");
    setFolder("");
    setSearchInput("");
    if (vaultId) sessionStorage.setItem("copper:active-vault-id", vaultId);
  }, [vaultId]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchInput), 150);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!vaultId) {
      return;
    }
    setRestoredVaultId(null);
    sessionDirty.current = false;
    setIndexState("indexing");
    void copper.search
      .indexVault(vaultId)
      .then(async () => {
        setIndexState("idle");
        await invalidateIndexedViews(queryClient, vaultId);
      })
      .catch(() => setIndexState("error"));
    void copper.settings.loadSession(vaultId).then((saved) => {
      if (sessionDirty.current) {
        return;
      }
      sessionDirty.current = true;
      const activePath = saved.activePath ?? undefined;
      if (activePath && isTaskSourcePath(activePath))
        setLivePreviewEnabled(false);
      validateRestoredSession.current = true;
      setWorkspaceMode(saved.workspaceMode ?? "notes");
      dispatchTaskTabs({
        type: "restore",
        tabs: saved.tasksTabs,
        activeTabId: saved.activeTasksTabId,
        fallback: legacyTaskTarget(saved),
      });
      dispatchJournalView({ type: "restore", value: saved.journalView });
      setTaskProjectOrder(saved.tasksProjectOrder);
      setTaskPinnedProjects(saved.tasksPinnedProjects);
      setTaskViews(saved.tasksViews ?? []);
      setTaskListColumnWidths(saved.tasksListColumnWidths);
      setFolderStyles(saved.folderStyles ?? {});
      setFolderTemplates(saved.folderTemplates ?? {});
      setJournalCalendar(saved.journalCalendar ?? false);
      setTodayLayout(saved.todaySections);
      savedSearches.restore(
        saved.savedSearches ?? [],
        saved.pinnedSearches ?? [],
      );
      dispatch({
        type: "restore",
        session: {
          tabs: saved.tabs ?? [],
          activePath,
          leftCollapsed: saved.leftCollapsed,
          rightCollapsed:
            typeof window !== "undefined" && window.innerWidth <= 1100
              ? true
              : saved.rightCollapsed,
          favorites: saved.favorites ?? [],
          split: saved.notesSplit,
          layouts: saved.layouts ?? [],
        },
      });
      if (activePath) {
        noteActions.restoreHistory(activePath);
      }
      setRestoredVaultId(vaultId);
    });
    const unlisten = copper.events.listenToVaultEvents(vaultId);
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, [noteActions.restoreHistory, savedSearches.restore, vaultId, queryClient]);
  useEffect(() => (vaultId ? followMarks(vaultId) : undefined), [vaultId]);
  useEffect(() => {
    if (!vaultId || restoredVaultId !== vaultId) return;
    const key = `viewer-note:${vaultId}`;
    function open() {
      const path = sessionStorage.getItem(key);
      if (!path) return;
      sessionStorage.removeItem(key);
      noteActions.openPinned(path);
    }
    open();
    window.addEventListener("viewer-note", open);
    return () => window.removeEventListener("viewer-note", open);
  }, [vaultId, restoredVaultId, noteActions]);

  const openNote = activeIsMarkdown ? selectedPath : undefined;
  useEffect(() => {
    if (vaultId && openNote && !openNote.startsWith("."))
      void copper.files.noteOpened(vaultId, openNote).catch(() => undefined);
  }, [vaultId, openNote]);

  // A reminder opens the Today page.
  useEffect(() => {
    if (!vaultId || restoredVaultId !== vaultId) return;
    function show() {
      if (!sessionStorage.getItem(`calendar-today:${vaultId}`)) return;
      setSettingsOpen(false);
      setWorkspaceMode("calendar");
    }
    show();
    window.addEventListener("calendar-today", show);
    return () => window.removeEventListener("calendar-today", show);
  }, [vaultId, restoredVaultId]);

  useEffect(() => {
    if (
      !validateRestoredSession.current ||
      vaultTree.isPending ||
      !vaultTree.data ||
      archiveNotes.isPending
    )
      return;
    validateRestoredSession.current = false;
    const existing = new Set([
      ...collectSupportedFilePaths(vaultTree.data),
      ...(archiveNotes.data ?? []).map((note) => note.path),
    ]);
    for (const tab of [
      ...session.tabs,
      ...(session.split?.panes.flatMap((pane) => pane.tabs) ?? []),
    ]) {
      if (!existing.has(tab.path) && !isTaskSourcePath(tab.path)) {
        sessionDirty.current = true;
        dispatch({ type: "remove", path: tab.path });
      }
    }
  }, [
    archiveNotes.data,
    archiveNotes.isPending,
    session.tabs,
    session.split,
    vaultTree.data,
    vaultTree.isPending,
  ]);

  useEffect(() => {
    if (!vaultId || restoredVaultId !== vaultId) {
      return;
    }
    const timer = window.setTimeout(() => {
      void copper.settings.saveSession(vaultId, {
        tabs: session.tabs,
        activePath: session.activePath,
        notesSplit: session.split
          ? {
              panes: session.split.panes.map((pane) => ({
                tabs: pane.tabs,
                activePath: pane.activePath ?? null,
              })),
              focusedIndex: session.split.focusedIndex,
              sizes: session.split.sizes ?? null,
            }
          : null,
        leftCollapsed: session.leftCollapsed,
        rightCollapsed: session.rightCollapsed,
        favorites: session.favorites,
        workspaceMode,
        ...legacyTaskFields(
          taskTabs.tabs.find((tab) => tab.id === taskTabs.activeTabId)
            ?.target ?? taskTabs.tabs[0].target,
        ),
        tasksTabs: taskTabs.tabs,
        activeTasksTabId: taskTabs.activeTabId,
        tasksProjectOrder: taskProjectOrder,
        tasksPinnedProjects: taskPinnedProjects,
        tasksViews: taskViews,
        tasksListColumnWidths: taskListColumnWidths,
        journalView,
        savedSearches: savedSearches.searches,
        pinnedSearches: savedSearches.pinnedIds,
        folderStyles,
        folderTemplates,
        journalCalendar,
        todaySections: todayLayout,
        layouts: session.layouts ?? [],
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    session,
    savedSearches.searches,
    savedSearches.pinnedIds,
    folderStyles,
    folderTemplates,
    journalCalendar,
    todayLayout,
    journalView,
    taskListColumnWidths,
    taskPinnedProjects,
    taskViews,
    taskProjectOrder,
    taskTabs,
    vaultId,
    workspaceMode,
    restoredVaultId,
  ]);

  const canRenameFile =
    workspaceMode === "notes" &&
    !settingsOpen &&
    Boolean(vaultId && selectedPath && !isTaskSourcePath(selectedPath));
  // A page or a view hides the note of the tab, so commands leave it alone.
  const showsTab = !shownView && !page;
  const lockable =
    canRenameFile && showsTab ? (selectedPath ?? undefined) : undefined;
  const lock = useLock(vaultId, lockable);
  const reviewPath =
    workspaceMode === "notes" &&
    !settingsOpen &&
    showsTab &&
    activeIsMarkdown &&
    session.activePath &&
    !isTaskSourcePath(session.activePath) &&
    !isArchivedPath(session.activePath)
      ? session.activePath
      : undefined;
  useAppShellCommands({
    reviewPath,
    onActivateTab: noteActions.activateTab,
    session,
    taskTabs,
    workspaceMode,
    updateSession,
    dispatchTaskTabs,
    setWorkspaceMode,
    setSettingsOpen,
    setCommandOpen,
    setQuickOpen,
    setVaultSearchOpen,
    setLivePreviewEnabled,
    onReopenTab: () => {
      const existing = new Set([
        ...collectSupportedFilePaths(vaultTree.data),
        ...(archiveNotes.data ?? []).map((note) => note.path),
      ]);
      const last = [...(session.closed ?? [])]
        .reverse()
        .find(({ path }) => existing.has(path) || isTaskSourcePath(path));
      if (!last) {
        showNotice({ text: "There is no closed tab to open." });
        return;
      }
      activateNotes();
      updateSession({ type: "reopen", path: last.path });
    },
    onCreateNote: () => void noteActions.createNote(),
    onAddPdfToLibrary: () => void noteActions.addPdfToLibrary(),
    onNewDrawing: (kind) => void noteActions.createDrawing(kind),
    onBoardFromOutline: (path) => void noteActions.createOutlineBoard(path),
    onNewFromTemplate: () => setTemplateOpen(true),
    onClipPage: () => setClipOpen(true),
    onNewView: () => savedSearches.createView(),
    onOpenPage: openPage,
    onStayOnTop: () => void stayOnTop.toggle(),
    onRenameFile: canRenameFile ? noteActions.renameActiveFile : undefined,
    onOpenVault: () => void navigate({ to: "/welcome" }),
    onOpenAssistantSettings: openAssistantSettings,
    vaultId,
    lockable,
    lock,
    onDailyNote: (step) => void noteActions.openDailyNote(step),
  });

  const searchPalette = useCallback(
    (query: string) =>
      vaultId ? copper.search.query(vaultId, query) : Promise.resolve([]),
    [vaultId],
  );

  const createNamedNote = (title: string) =>
    void noteActions.createNamedNote(title);

  const favoriteNotes = favoriteHits(session.favorites, allNotes.data ?? []);
  const listTitle = searchInput
    ? "Search"
    : nav === "favorites"
      ? "Favorites"
      : nav === "folder"
        ? folder || "Folder"
        : (activeSavedSearch?.name ?? "All Notes");

  function openAssistantSettings() {
    setSettingsPage("/settings/assistant");
    setSettingsOpen(true);
  }

  /** Opens a file link, or shows a Journal entry in Journal. */
  function openLinkedPath(path: string) {
    if (isTaskSourcePath(path)) {
      // A link to an issue shows the issue, not its Markdown file.
      void openIssueFile(path)
        .catch(() => false)
        .then((opened) => {
          if (!opened) noteActions.openPinned(path);
        });
      return;
    }
    if (!isJournalSourcePath(path)) {
      noteActions.openPinned(path);
      return;
    }
    setSettingsOpen(false);
    setWorkspaceMode("journal");
    dispatchJournalView({
      type: "navigate",
      target: {
        kind: "view",
        view: isArchivedJournalPath(path) ? "archived" : "all",
      },
    });
    setRevealedEntry(path);
  }

  // The assistant takes the Properties pane's place while it is open.
  const assistantOpen =
    assistant.target !== null && workspaceMode === "notes" && !settingsOpen;
  const notesSession = assistantOpen
    ? { ...session, rightCollapsed: true }
    : session;
  function updateNotesSession(action: Parameters<typeof sessionReducer>[1]) {
    if (action.type === "toggle-right" && assistantOpen) {
      closeAssistant();
      if (!session.rightCollapsed) return;
    }
    updateSession(action);
  }

  function showFocus() {
    setSettingsOpen(false);
    setWorkspaceMode("focus");
  }
  /** Opens the note or file that a link in an entry or an event means. */
  function openLinkTarget(target: string) {
    const files = collectSupportedFilePaths(vaultTree.data);
    const path =
      linkedFile(files, "", target.split("#")[0].trim()) ??
      resolveNoteLink(journalLinkableNotes(files, allNotes.data ?? []), target);
    if (!path) return false;
    noteActions.openPinned(path);
    return true;
  }
  const recentNotes = useMemo(
    () =>
      workspaceMode === "calendar"
        ? [...(allNotes.data ?? [])]
            .sort((a, b) => (b.mtimeNs ?? 0) - (a.mtimeNs ?? 0))
            .slice(0, 6)
        : [],
    [workspaceMode, allNotes.data],
  );
  const shell = (
    <div
      className="copper-shell"
      data-left-collapsed={session.leftCollapsed}
      data-right-collapsed={notesSession.rightCollapsed || !activeIsMarkdown}
      data-platform={appInfo.data?.platform ?? guessPlatform()}
      data-navigation-layout={settings.navigationLayout}
      data-workspace-mode={workspaceMode}
      data-quiet={(quiet.on && canWriteQuietly) || undefined}
    >
      <span
        className="copper-window-drag-lane"
        data-copper-drag-region
        aria-hidden="true"
      />
      <div className="copper-workspace">
        <ActivityRail
          platform={appInfo.data?.platform ?? guessPlatform()}
          focusActive={!settingsOpen && workspaceMode === "focus"}
          onOpenFocus={vaultId ? showFocus : undefined}
          calendarActive={!settingsOpen && workspaceMode === "calendar"}
          onOpenCalendar={
            vaultId
              ? () => {
                  setSettingsOpen(false);
                  setWorkspaceMode("calendar");
                }
              : undefined
          }
          notesActive={!settingsOpen && workspaceMode === "notes"}
          tasksActive={!settingsOpen && workspaceMode === "tasks"}
          tasksWaiting={waitingIssues}
          journalActive={!settingsOpen && workspaceMode === "journal"}
          settingsActive={settingsOpen}
          onOpenNotes={showNotes}
          onOpenTasks={() => {
            setSettingsOpen(false);
            setWorkspaceMode("tasks");
          }}
          onOpenJournal={() => {
            setSettingsOpen(false);
            setWorkspaceMode("journal");
          }}
          onOpenVault={() => void navigate({ to: "/welcome" })}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        {settingsOpen ? (
          <SettingsOverlay
            open
            initialPage={settingsPage}
            onClose={() => {
              setSettingsOpen(false);
              setSettingsPage(undefined);
            }}
          />
        ) : workspaceMode === "focus" && vaultId ? (
          <FocusWorkspace
            vaultId={vaultId}
            collapsed={session.leftCollapsed}
            toggle={() => updateSession({ type: "toggle-left" })}
          />
        ) : workspaceMode === "calendar" && vaultId ? (
          <CalendarWorkspace
            key={vaultId}
            vaultId={vaultId}
            collapsed={session.leftCollapsed}
            toggle={() => updateSession({ type: "toggle-left" })}
            recent={recentNotes}
            onOpenNote={openLinkedPath}
            onOpenLink={openLinkTarget}
            onOpenIssue={openIssue}
            onDailyNote={() => void noteActions.openDailyNote(0)}
            onReview={() => openPage(REVIEW_NAV)}
            todayLayout={todayLayout}
            onTodayLayout={setTodayLayout}
          />
        ) : workspaceMode === "journal" && vaultId ? (
          <JournalWorkspace
            key={vaultId}
            vaultId={vaultId}
            vaultName={vaultName}
            platform={appInfo.data?.platform ?? guessPlatform()}
            leftCollapsed={session.leftCollapsed}
            onToggleLeft={() => updateSession({ type: "toggle-left" })}
            navigation={journalView}
            onNavigate={dispatchJournalView}
            onOpenNote={openLinkTarget}
            onCreateNote={async (title, body) => {
              const path = journalNotePath(
                title,
                new Set([
                  ...collectSupportedFilePaths(vaultTree.data),
                  ...(allNotes.data ?? []).map((note) => note.path),
                ]),
              );
              await copper.files.createFile(vaultId, path, body);
              return path;
            }}
            onOpenNotePath={noteActions.openPinned}
            revealPath={revealedEntry}
            onRevealed={() => setRevealedEntry(undefined)}
            calendar={journalCalendar}
            onCalendarChange={setJournalCalendar}
            onOpenIssue={openIssue}
          />
        ) : workspaceMode === "tasks" && vaultId ? (
          <TaskSourceProvider
            vaultId={vaultId}
            onOpen={(path) => {
              setLivePreviewEnabled(false);
              noteActions.openPinned(path);
            }}
          >
            <TasksWorkspace
              vaultId={vaultId}
              vaultName={vaultName}
              platform={appInfo.data?.platform ?? guessPlatform()}
              leftCollapsed={session.leftCollapsed}
              onToggleLeft={() => updateSession({ type: "toggle-left" })}
              tabsState={taskTabs}
              onTabsAction={dispatchTaskTabs}
              projectOrder={taskProjectOrder}
              pinnedProjects={taskPinnedProjects}
              listColumnWidths={taskListColumnWidths}
              onProjectOrderChange={setTaskProjectOrder}
              onPinnedProjectsChange={setTaskPinnedProjects}
              views={taskViews}
              onViewsChange={setTaskViews}
              onListColumnWidthsChange={setTaskListColumnWidths}
            />
          </TaskSourceProvider>
        ) : (
          <NotesWorkspace
            vaultId={vaultId}
            vaultName={vaultName}
            platform={appInfo.data?.platform ?? guessPlatform()}
            session={notesSession}
            settings={settings}
            nav={nav}
            folder={folder}
            selectedPath={selectedPath}
            activeFileKind={activeFileKind}
            activeIsArchived={activeIsArchived}
            activeIsMarkdown={activeIsMarkdown}
            favoriteNotes={favoriteNotes}
            savedSearches={savedSearches}
            activeSavedSearchId={activeSavedSearch?.id}
            savedSearchNotes={
              activeSavedSearch ? (savedSearchResults.data ?? []) : undefined
            }
            onOpenSavedSearch={openSavedSearch}
            view={shownView}
            page={page}
            onOpenPage={openPage}
            onOpenIssue={openIssue}
            onChangeView={changeView}
            onMoveNote={(path, name, value) =>
              void moveNote(path, name, value).catch((cause: unknown) =>
                showNotice({
                  text: `Couldn’t change the note: ${cause instanceof Error ? cause.message : String(cause)}`,
                }),
              )
            }
            onNewInView={createInView}
            onNewFromTemplate={() => setTemplateOpen(true)}
            onClipPage={() => setClipOpen(true)}
            onNewView={() => savedSearches.createView()}
            onOpenFolder={
              settings.navigationLayout === "note-list"
                ? (path) => {
                    setNav("folder");
                    setFolder(path);
                    setSearchInput("");
                  }
                : undefined
            }
            folderLooks={{
              folderStyles,
              onFolderStyle: (path, style) =>
                setFolderStyles((current) =>
                  normalizeFolderStyles({ ...current, [path]: style }),
                ),
              onShowCards: showFolderCards,
              hiddenFolders: settings.hiddenFolders,
              onHideFolder: (path) => {
                saveSettings.mutate({
                  ...settings,
                  hiddenFolders: normalizeHiddenFolders([
                    ...(settings.hiddenFolders ?? []),
                    path,
                  ]),
                });
                if (
                  nav === "folder" &&
                  (folder === path || folder.startsWith(`${path}/`))
                ) {
                  setNav("all");
                  setFolder("");
                }
                showNotice({
                  text: `“${path}” is hidden. Show it again in Settings → Files & Links.`,
                });
              },
            }}
            listTitle={listTitle}
            searchInput={searchInput}
            searchQuery={searchQuery}
            listSearchOpen={listSearchOpen}
            searchRef={searchRef}
            indexState={indexState}
            livePreviewEnabled={livePreviewEnabled}
            describeFile={(path) => ({
              kind: fileKindForPath(
                path,
                findFileNode(vaultTree.data, path)?.fileKind,
              ),
              archived: Boolean(path && isArchivedPath(path)),
            })}
            actions={noteActions}
            onOpenLink={openLinkedPath}
            updateSession={updateNotesSession}
            setNav={setNav}
            setFolder={setFolder}
            setSearchInput={setSearchInput}
            setListSearchOpen={setListSearchOpen}
            setLivePreviewEnabled={setLivePreviewEnabled}
            onSearch={() => setVaultSearchOpen(true)}
            onToggleNoteList={() =>
              saveSettings.mutate({
                ...settings,
                navigationLayout:
                  settings.navigationLayout === "note-list"
                    ? "tree"
                    : "note-list",
              })
            }
            onOpenInTasks={
              activeIsMarkdown && selectedPath && isTaskSourcePath(selectedPath)
                ? () => {
                    if (!vaultId || !selectedPath) {
                      return;
                    }
                    const path = selectedPath;
                    setSettingsOpen(false);
                    setWorkspaceMode("tasks");
                    void Promise.all([
                      copper.tasks.listIssues(vaultId),
                      copper.tasks.listProjects(vaultId),
                    ]).then(([issues, projects]) => {
                      const issue = issues.find((item) => item.path === path);
                      const matchedProject = projects.find(
                        (item) => item.path === path,
                      );
                      if (issue) {
                        dispatchTaskTabs({
                          type: "open-pinned",
                          id: taskTabId(),
                          target: { kind: "issue", issue: issue.id },
                        });
                      } else if (matchedProject) {
                        dispatchTaskTabs({
                          type: "open-pinned",
                          id: taskTabId(),
                          target: {
                            kind: "project",
                            project: matchedProject.id,
                            view: "overview",
                          },
                        });
                      }
                    });
                  }
                : undefined
            }
          >
            {children}
          </NotesWorkspace>
        )}
        {vaultId ? (
          // Hidden rather than removed, so an answer is still there when the
          // user comes back and nothing is sent twice.
          <AssistantPanel
            hidden={
              settingsOpen ||
              (workspaceMode !== "notes" && workspaceMode !== "journal")
            }
            vaultId={vaultId}
            onOpenPath={openLinkedPath}
            onMoveNote={noteActions.moveFile}
            onOpenSettings={openAssistantSettings}
          />
        ) : null}
      </div>
      <StatusBar vaultId={vaultId} />
      <CommandMenu
        canRenameFile={canRenameFile}
        unavailableCommands={[
          ...(reviewPath ? [] : (["toggle-review"] as const)),
          ...(lockable && !lock ? [] : (["lock-file"] as const)),
          ...(lock ? [] : (["unlock-file"] as const)),
          ...(workspaceMode === "notes" && activeIsMarkdown
            ? []
            : ([
                "open-note-window",
                "float-note",
                "record-sound",
                "note-history",
                "board-from-outline",
                "export-note-pdf",
                "export-note-html",
              ] as const)),
          ...(workspaceMode === "notes" &&
          (activeIsMarkdown || activeFileKind === "canvas")
            ? []
            : (["note-map"] as const)),
          ...(workspaceMode === "notes" &&
          session.activePath &&
          (session.split || session.tabs.length > 1)
            ? []
            : (["open-to-side"] as const)),
          ...(assistant.ready &&
          ((workspaceMode === "notes" &&
            (activeIsMarkdown || activeFileKind === "pdf")) ||
            workspaceMode === "journal")
            ? []
            : (["assistant-summarize"] as const)),
          ...(assistant.ready &&
          workspaceMode === "notes" &&
          (activeIsMarkdown || activeFileKind === "pdf") &&
          commandOpen &&
          selectedText(selectedPath)
            ? []
            : (["assistant-explain"] as const)),
          ...(assistant.ready &&
          canWriteQuietly &&
          commandOpen &&
          selectedText(selectedPath)
            ? []
            : (["assistant-rewrite"] as const)),
          ...(assistant.ready && workspaceMode === "notes"
            ? []
            : (["assistant-ask"] as const)),
          ...(canWriteQuietly ? [] : (["quiet-writing"] as const)),
          ...(assistant.ready && workspaceMode === "notes" && activeIsMarkdown
            ? []
            : ([
                "assistant-organize",
                "assistant-links",
                "assistant-diagram",
                "assistant-ideas",
                "assistant-draft",
                "assistant-edit",
              ] as const)),
          ...(workspaceMode === "notes" && session.closed?.length
            ? []
            : (["reopen-tab"] as const)),
          ...(workspaceMode === "notes" && session.tabs.length > 1
            ? []
            : (["close-other-tabs", "close-tabs-right"] as const)),
          ...(workspaceMode === "notes" &&
          editorPanes(session).length + session.tabs.length > 2
            ? []
            : (["recent-tab"] as const)),
          ...(workspaceMode === "notes" && session.split
            ? []
            : ([
                "focus-other-pane",
                "close-editor-pane",
                "close-split",
              ] as const)),
        ]}
        editorCommands={workspaceMode === "notes" && activeIsMarkdown}
        open={commandOpen || quickOpen}
        onClose={() => {
          setCommandOpen(false);
          setQuickOpen(false);
        }}
        platform={appInfo.data?.platform}
        first={quickOpen ? "notes" : "commands"}
        notes={allNotes.data}
        searchText={searchPalette}
        onOpenNote={(path, place) => {
          if (place === "side") {
            activateNotes();
            updateSession({ type: "open-to-side", path });
          } else if (place === "tab") noteActions.openPinned(path);
          else noteActions.openPreview(path);
        }}
        onCreateNote={vaultId ? createNamedNote : undefined}
      />
      <VaultSearchDialog
        open={vaultSearchOpen}
        onOpenChange={(open) => {
          setVaultSearchOpen(open);
          if (!open) setVaultSearchQuery(undefined);
        }}
        initialQuery={vaultSearchQuery}
        onSaveSearch={(query) => {
          setVaultSearchOpen(false);
          setVaultSearchQuery(undefined);
          savedSearches.save(query);
        }}
        vaultId={vaultId}
        selectedPath={selectedPath}
        onOpen={noteActions.openPreview}
        onPin={noteActions.openPinned}
      />
      {savedSearches.nameDialog}
      {templateOpen && vaultId ? (
        <NewFromTemplateDialog
          templates={templates}
          folder={settings.templatesFolder}
          onCreate={noteActions.createFromTemplate}
          onCreateSample={async () => {
            const path = `${settings.templatesFolder}/Meeting.md`;
            await copper.files.createFile(vaultId, path, SAMPLE_TEMPLATE);
            await indexSavedFile(vaultId, path);
            await queryClient.invalidateQueries({
              queryKey: ["vault", vaultId],
            });
            noteActions.openPinned(path);
          }}
          onClose={() => setTemplateOpen(false)}
        />
      ) : null}
      {clipOpen && vaultId ? (
        <ClipPageDialog
          vaultId={vaultId}
          onSaved={noteActions.openClippedPage}
          onClose={() => setClipOpen(false)}
        />
      ) : null}
      {vaultId ? (
        <>
          <VaultCheckHost
            vaultId={vaultId}
            favorites={session.favorites}
            onFavorites={(paths) => {
              for (const path of paths)
                updateSession({ type: "toggle-favorite", path });
            }}
          />
          <VaultGreeting
            key={vaultId}
            vaultId={vaultId}
            notes={
              restoredVaultId === vaultId && indexState === "idle"
                ? allNotes.isPending
                  ? undefined
                  : allNotes.data?.length
                : undefined
            }
          />
        </>
      ) : null}
      {vaultId ? <ExportDialogHost vaultId={vaultId} /> : null}
      {vaultId ? <NoteHistoryDialog vaultId={vaultId} /> : null}
      {vaultId ? <UnusedImagesDialog vaultId={vaultId} /> : null}
      {vaultId ? <LocksDialog vaultId={vaultId} /> : null}
      <ShortcutSheet />
      <LayoutsDialog
        session={session}
        onSave={(name) => updateSession({ type: "save-layout", name })}
        onRemove={(name) => updateSession({ type: "remove-layout", name })}
        onOpen={(name) => {
          const files = new Set([
            ...collectSupportedFilePaths(vaultTree.data),
            ...(allNotes.data ?? []).map(({ path }) => path),
          ]);
          activateNotes();
          updateSession({
            type: "open-layout",
            name,
            exists: (path) => files.has(path) || isTaskSourcePath(path),
          });
        }}
      />
      <TemplateQuestions />
      <RequestGate />
      <RecentTabs
        key={vaultId}
        session={session}
        enabled={workspaceMode === "notes" && !settingsOpen}
        titles={allNotes.data}
        onChoose={(path) => {
          activateNotes();
          noteActions.activateTab(path);
        }}
      />
      <WhatsNewCard
        onShowAll={() => {
          setSettingsPage("/settings/advanced");
          setSettingsOpen(true);
        }}
      />
      {vaultId ? <RecordingBar vaultId={vaultId} /> : null}
      {vaultId ? <ReadAloudBar vaultId={vaultId} /> : null}
      <NoticeBar />
    </div>
  );
  return (
    <FocusProvider key={vaultId} vaultId={vaultId} show={showFocus}>
      <FocusNavigationGuard />
      {shell}
    </FocusProvider>
  );
}

function fileKindForPath(
  path: string | undefined,
  classified: SupportedFileKind | undefined,
): SupportedFileKind | undefined {
  // New files open before the tree refreshes, so fall back to the name.
  return classified ?? (path ? kindOfName(path) : undefined);
}
