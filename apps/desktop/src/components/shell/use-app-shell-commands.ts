import { useQueryClient } from "@tanstack/react-query";
import { type Dispatch, type SetStateAction, useEffect } from "react";
import {
  commandFromKeyboard,
  registerCommand,
  runCommand,
} from "@/app/commands/registry";
import { focusEditorPane } from "@/components/shell/editor-pane-focus";
import {
  MAP_NAV,
  type NotePage,
  PROPERTIES_NAV,
} from "@/components/shell/note-pages";
import { showNotice } from "@/components/shell/notice";
import {
  openAssistant,
  selectedText,
} from "@/features/assistant/assistant-store";
import { WEEK_NAV } from "@/features/daily-week/week-nav";
import { REWRITE_SELECTION_EVENT } from "@/features/editor/copper-editor";
import { togglePrivateMode } from "@/features/editor/private-mode";
import { toggleQuietMode } from "@/features/editor/quiet-mode";
import { requestRecording } from "@/features/editor/recording";
import { requestNoteExport } from "@/features/export/use-note-export";
import { isMarkdownPath } from "@/features/file-tree/file-names";
import { showNoteHistory } from "@/features/git/note-history-dialog";
import { READING_NAV } from "@/features/library/reading-list";
import { toggleNoteMap } from "@/features/link-map/note-map";
import { removeSpeechModel } from "@/features/media/transcribe";
import { TODOS_NAV } from "@/features/note-todos/queries";
import { requestReadAloud } from "@/features/read-aloud/player";
import { REVIEW_NAV, toggleReview } from "@/features/review/queries";
import { switchToLastTab } from "@/features/tabs/recent-tabs";
import {
  cycleTab,
  type SessionAction,
  type SessionState,
} from "@/features/tabs/session-reducer";
import {
  cycleTaskTab,
  type TaskTabsAction,
  type TaskTabsState,
} from "@/features/tasks/task-tabs";
import { showUnusedImages } from "@/features/unused-images/unused-images-dialog";
import { openGettingStarted } from "@/features/welcome/getting-started";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import type { WorkspaceMode } from "@/lib/copper/settings";
import { messageOf } from "@/lib/message-of";
import { isTaskSourcePath } from "../../../shared/task-paths";

function dispatchTaskEvent(name: string) {
  window.dispatchEvent(new Event(name));
}

