import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { AppShell, uniqueNotePath } from "@/components/shell/app-shell";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SettingsProvider } from "@/features/settings/settings-provider";
import type { RenameResult } from "@/lib/copper/files";
import type { GitStatus } from "@/lib/copper/git";
import type { JournalEntry } from "@/lib/copper/journal";
import type { NoteTodoItem } from "@/lib/copper/note-todos";
import type { ReviewData } from "../../../shared/note-review";

export function uniqueNotePathForTest(
  existing: ReadonlySet<string>,
  parent?: string,
) {
  return uniqueNotePath(existing, parent);
}

const mocks = vi.hoisted(() => ({
  navigationLayout: "note-list" as "note-list" | "tree",
  emptyTree: false,
  searchHits: [] as import("@/lib/copper/search").SearchHit[],
  backlinks: [] as import("@/lib/copper/backlinks").Backlink[],
  suggestLinks: vi.fn(
    async (): Promise<import("@/lib/copper/search").LinkSuggestion[]> => [],
  ),
  notePathByTitle: vi.fn(async (): Promise<string | null> => null),
  todos: [] as NoteTodoItem[],
  review: { version: 1, notes: [] } as ReviewData,
  journalProblems: [] as { path: string; reason: string }[],
  journalEntries: [] as JournalEntry[],
  gitStatus: { kind: "not_git" } as GitStatus,
  noteText: "# Note\n",
  locks: [] as string[],
  locksError: "",
  readFile: undefined as ((path: string) => string) | undefined,
  createFile: vi.fn(async () => undefined),
  createFolder: vi.fn(async (path: string) => path),
  previewRename: vi.fn(
    async (): Promise<import("@/lib/copper/files").RenamePreview> => ({
      review: "current",
      updated: [],
      failed: 0,
    }),
  ),
  renameFile: vi.fn(
    async (
      _vaultId: string,
      _from: string,
      to: string,
    ): Promise<RenameResult> => ({ path: to, updated: [], failed: 0 }),
  ),
  saveFile: vi.fn(async () => ({
    path: "Inbox/copper.md",
    hash: "revision",
    size: 7,
    mtimeNs: 1,
  })),
  loadSession: vi.fn(
    async (): Promise<Record<string, unknown>> => ({
      tabs: [],
      activePath: null,
      leftCollapsed: false,
      rightCollapsed: false,
      favorites: [],
      tasksProjectOrder: [],
      tasksPinnedProjects: [],
      tasksListColumnWidths: {},
    }),
  ),
  saveSession: vi.fn(async () => undefined),
  archiveFile: vi.fn(
    async (_vaultId: string, path: string) => `Archive/${path}`,
  ),
  restoreFile: vi.fn(async (_vaultId: string, path: string) =>
    path.replace(/^Archive\//, ""),
  ),
  indexVault: vi.fn(async () => 0),
  trashFile: vi.fn(async () => undefined),
  stayOnTop: vi.fn(async (on?: boolean) => on ?? false),
  updateProperties: vi.fn(async () => undefined),
  readProperties: vi.fn(async () => ({
    raw: "",
    body: "",
    values: {} as Record<string, unknown>,
  })),
  moveNote: vi.fn(async () => undefined),
  exportNote: vi.fn(async (): Promise<"saved" | "canceled"> => "saved"),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

vi.mock("@/lib/copper", () => ({
  copper: {
    assistant: {
      state: async () => ({
        config: {
          provider: null,
          models: {},
          ollamaUrl: "http://localhost:11434",
          customUrl: "",
          routines: [],
        },
        keys: [],
        chatgpt: [],
        secureStorage: true,
        secretsLocked: false,
        ready: false,
      }),
      subscribe: () => () => undefined,
    },
    system: {
      stayOnTop: mocks.stayOnTop,
      appInfo: async () => ({
        name: "Copper",
        version: "0.1.0",
        platform: "macos",
      }),
    },
    vaults: {
      hasOtherSettings: async () => false,
      list: async () => [{ id: "demo", name: "Demo", path: "/tmp/demo" }],
    },
    files: {
      noteOpened: async () => null,
      loadMarks: async () => [],
      saveMarks: async () => undefined,
      tree: async () => ({
        name: "Demo Vault",
        path: "",
        kind: "directory",
        children: mocks.emptyTree
          ? []
          : [
              {
                name: "Inbox",
                path: "Inbox",
                kind: "directory",
                children: [
                  {
                    name: "quick-thought.md",
                    path: "Inbox/quick-thought.md",
                    kind: "file",
                    fileKind: "markdown",
                    typeLabel: "MD",
                  },
                ],
              },
              {
                name: "Projects",
                path: "Projects",
                kind: "directory",
                children: [
                  {
                    name: "architecture.md",
                    path: "Projects/architecture.md",
                    kind: "file",
                    fileKind: "markdown",
                    typeLabel: "MD",
                  },
                ],
              },
              {
                name: "root-note.md",
                path: "root-note.md",
                kind: "file",
                fileKind: "markdown",
                typeLabel: "MD",
              },
              {
                name: "app.ts",
                path: "app.ts",
                kind: "file",
                fileKind: "code",
                typeLabel: "TS",
              },
              {
                name: "photo.png",
                path: "photo.png",
                kind: "file",
                fileKind: "image",
                typeLabel: "PNG",
              },
            ],
      }),
      locks: async () => {
        if (mocks.locksError) throw new Error(mocks.locksError);
        return mocks.locks;
      },
      setLock: async (_vaultId: string, path: string, locked: boolean) => {
        mocks.locks = mocks.locks.filter((lock) => lock !== path);
        if (locked) mocks.locks = [...mocks.locks, path];
        return mocks.locks;
      },
      createFile: mocks.createFile,
      createFolder: mocks.createFolder,
      previewRename: mocks.previewRename,
      rename: mocks.renameFile,
      archive: mocks.archiveFile,
      restore: mocks.restoreFile,
      trash: mocks.trashFile,
      exportNote: mocks.exportNote,
      binaryMetadata: async () => ({ mimeType: "image/png", size: 8 }),
      readBinary: async () => new Uint8Array(8),
      read: async (_vaultId: string, path: string) => [
        mocks.readFile?.(path) ?? mocks.noteText,
        { path: "Inbox/copper.md", hash: "revision", size: 7, mtimeNs: 1 },
      ],
      save: mocks.saveFile,
    },
    journal: {
      listEntries: async () => mocks.journalEntries,
      listProblems: async () => mocks.journalProblems,
    },
    search: {
      suggestLinks: mocks.suggestLinks,
      notePathByTitle: mocks.notePathByTitle,
      rebuild: async () => 2,
      indexVault: mocks.indexVault,
      notes: async (_vaultId: string, scope: string) => {
        const rows = [
          {
            path: "Inbox/copper.md",
            title: "Copper MVP",
            snippet: "A fast, beautiful, local-first Markdown editor.",
            tags: ["product"],
            mtimeNs: 2,
          },
          {
            path: "Projects/architecture.md",
            title: "Architecture",
            snippet: "Desktop shell notes.",
            tags: ["engineering"],
            mtimeNs: 1,
          },
          {
            path: ".copper/tasks/issues/COPP-1-board.md",
            title: "Fast board",
            snippet: "Ship the kanban board.",
            tags: ["ui"],
            mtimeNs: 3,
          },
        ];
        if (scope === "all") return rows;
        return rows.filter(
          (note) => note.path === scope || note.path.startsWith(`${scope}/`),
        );
      },
      query: async () => mocks.searchHits,
      passages: async () => mocks.searchHits,
      findPassages: async () => ({ hits: mocks.searchHits }),
      records: async () => [
        {
          path: "Trips/Lisbon.md",
          title: "Lisbon",
          snippet: "",
          tags: ["travel"],
          mtimeNs: 2,
          properties: { status: "active" },
        },
        {
          path: "Trips/Porto.md",
          title: "Porto",
          snippet: "",
          tags: [],
          mtimeNs: 1,
          properties: { status: "done" },
        },
      ],
      indexFile: async () => undefined,
      removeIndexed: async () => undefined,
    },
    settings: {
      load: async () => ({
        theme: "system",
        fontSize: 14,
        lineHeight: 1.55,
        tabSize: 2,
        wrapping: true,
        attachmentFolder: "attachments",
        libraryFolder: "Library/Inbox",
        navigationLayout: mocks.navigationLayout,
      }),
      save: async (settings: { navigationLayout: "note-list" | "tree" }) => {
        mocks.navigationLayout = settings.navigationLayout;
      },
      loadSession: mocks.loadSession,
      saveSession: mocks.saveSession,
    },
    git: {
      status: async () => mocks.gitStatus,
      diff: async () => ({ path: "a.md", text: "", binary: false }),
      publish: async () => ({
        kind: "error",
        reason: "not_git",
        changedPaths: [],
        siblingPaths: [],
      }),
    },
    events: {
      listenToVaultEvents: async () => () => undefined,
    },
    properties: {
      read: mocks.readProperties,
      update: mocks.updateProperties,
      move: mocks.moveNote,
    },
    backlinks: {
      list: async () => mocks.backlinks,
      mentions: async () => [],
    },
    noteTodos: {
      list: async () => mocks.todos,
    },
    vaultFiles: {
      read: async (_vaultId: string, name: string) => ({
        data: name === "review" ? mocks.review : null,
        revision: "",
      }),
      write: async (_vaultId: string, name: string, data: ReviewData) => {
        if (name === "review") mocks.review = data;
        return "";
      },
    },
    tasks: {
      listIssues: async () => [
        {
          path: ".copper/tasks/issues/COPP-1-board.md",
          id: "COPP-1",
          title: "Fast board",
          status: "todo",
          priority: "high",
          project: "copper",
          labels: ["ui"],
          due: null,
          rank: "A",
          created: "",
          updated: "",
        },
      ],
      listProjects: async () => [
        {
          path: ".copper/tasks/projects/copper.md",
          id: "copper",
          title: "Copper",
          status: "started",
          labels: [],
          start: null,
          target: null,
          counts: {
            backlog: 0,
            todo: 1,
            in_progress: 0,
            done: 0,
            canceled: 0,
          },
        },
      ],
      getIssue: async () => ({
        path: ".copper/tasks/issues/COPP-1-board.md",
        id: "COPP-1",
        title: "Fast board",
        status: "todo",
        priority: "high",
        project: "copper",
        labels: ["ui"],
        due: null,
        rank: "A",
        created: "",
        updated: "",
        body: "# Fast board\n",
      }),
      getProject: async () => ({
        path: ".copper/tasks/projects/copper.md",
        id: "copper",
        title: "Copper",
        status: "started",
        labels: [],
        start: null,
        target: null,
        counts: {
          backlog: 0,
          todo: 1,
          in_progress: 0,
          done: 0,
          canceled: 0,
        },
        body: "# Copper\n",
      }),
      createIssue: async () => undefined,
      updateIssue: async () => undefined,
      moveIssue: async () => undefined,
      createProject: async () => undefined,
      updateProject: async () => undefined,
    },
  },
}));

export function getAppShellMocks() {
  return mocks;
}

export function renderShell({
  realEditor = false,
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
} = {}) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 1280,
  });
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <SettingsProvider>
          <AppShell vaultId="demo" vaultName="Demo Vault">
            {realEditor ? undefined : <div>Editor body</div>}
          </AppShell>
        </SettingsProvider>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

export function resetAppShellMocks() {
  mocks.navigationLayout = "note-list";
  mocks.emptyTree = false;
  mocks.locks = [];
  mocks.locksError = "";
  mocks.readFile = undefined;
  mocks.searchHits = [];
  mocks.review = { version: 1, notes: [] };
  mocks.backlinks = [];
  mocks.suggestLinks.mockReset();
  mocks.notePathByTitle.mockReset();
  mocks.journalProblems = [];
  mocks.journalEntries = [];
  mocks.gitStatus = { kind: "not_git" };
  mocks.createFile.mockClear();
  mocks.createFolder.mockClear();
  mocks.previewRename.mockReset();
  mocks.renameFile.mockReset();
  mocks.renameFile.mockImplementation(async (_vaultId, _from, to) => ({
    path: to,
    updated: [],
    failed: 0,
  }));
  mocks.saveFile.mockClear();
  mocks.noteText = "# Note\n";
  mocks.loadSession.mockReset();
  mocks.loadSession.mockImplementation(async () => ({
    tabs: [],
    activePath: null,
    leftCollapsed: false,
    rightCollapsed: false,
    favorites: [],
    tasksProjectOrder: [],
    tasksPinnedProjects: [],
    tasksListColumnWidths: {},
  }));
  mocks.saveSession.mockClear();
  mocks.archiveFile.mockClear();
  mocks.restoreFile.mockClear();
  mocks.indexVault.mockReset();
  mocks.trashFile.mockClear();
  mocks.exportNote.mockReset();
  mocks.exportNote.mockResolvedValue("saved");
}