export function useAppShellCommands({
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
  onActivateTab,
  onReopenTab,
  onCreateNote,
  onAddPdfToLibrary,
  onNewDrawing,
  onBoardFromOutline,
  onNewFromTemplate,
  onClipPage,
  onNewView,
  onOpenPage,
  onStayOnTop,
  onRenameFile,
  onOpenVault,
  onOpenAssistantSettings,
  vaultId,
  onDailyNote,
  lock,
}: {
  session: SessionState;
  taskTabs: TaskTabsState;
  workspaceMode: WorkspaceMode;
  updateSession: Dispatch<SessionAction>;
  dispatchTaskTabs: Dispatch<TaskTabsAction>;
  setWorkspaceMode: Dispatch<SetStateAction<WorkspaceMode>>;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setCommandOpen: Dispatch<SetStateAction<boolean>>;
  setQuickOpen: Dispatch<SetStateAction<boolean>>;
  setVaultSearchOpen: Dispatch<SetStateAction<boolean>>;
  setLivePreviewEnabled: Dispatch<SetStateAction<boolean>>;
  onActivateTab: (path: string) => void;
  onReopenTab: () => void;
  onCreateNote: () => void;
  onAddPdfToLibrary: () => void;
  onNewDrawing: (kind: "canvas" | "sketch") => void;
  onBoardFromOutline: (path: string) => void;
  onNewFromTemplate: () => void;
  onClipPage: () => void;
  onNewView: () => void;
  onOpenPage: (page: NotePage) => void;
  onStayOnTop: () => void;
  onRenameFile?: () => void;
  onOpenVault: () => void;
  onOpenAssistantSettings: () => void;
  vaultId?: string;
  /** The lock that keeps the open file as it is. */
  lock?: string;
  /** Opens the note of today, or the one before or after the open one. */
  onDailyNote: (step: -1 | 0 | 1) => void;
}) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const openTasks = (event: string) => {
      setSettingsOpen(false);
      setWorkspaceMode("tasks");
      dispatchTaskEvent(event);
    };
    const openTasksPage = (destination: "waiting" | "review") => {
      setSettingsOpen(false);
      setWorkspaceMode("tasks");
      dispatchTaskTabs({
        type: "navigate",
        target: { kind: "destination", destination, view: "list" },
      });
    };
    const unsubscribers = [
      registerCommand("toggle-left-sidebar", () =>
        updateSession({ type: "toggle-left" }),
      ),
      registerCommand("toggle-right-sidebar", () =>
        updateSession({ type: "toggle-right" }),
      ),
      registerCommand("command-palette", () => setCommandOpen(true)),
      registerCommand("quick-open", () => setQuickOpen(true)),
      registerCommand("global-search", () => setVaultSearchOpen(true)),
      registerCommand("new-note", onCreateNote),
      registerCommand("add-pdf-to-library", onAddPdfToLibrary),
      registerCommand("clip-web-page", onClipPage),
      registerCommand("quick-capture", () => void copper.capture.open()),
      registerCommand("new-board", () => onNewDrawing("canvas")),
      registerCommand("new-sketch", () => onNewDrawing("sketch")),
      registerCommand("board-from-outline", () => {
        if (session.activePath) onBoardFromOutline(session.activePath);
      }),
      registerCommand("new-note-from-template", onNewFromTemplate),
      registerCommand("new-view", onNewView),
      registerCommand("quiet-writing", toggleQuietMode),
      registerCommand("stay-on-top", onStayOnTop),
      registerCommand("assistant-rewrite", () =>
        dispatchTaskEvent(REWRITE_SELECTION_EVENT),
      ),
      registerCommand("open-vault", onOpenVault),
      registerCommand("settings", () => setSettingsOpen(true)),
      registerCommand("close-tab", () => {
        if (workspaceMode === "tasks")
          dispatchTaskTabs({ type: "close", id: taskTabs.activeTabId });
        else if (workspaceMode === "notes" && session.activePath)
          updateSession({ type: "close", path: session.activePath });
      }),
      registerCommand("reopen-tab", onReopenTab),
      ...(["others", "right"] as const).map((which) =>
        registerCommand(
          which === "others" ? "close-other-tabs" : "close-tabs-right",
          () => {
            if (session.activePath)
              updateSession({
                type: "close-many",
                path: session.activePath,
                which,
              });
          },
        ),
      ),
      registerCommand("recent-tab", switchToLastTab),
      registerCommand("next-tab", () => {
        if (workspaceMode === "tasks") {
          const id = cycleTaskTab(taskTabs, 1);
          if (id) dispatchTaskTabs({ type: "activate", id });
        } else if (workspaceMode === "notes") {
          const path = cycleTab(session, 1);
          if (path) onActivateTab(path);
        }
      }),
      registerCommand("previous-tab", () => {
        if (workspaceMode === "tasks") {
          const id = cycleTaskTab(taskTabs, -1);
          if (id) dispatchTaskTabs({ type: "activate", id });
        } else if (workspaceMode === "notes") {
          const path = cycleTab(session, -1);
          if (path) onActivateTab(path);
        }
      }),
      registerCommand("toggle-live-preview", () =>
        setLivePreviewEnabled((value) => !value),
      ),
      ...(onRenameFile ? [registerCommand("rename-file", onRenameFile)] : []),
      registerCommand("lock-file", () => {
        if (session.activePath)
          requestApp("set-lock", { path: session.activePath, locked: true });
      }),
      registerCommand("unlock-file", () => {
        if (lock) requestApp("set-lock", { path: lock, locked: false });
      }),
      registerCommand("show-locks", () => requestApp("show-locks", {})),
      registerCommand("search-in-file", () =>
        dispatchTaskEvent("copper:search-document"),
      ),
      registerCommand("save", () => dispatchTaskEvent("copper:save-document")),
      registerCommand("toggle-tasks", () => {
        setSettingsOpen(false);
        setWorkspaceMode((mode) => (mode === "tasks" ? "notes" : "tasks"));
      }),
      registerCommand("toggle-journal", () => {
        setSettingsOpen(false);
        setWorkspaceMode((mode) => (mode === "journal" ? "notes" : "journal"));
      }),
      registerCommand("toggle-calendar", () => {
        setSettingsOpen(false);
        setWorkspaceMode((mode) =>
          mode === "calendar" ? "notes" : "calendar",
        );
      }),
      registerCommand("new-journal-entry", () => {
        setSettingsOpen(false);
        setWorkspaceMode("journal");
        // The workspace may mount on this render; focus after it does.
        window.setTimeout(() => dispatchTaskEvent("copper:new-journal-entry"));
      }),
      registerCommand("new-issue", () => openTasks("copper:new-issue")),
      registerCommand("new-project", () => openTasks("copper:new-project")),
      registerCommand("set-issue-status", () =>
        dispatchTaskEvent("copper:set-issue-status"),
      ),
      registerCommand("set-issue-priority", () =>
        dispatchTaskEvent("copper:set-issue-priority"),
      ),
      registerCommand("set-issue-labels", () =>
        dispatchTaskEvent("copper:set-issue-labels"),
      ),
      registerCommand("next-issue", () =>
        dispatchTaskEvent("copper:next-issue"),
      ),
      registerCommand("previous-issue", () =>
        dispatchTaskEvent("copper:previous-issue"),
      ),
      registerCommand("toggle-tasks-view", () =>
        dispatchTaskEvent("copper:toggle-tasks-view"),
      ),
      registerCommand("open-todos", () => onOpenPage(TODOS_NAV)),
      ...(
        [
          ["open-waiting", "waiting"],
          ["review-projects", "review"],
        ] as const
      ).map(([id, destination]) =>
        registerCommand(id, () => openTasksPage(destination)),
      ),
      registerCommand("open-review", () => onOpenPage(REVIEW_NAV)),
      registerCommand("toggle-review", () => {
        if (
          vaultId &&
          workspaceMode === "notes" &&
          session.activePath &&
          isMarkdownPath(session.activePath) &&
          !isTaskSourcePath(session.activePath)
        )
          void toggleReview(queryClient, vaultId, session.activePath);
      }),
      registerCommand("daily-week", () => onOpenPage(WEEK_NAV)),
      registerCommand("read-aloud", () => {
        if (!requestReadAloud())
          showNotice({ text: "Open a note first, to read it aloud." });
      }),
      registerCommand("remove-speech-model", () => void removeSpeechModel()),
      registerCommand("open-reading-list", () => onOpenPage(READING_NAV)),
      registerCommand("open-link-map", () => onOpenPage(MAP_NAV)),
      registerCommand("open-properties", () => onOpenPage(PROPERTIES_NAV)),
      registerCommand("note-map", toggleNoteMap),
      registerCommand("private-mode", togglePrivateMode),
      ...([0, -1, 1] as const).map((step) =>
        registerCommand(
          step === 0
            ? "daily-note"
            : step < 0
              ? "previous-daily-note"
              : "next-daily-note",
          () => onDailyNote(step),
        ),
      ),
      ...([false, true] as const).map((float) =>
        registerCommand(float ? "float-note" : "open-note-window", () => {
          if (vaultId && session.activePath)
            void copper.system
              .openNoteWindow(vaultId, session.activePath, float)
              .catch((cause: unknown) =>
                showNotice({ text: messageOf(cause) }),
              );
        }),
      ),
      registerCommand("check-vault", () => requestApp("check-vault", {})),
      registerCommand("getting-started", () => {
        if (vaultId) void openGettingStarted(vaultId);
      }),
      registerCommand("record-sound", requestRecording),
      registerCommand("tab-layouts", () => requestApp("show-layouts", {})),
      registerCommand("keyboard-shortcuts", () =>
        requestApp("show-shortcuts", {}),
      ),
      registerCommand("unused-images", showUnusedImages),
      registerCommand("note-history", () => {
        if (workspaceMode === "notes" && session.activePath)
          showNoteHistory(session.activePath);
      }),
      registerCommand("export-note-pdf", () => {
        if (workspaceMode === "notes") requestNoteExport("pdf");
      }),
      registerCommand("export-note-html", () => {
        if (workspaceMode === "notes") requestNoteExport("html");
      }),
      registerCommand("open-to-side", () => {
        if (workspaceMode !== "notes" || !session.activePath) return;
        updateSession({ type: "open-to-side", path: session.activePath });
        focusEditorPane();
      }),
      registerCommand("focus-other-pane", () => {
        if (workspaceMode !== "notes" || !session.split) return;
        updateSession({ type: "focus-pane" });
        focusEditorPane();
      }),
      registerCommand("close-editor-pane", () => {
        if (workspaceMode !== "notes" || !session.split) return;
        updateSession({ type: "close-pane" });
        focusEditorPane();
      }),
      registerCommand("assistant-settings", onOpenAssistantSettings),
      registerCommand("assistant-summarize", () => {
        if (workspaceMode === "journal")
          dispatchTaskEvent("copper:summarize-journal");
        else if (session.activePath)
          openAssistant({ kind: "summary", path: session.activePath });
      }),
      registerCommand("assistant-organize", () => {
        if (session.activePath)
          openAssistant({ kind: "organize", path: session.activePath });
      }),
      registerCommand("assistant-diagram", () => {
        if (session.activePath)
          openAssistant({ kind: "diagram", path: session.activePath });
      }),
      registerCommand("assistant-ask", () =>
        openAssistant({ kind: "ask", path: session.activePath }),
      ),
      ...(["ideas", "draft", "edit"] as const).map((kind) =>
        registerCommand(`assistant-${kind}`, () => {
          if (session.activePath)
            openAssistant({ kind, path: session.activePath });
        }),
      ),
      registerCommand("assistant-links", () => {
        if (session.activePath)
          openAssistant({ kind: "links", path: session.activePath });
      }),
      registerCommand("assistant-explain", () => {
        const selection = selectedText(session.activePath);
        if (session.activePath && selection)
          openAssistant({
            kind: "explain",
            path: session.activePath,
            quote: selection.text,
            page: selection.page,
          });
      }),
      registerCommand("close-split", () => {
        if (workspaceMode === "notes") updateSession({ type: "close-split" });
      }),
    ];
    return () => {
      for (const stop of unsubscribers) stop();
    };
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // The editor used the key, such as Ctrl+B for bold text.
      if (event.defaultPrevented) return;
      const command = commandFromKeyboard(event);
      if (!command || command === "search-in-file") return;
      event.preventDefault();
      runCommand(command);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
