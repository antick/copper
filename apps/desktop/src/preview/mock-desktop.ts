import { EMPTY_SKETCH } from "@/features/boards/drawing-files";
import { DEFAULT_ISSUE_ID_PREFIX } from "@/lib/copper/task-settings";
import {
  dispatchPreviewAssistant,
  onPreviewAssistant,
  PREVIEW_ASSISTANT_UNHANDLED,
} from "@/preview/preview-assistant-service";
import {
  PREVIEW_DATA_FILES,
  PREVIEW_SVG,
  previewTone,
  previewToneBytes,
} from "@/preview/preview-data-files";
import { previewIssues } from "@/preview/preview-issues";
import {
  dispatchPreviewJournal,
  PREVIEW_JOURNAL_UNHANDLED,
  seedPreviewJournal,
} from "@/preview/preview-journal-service";
import {
  dispatchPreviewLock,
  PREVIEW_LOCK_UNHANDLED,
  previewLocks,
} from "@/preview/preview-locks";
import {
  parsePreviewFrontmatter,
  serializePreviewFrontmatter,
} from "@/preview/preview-markdown";
import {
  dispatchPreviewTask,
  PREVIEW_TASK_UNHANDLED,
} from "@/preview/preview-task-service";
import {
  dispatchPreviewVaultFile,
  followPreviewMove,
  PREVIEW_FILE_UNHANDLED,
} from "@/preview/preview-vault-files";
import {
  dispatchPreviewTool,
  PREVIEW_TOOL_UNHANDLED,
} from "@/preview/preview-vault-tools";
import { PREVIEW_VAULT_TREE } from "@/preview/preview-vault-tree";
import { mimeTypeOf } from "../../shared/file-kinds";
import { parseFocus } from "../../shared/focus";
import { localDay } from "../../shared/local-day";
import { lockAround } from "../../shared/locks";
import { readMentions, replaceMentions } from "../../shared/mentions";
import { movedValue, type PropertyScalar } from "../../shared/moved-value";
import { changeLinks, linkExcerpt } from "../../shared/note-links";
import {
  changeTodoAt,
  findTodoLine,
  findTodos,
  parseTodo,
  replaceTodo,
  type TodoChange,
} from "../../shared/note-todos";
import { defaultPreferences } from "../../shared/preferences";
import {
  isArchivedTaskPath,
  isTaskSourcePath,
  TASK_ARCHIVE_DIR,
  TASKS_DIR,
} from "../../shared/task-paths";
import {
  isArchivedNote,
  relativePath,
  resolveVaultPath,
} from "../../shared/vault-links";
import SAMPLE_PDF from "../../tests/fixtures/library/sample.pdf?raw";

const PREVIEW_VERSIONS = [
  {
    commit: "a".repeat(40),
    date: "2026-12-24T16:38:00+05:30",
    subject: "Describe tasks and projects",
    path: "Inbox/copper.md",
    added: 2,
    removed: 1,
    diff: "@@ -1,5 +1,6 @@\n # Copper\n \n-A local-first workspace for notes.\n+A local-first workspace for notes, tasks, and projects.\n+\n Markdown files in this folder are the source of truth.\n@@ -12,2 +13,2 @@\n - [x] Open a Vault\n - [ ] Write notes\n",
  },
  {
    commit: "b".repeat(40),
    date: "2026-12-24T10:27:00+05:30",
    subject: "Copper: 3 files updated",
    path: "Inbox/start.md",
    from: "Inbox/draft.md",
    added: 0,
    removed: 0,
    diff: "",
  },
  {
    commit: "c".repeat(40),
    date: "2026-12-20T09:12:00+05:30",
    subject: "First note",
    path: "Inbox/draft.md",
    added: 3,
    removed: 0,
    diff: "@@ -0,0 +1,3 @@\n+# Copper\n+\n+A local-first workspace for notes.\n",
  },
];

const previewName = (path: string) =>
  path.split("/").at(-1)?.replace(/\.md$/i, "") ?? path;

function previewMentions(path: string) {
  const name = previewName(path);
  return [...previewFiles].flatMap(([source, contents]) => {
    if (
      source === path ||
      !source.endsWith(".md") ||
      /^(\.copper|Archive)\//.test(source) ||
      contents.toLowerCase().includes(`[[${name.toLowerCase()}`)
    )
      return [];
    const snippet = readMentions(contents, [name]);
    return snippet
      ? [{ path: source, title: previewName(source), snippet }]
      : [];
  });
}

const PREVIEW_BOARD =
  '{\n  "nodes": [\n    {\n      "id": "group1",\n      "type": "group",\n      "label": "Launch plan",\n      "x": -40,\n      "y": -80,\n      "width": 620,\n      "height": 340\n    },\n    {\n      "id": "text1",\n      "type": "text",\n      "text": "# Goals\\n- Ship the **Library**\\n- Draw boards",\n      "x": 0,\n      "y": -20,\n      "width": 240,\n      "height": 140\n    },\n    {\n      "id": "sticky1",\n      "type": "text",\n      "text": "Remember the demo",\n      "x": 300,\n      "y": -20,\n      "width": 200,\n      "height": 160,\n      "color": "3",\n      "copperShape": "sticky"\n    },\n    {\n      "id": "file1",\n      "type": "file",\n      "file": "Inbox/copper.md",\n      "x": 700,\n      "y": -40,\n      "width": 300,\n      "height": 220\n    },\n    {\n      "id": "link1",\n      "type": "link",\n      "url": "https://example.com/docs",\n      "x": 700,\n      "y": 240,\n      "width": 280,\n      "height": 90\n    },\n    {\n      "id": "shape1",\n      "type": "text",\n      "text": "Decision",\n      "x": 120,\n      "y": 330,\n      "width": 180,\n      "height": 110,\n      "copperShape": "diamond",\n      "color": "5"\n    }\n  ],\n  "edges": [\n    {\n      "id": "edge1",\n      "fromNode": "text1",\n      "fromSide": "right",\n      "toNode": "file1",\n      "toSide": "left",\n      "toEnd": "arrow",\n      "label": "details"\n    }\n  ]\n}\n';

const DEMO_ID = "demo-vault";
const DEMO_PATH = "~/Documents/Notes";
const hour = 3_600_000_000_000;

const COPPER_MD = `---
title: Copper
type: essay
status: evergreen
date: 2026-08-16
tags:
  - product
  - research
---

# Copper

A local-first workspace for notes, tasks, and projects.

Markdown files in this folder are the source of truth. See [[Architecture]] and #research.

- [x] Open a Vault
- [ ] Write notes
- [ ] Plan the next step in Tasks
`;

const ARCHITECTURE_MD = `---
title: Architecture
type: reference
status: active
tags:
  - research
---

# Architecture

Copper uses **Electron**, a Node.js core, and CodeMirror 6.

## Principles

- Markdown files are canonical.
- SQLite is a disposable index.
- The editor stays responsive.
`;

const QUICK_THOUGHT_MD = `# Quick thought

Capture a spark before it disappears. Inbox is for unsorted notes.
`;

const DAILY_MD = `---
type: journal
status: active
---

# Daily

What moved today, what is blocked, and what to write tomorrow.

- [ ] Send the release notes to Sam #release [due:: 2026-12-22] [priority:: high]
- [ ] Review the Architecture note with the team [due:: ${localDay()}]
- [ ] Book the **studio** for the demo [due:: 2027-01-04] [priority:: low]

> [!warning] Waiting on design
> The new icons are not final. Ship with the old ones if they slip.

| Area | Owner | Status |
| --- | --- | --- |
| Notes | Mina | On track |
| Tasks | [[Copper]] | **Blocked** |
`;

const OUTLINE_MD = `# Outline

- Problem
- Product direction
- Performance proof
`;

const previewFiles = new Map<string, string>([
  ["Boards/Plan.canvas", PREVIEW_BOARD],
  ["Boards/Idea.excalidraw", EMPTY_SKETCH],
  [
    "Library/Inbox/sample.md",
    '---\ntype: library-item\nsource: "Library/Inbox/sample.pdf"\nadded: 2026-12-23\nreading: reading\n---\n\n# sample\n\n[Open PDF](sample.pdf)\n',
  ],
  ...PREVIEW_DATA_FILES,
  ["Inbox/copper.md", COPPER_MD],
  ["Inbox/quick-thought.md", QUICK_THOUGHT_MD],
  ["Inbox/daily.md", DAILY_MD],
  ["Projects/Copper/architecture.md", ARCHITECTURE_MD],
  ["Projects/Copper/drafts/outline.md", OUTLINE_MD],
  ["Projects/Copper/app.ts", "export const copper = true;\n"],
  ["Projects/Copper/config.json", '{\n  "theme": "linen"\n}\n'],
  ["README", "Copper demo Vault\n"],
  ["Archive/Projects/retired.md", "# Retired\n\nAn archived note.\n"],
  [
    ".copper/tasks/projects/copper.md",
    `---
type: project
id: copper
status: started
labels:
  - app
---

# Copper

Local-first workspace.
`,
  ],
  [
    ".copper/tasks/issues/DEMO-1-fast-board.md",
    `---
type: issue
id: DEMO-1
status: todo
priority: high
project: copper
labels:
  - ui
rank: A
created: 2026-08-29T00:00:00.000Z
updated: 2026-08-29T00:00:00.000Z
---

# Fast board

Ship the kanban board.
`,
  ],
  [
    ".copper/tasks/issues/DEMO-2-projects.md",
    `---
type: issue
id: DEMO-2
status: in_progress
priority: medium
project: copper
labels:
  - ui
rank: B
created: 2026-08-29T00:00:00.000Z
updated: 2026-08-29T00:00:00.000Z
---

# Project list

Scope issues by project.
`,
  ],
  ...previewIssues(),
]);

window.copperMediaUrl = previewTone;
const previewBinaryFiles = new Map<string, Uint8Array>([
  ["Data/badge.svg", new TextEncoder().encode(PREVIEW_SVG)],
  ["Library/Inbox/sample.pdf", new TextEncoder().encode(SAMPLE_PDF)],
  [
    "assets/copper.png",
    Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      ),
      (character) => character.charCodeAt(0),
    ),
  ],
]);

let previewSpeech = false;
let previewSession = {
  tabs: [{ path: "Inbox/copper.md", preview: false }],
  activePath: "Inbox/copper.md" as string | null,
  leftCollapsed: false,
  rightCollapsed: false,
  favorites: ["Inbox/copper.md", "Inbox/daily.md"],
  workspaceMode: "notes" as "notes" | "tasks",
  tasksView: "board" as "list" | "board",
  tasksProject: null as string | null,
  tasksDestination: "all" as const,
  tasksProjectView: "board" as const,
};

let previewSettings = {
  theme: "light",
  lightTheme: "linen" as const,
  darkTheme: "graphite" as const,
  fontFamily: "inter" as const,
  fontSize: 15,
  lineHeight: 1.65,
  tabSize: 2,
  wrapping: true,
  formatBar: true,
  calculations: true,
  spellCheck: true,
  currencyRates: false,
  accentColor: "",
  attachmentFolder: "attachments",
  libraryFolder: "Library/Inbox",
  templatesFolder: "Templates",
  hiddenFolders: [] as string[],
  navigationLayout: "note-list" as const,
  issueIdPrefix: DEFAULT_ISSUE_ID_PREFIX,
  captureShortcut: "",
  captureCopiedText: false,
  ...defaultPreferences,
};

let NOTES = [
  {
    path: "Inbox/copper.md",
    title: "Copper",
    snippet:
      "A local-first workspace for notes, tasks, and projects. Markdown files in this folder are the source of truth.",
    tags: ["product", "research"],
    mtimeNs: Date.now() * 1_000_000,
  },
  {
    path: "Inbox/quick-thought.md",
    title: "Quick thought",
    snippet:
      "Capture a spark before it disappears. Inbox is for unsorted notes.",
    tags: ["inbox"],
    mtimeNs: Date.now() * 1_000_000 - 4 * hour,
  },
  {
    path: "Inbox/daily.md",
    title: "Daily",
    snippet: "What moved today, what is blocked, and what to write tomorrow.",
    tags: ["journal"],
    mtimeNs: Date.now() * 1_000_000 - 22 * hour,
  },
  {
    path: "Projects/Copper/architecture.md",
    title: "Architecture",
    snippet: "Copper uses Electron, a Node.js core, and CodeMirror 6.",
    tags: ["research"],
    mtimeNs: Date.now() * 1_000_000 - 2 * hour,
  },
  {
    path: "Projects/Copper/drafts/outline.md",
    title: "Outline",
    snippet: "Problem, product direction, and performance proof.",
    tags: ["product"],
    mtimeNs: Date.now() * 1_000_000 - 8 * hour,
  },
  {
    path: "Archive/Projects/retired.md",
    title: "Retired",
    snippet: "An archived note.",
    tags: [],
    mtimeNs: Date.now() * 1_000_000 - 30 * hour,
  },
  {
    path: ".copper/tasks/projects/copper.md",
    title: "Copper",
    snippet: "Local-first workspace.",
    tags: ["app"],
    mtimeNs: Date.now() * 1_000_000 - 1 * hour,
  },
  {
    path: ".copper/tasks/issues/DEMO-1-fast-board.md",
    title: "Fast board",
    snippet: "Ship the kanban board.",
    tags: ["ui"],
    mtimeNs: Date.now() * 1_000_000 - 3 * hour,
  },
  {
    path: ".copper/tasks/issues/DEMO-2-projects.md",
    title: "Project list",
    snippet: "Scope issues by project.",
    tags: ["ui"],
    mtimeNs: Date.now() * 1_000_000 - 5 * hour,
  },
];

seedPreviewJournal(previewFiles);

function notesFor(folder: unknown) {
  const scope = typeof folder === "string" ? folder : "all";
  if (!scope || scope === "all") {
    return NOTES.filter((note) => !note.path.startsWith("Archive/"));
  }
  if (scope === "Archive") {
    return NOTES.filter((note) => note.path.startsWith("Archive/"));
  }
  return NOTES.filter(
    (note) =>
      !note.path.startsWith("Archive/") &&
      (note.path === scope || note.path.startsWith(`${scope}/`)),
  );
}

const frontmatterFor = (path: string) =>
  parsePreviewFrontmatter(previewFiles, path);

function noteFromFile(path: string) {
  const content = previewFiles.get(path) ?? "";
  const title =
    /^#\s+(.+)$/m.exec(content)?.[1] ??
    path.split("/").at(-1)?.replace(/\.md$/i, "") ??
    path;
  const body = content
    .replace(/^---[\s\S]*?---\n?/, "")
    .replace(/^#+\s+/gm, "")
    .trim();
  return {
    path,
    title,
    snippet: body.slice(0, 120),
    tags: (frontmatterFor(path).values.tags as string[] | undefined) ?? [],
    mtimeNs: Date.now() * 1_000_000,
  };
}

let previewUndo:
  | {
      token: string;
      from: string;
      to: string;
      before: Map<string, string>;
      after: string;
    }
  | undefined;
let previewOnTop = false;
let previewShapes: unknown[] = [];

function dispatch(cmd: string, args?: Record<string, unknown>): unknown {
  const fileResult = dispatchPreviewVaultFile(cmd, args ?? {});
  if (fileResult !== PREVIEW_FILE_UNHANDLED) return fileResult;
  const result = dispatchCommand(cmd, args);
  followPreviewMove(cmd, args ?? {}, result);
  return result;
}

function dispatchCommand(cmd: string, args?: Record<string, unknown>): unknown {
  const payload = (args ?? {}) as Record<string, unknown>;
  const lockResult = dispatchPreviewLock(cmd, payload);
  if (lockResult !== PREVIEW_LOCK_UNHANDLED) return lockResult;
  const taskResult = dispatchPreviewTask(
    cmd,
    payload,
    previewFiles,
    previewSettings.issueIdPrefix,
  );
  if (taskResult !== PREVIEW_TASK_UNHANDLED) return taskResult;
  const journalResult = dispatchPreviewJournal(cmd, payload, previewFiles);
  if (journalResult !== PREVIEW_JOURNAL_UNHANDLED) return journalResult;
  const toolResult = dispatchPreviewTool(
    cmd,
    payload,
    previewFiles,
    previewBinaryFiles,
  );
  if (toolResult !== PREVIEW_TOOL_UNHANDLED) return toolResult;
  switch (cmd) {
    case "app_info":
      return {
        name: "Copper",
        // `?whats-new` shows the card that comes after an update.
        version: new URLSearchParams(window.location.search).has("whats-new")
          ? "0.4.0"
          : "0.1.0",
        platform: "macos",
      };
    case "pick_vault_folder":
      return DEMO_PATH;
    case "list_recent_vaults":
      if (new URLSearchParams(window.location.search).has("empty")) {
        return [];
      }
      return [{ id: DEMO_ID, name: "demo-vault", path: DEMO_PATH }];
    case "open_vault":
      return { id: DEMO_ID, name: "demo-vault", path: DEMO_PATH };
    case "close_vault":
      return null;
    case "load_sketch_library":
      return previewShapes;
    case "save_sketch_library":
      previewShapes = payload.items as unknown[];
      return null;
    case "load_settings":
      return previewSettings;
    case "save_settings":
      previewSettings = payload.settings as typeof previewSettings;
      return null;
    case "save_session":
      previewSession = payload.session as typeof previewSession;
      return null;
    case "load_focus":
      return {
        revision: "",
        data: localStorage.getItem("demo-focus")
          ? parseFocus(String(localStorage.getItem("demo-focus")))
          : null,
      };
    case "save_focus":
      localStorage.setItem("demo-focus", String(payload.raw));
      return "";
    case "focus_desktop":
      return null;
    case "load_session":
      return previewSession;
    case "index_open_vault":
    case "rebuild_vault_index":
      return NOTES.length;
    case "index_file_path":
    case "index_file_paths": {
      const paths = (payload.paths as string[] | undefined) ?? [
        String(payload.path ?? ""),
      ];
      for (const path of paths) {
        NOTES = NOTES.filter((item) => item.path !== path);
        if (/\.(md|markdown)$/i.test(path) && previewFiles.has(path)) {
          NOTES = [...NOTES, noteFromFile(path)];
        }
      }
      return null;
    }
    case "remove_indexed_file":
      NOTES = NOTES.filter((item) => item.path !== payload.path);
      return null;
    case "duplicate_file": {
      const path = String(payload.path);
      const copy = path.replace(/(\.[^./]+)$/, " copy$1");
      previewFiles.set(copy, previewFiles.get(path) ?? "");
      return copy;
    }
    case "file_facts":
      return {
        size: 48_200,
        mtimeMs: Date.UTC(2026, 11, 20),
        absolute: `/home/demo/${payload.path}`,
      };
    case "show_in_folder":
    case "open_in_app":
      return null;
    case "vault_tree":
      return PREVIEW_VAULT_TREE;
    case "note_path_by_title":
      return (
        notesFor("all").find(
          (note) =>
            note.title.toLowerCase() === String(payload.title).toLowerCase(),
        )?.path ?? null
      );
    case "list_notes":
      return notesFor(payload.folder);
    case "search_vault": {
      const query = String(payload.query ?? "").toLowerCase();
      const archiveOnly = payload.folder === "Archive";
      return NOTES.filter(
        (note) =>
          (archiveOnly
            ? note.path.startsWith("Archive/")
            : !note.path.startsWith("Archive/")) &&
          [note.title, note.snippet, note.path, ...note.tags]
            .join(" ")
            .toLowerCase()
            .includes(query),
      );
    }
    case "create_folder":
      return String(payload.path ?? "");
    case "create_file": {
      const path = String(payload.path ?? "");
      if (previewFiles.has(path))
        throw new Error("A note already exists there");
      previewFiles.set(path, String(payload.contents ?? ""));
      return path;
    }
    case "save_file": {
      const path = String(payload.path ?? "");
      const contents = String(payload.contents ?? "");
      previewFiles.set(path, contents);
      return {
        path,
        size: contents.length,
        mtimeNs: Date.now() * 1_000_000,
        hash: "preview",
      };
    }
    case "trash_path": {
      const path = String(payload.path ?? "");
      previewFiles.delete(path);
      previewBinaryFiles.delete(path);
      NOTES = NOTES.filter(
        (item) => item.path !== path && !item.path.startsWith(`${path}/`),
      );
      return null;
    }
    case "archive_file":
    case "restore_file": {
      const from = String(payload.path ?? "");
      const to =
        cmd === "archive_file"
          ? isTaskSourcePath(from)
            ? from.replace(`${TASKS_DIR}/`, `${TASK_ARCHIVE_DIR}/`)
            : `Archive/${from}`
          : isArchivedTaskPath(from)
            ? from.replace(`${TASK_ARCHIVE_DIR}/`, `${TASKS_DIR}/`)
            : from.replace(/^Archive\//, "");
      const contents = previewFiles.get(from);
      if (contents == null || previewFiles.has(to)) {
        throw new Error("Archive destination is unavailable");
      }
      previewFiles.delete(from);
      previewFiles.set(to, contents);
      NOTES = NOTES.map((note) =>
        note.path === from ? { ...note, path: to } : note,
      );
      return to;
    }
    case "preview_rename":
    case "rename_path": {
      const from = String(payload.from ?? "");
      const to = String(payload.to ?? "");
      const moved = (path: string) =>
        path === from || path.startsWith(`${from}/`)
          ? to + path.slice(from.length)
          : path;
      const stem = (path: string) =>
        path.split("/").at(-1)?.replace(/\.md$/i, "") ?? path;
      const snapshot = JSON.stringify([...previewFiles]);
      const examples = [];
      const updated: string[] = [];
      const locked: string[] = [];
      const next = new Map<string, string>();
      for (const [path, contents] of previewFiles) {
        const value = changeLinks(contents, {
          wiki: (note) =>
            note.toLowerCase() === stem(from).toLowerCase() ? stem(to) : null,
          path: (target) => {
            const full = resolveVaultPath(
              path.split("/").slice(0, -1).join("/"),
              target,
            );
            return full &&
              previewFiles.has(full) &&
              (moved(path) !== path || moved(full) !== full)
              ? relativePath(moved(path), moved(full))
              : null;
          },
        });
        if (contents !== value && lockAround(path, previewLocks())) {
          locked.push(path);
          next.set(path, contents);
          continue;
        }
        if (contents !== value) {
          updated.push(path);
          examples.push(linkExcerpt(contents, value));
        }
        next.set(moved(path), value);
      }
      if (cmd === "preview_rename")
        return { review: snapshot, updated, examples, failed: 0, locked };
      if (payload.review !== undefined && payload.review !== snapshot)
        throw new Error("The files changed.");
      let files = next;
      if (payload.undo) {
        if (
          !previewUndo ||
          previewUndo.token !== payload.undo ||
          previewUndo.from !== to ||
          previewUndo.to !== from ||
          previewUndo.after !== snapshot
        )
          throw new Error("The files changed.");
        files = previewUndo.before;
        previewUndo = undefined;
      } else {
        if (next.size !== previewFiles.size)
          throw new Error("Destination already exists");
        previewUndo = {
          token: crypto.randomUUID(),
          from,
          to,
          before: new Map(previewFiles),
          after: JSON.stringify([...next]),
        };
      }
      previewFiles.clear();
      for (const [path, contents] of files) previewFiles.set(path, contents);
      NOTES = NOTES.map((note) => ({ ...note, path: moved(note.path) }));
      return {
        path: to,
        updated,
        failed: 0,
        locked,
        undo: previewUndo?.token,
      };
    }
    case "export_note":
      throw new Error("Open Copper on desktop to save an export.");
    case "suggest_links": {
      const query = String(payload.query ?? "").toLowerCase();
      return notesFor("all")
        .filter((note) => note.title.toLowerCase().includes(query))
        .slice(0, 8)
        .map(({ path, title }) => ({ path, title, link: title }));
    }
    case "list_note_records": {
      const query = String(payload.query ?? "").toLowerCase();
      return notesFor("all")
        .filter(
          (note) =>
            !note.path.startsWith(".copper/") &&
            `${note.title} ${note.snippet}`.toLowerCase().includes(query),
        )
        .map((note) => ({
          ...note,
          ...(note.path.endsWith("/architecture.md")
            ? { image: "Data/badge.svg" }
            : {}),
          properties: frontmatterFor(note.path).values,
        }));
    }
    case "stay_on_top":
      previewOnTop =
        payload.on === undefined ? previewOnTop : payload.on === true;
      return previewOnTop;
    case "add_spelling_word":
      return true;
    case "currency_rates":
      return previewSettings.currencyRates
        ? {
            date: "2026-12-24",
            euro: { EUR: 1, USD: 1.0842, GBP: 0.83, INR: 91.4, JPY: 163.2 },
          }
        : null;
    case "edit_selection":
      document.execCommand(String(payload.action));
      return null;
    case "binary_file_metadata": {
      const path = String(payload.path ?? "");
      const bytes = previewBinaryFiles.get(path);
      if (!bytes) throw new Error("The image no longer exists");
      return {
        mimeType: mimeTypeOf(path) ?? "image/png",
        size: bytes.length,
      };
    }
    case "save_pasted_image": {
      const path = `${payload.attachmentFolder}/${payload.name}.png`;
      previewBinaryFiles.set(
        path,
        Uint8Array.from(atob(String(payload.data)), (character) =>
          character.charCodeAt(0),
        ),
      );
      return path;
    }
    case "capture_shortcut":
      return {
        registered: Boolean(previewSettings.captureShortcut),
        command: "copper --capture",
      };
    case "terminal_command":
      return {
        name: "copper",
        path: "~/.local/bin/copper",
        added: payload.action === "add",
        supported: true,
      };
    case "open_capture":
    case "cancel_web_clip":
      return null;
    // The demo has no speech model, so it writes a sample.
    case "speech_model":
    case "remove_speech_model":
      previewSpeech &&= cmd === "speech_model";
      return { ready: previewSpeech };
    case "download_speech_model":
      previewSpeech = true;
      return { ready: true };
    case "cancel_speech_download":
    case "stop_speech":
      return null;
    case "read_sound":
      return previewToneBytes();
    case "write_speech":
      return {
        language: "en",
        next: 30,
        parts: [
          { from: 0, to: 9, text: "We start with the beds near the wall." },
          { from: 9, to: 20, text: "The soil comes on Friday." },
        ],
      };
    case "clip_web_page":
      throw new Error("The demo can’t download pages");
    case "add_pdf_to_library":
      return null;
    case "open_pdf_externally":
      return null;
    case "find_library_note": {
      const source = String(payload.path ?? "");
      const notes = [...previewFiles]
        .filter(
          ([, contents]) =>
            contents.includes("type: library-item") &&
            contents.includes(`source: "${source}"`),
        )
        .map(([path]) => path);
      return notes.find((path) => !isArchivedNote(path)) ?? notes[0] ?? null;
    }
    case "create_library_note": {
      const pdfPath = String(payload.path ?? "");
      const found = dispatch("find_library_note", { path: pdfPath });
      if (typeof found === "string") {
        if (!isArchivedNote(found)) return { pdfPath, notePath: found };
        const restored = dispatch("restore_file", { path: found });
        return { pdfPath, notePath: restored, restoredFrom: found };
      }
      const notePath = pdfPath.replace(/\.pdf$/i, ".md");
      const name = pdfPath.split("/").at(-1) ?? pdfPath;
      previewFiles.set(
        notePath,
        `---\ntype: library-item\nsource: "${pdfPath}"\nadded: 2026-12-23\n---\n\n# ${name.replace(/\.pdf$/i, "")}\n\n[Open PDF](${encodeURI(name)})\n`,
      );
      return { pdfPath, notePath };
    }
    case "read_binary_file": {
      const path = String(payload.path ?? "");
      const bytes = previewBinaryFiles.get(path);
      if (!bytes) throw new Error("The image no longer exists");
      return bytes;
    }
    case "read_file": {
      const path = String(payload.path ?? "");
      const contents = previewFiles.get(path);
      if (contents == null)
        throw Object.assign(new Error("The file no longer exists"), {
          code: "not_found",
        });
      return [
        contents,
        {
          path,
          size: contents.length,
          mtimeNs: 0,
          hash: "preview",
        },
      ];
    }
    case "read_properties":
      return frontmatterFor(String(payload.path ?? ""));
    case "move_note_property": {
      const name = String(payload.name);
      const { values } = frontmatterFor(String(payload.path));
      return dispatch("update_properties", {
        ...payload,
        values: {
          [name]: movedValue(values[name], payload.value as PropertyScalar),
        },
      });
    }
    case "update_properties": {
      const path = String(payload.path ?? "");
      const properties = frontmatterFor(path);
      previewFiles.set(
        path,
        `---\n${serializePreviewFrontmatter({ ...properties.values, ...(payload.values as Record<string, unknown>) })}\n---\n${properties.body}`,
      );
      const contents = previewFiles.get(path) ?? "";
      return [
        contents,
        {
          path,
          size: contents.length,
          mtimeNs: Date.now() * 1_000_000,
          hash: "preview",
        },
      ];
    }
    case "list_mentions":
      return previewMentions(String(payload.path));
    case "link_mentions": {
      const path = String(payload.path);
      const name = previewName(path);
      const sources = payload.sources as string[];
      const isOpen = (source: string) => !lockAround(source, previewLocks());
      const linked = sources.filter(isOpen);
      for (const source of linked)
        previewFiles.set(
          source,
          replaceMentions(
            previewFiles.get(source) ?? "",
            [name],
            (written) => `[[${name}|${written}]]`,
          ),
        );
      return {
        linked,
        failed: 0,
        locked: sources.filter((source) => !isOpen(source)),
      };
    }
    case "list_note_todos":
      return [...previewFiles].flatMap(([path, contents]) =>
        path.endsWith(".md") && !/^(\.copper|Archive)\//.test(path)
          ? findTodos(contents).map((todo) => ({
              path,
              title: previewName(path),
              ...todo,
            }))
          : [],
      );
    case "change_note_todo":
    case "note_todo_to_issue": {
      const path = String(payload.path);
      const lines = (previewFiles.get(path) ?? "").split("\n");
      const at = findTodoLine(lines, Number(payload.line), String(payload.raw));
      const todo = parseTodo(lines[at] ?? "", at + 1);
      if (!todo) throw new Error("This to-do changed in its note.");
      const issue =
        cmd === "note_todo_to_issue"
          ? (dispatch("create_issue", {
              title: todo.text,
              due: todo.due,
              labels: todo.tags,
            }) as { id: string; path: string })
          : null;
      if (issue)
        lines[at] = replaceTodo(
          todo.raw,
          `${todo.text} ([${issue.id}](${issue.path}))`,
        );
      else changeTodoAt(lines, at, payload.change as TodoChange);
      dispatch("save_file", { path, contents: lines.join("\n") });
      const note = dispatch("read_file", { path });
      return issue ? { issue, note } : note;
    }
    case "list_note_versions":
      return [];
    case "git_history":
      return PREVIEW_VERSIONS;
    case "git_version": {
      const version = PREVIEW_VERSIONS.find(
        (item) => item.commit === payload.commit,
      );
      return {
        text: "# Copper\n\nA local-first workspace for notes.\n",
        unreadable: false,
        diff: version?.diff ?? "",
      };
    }
    case "git_status":
      return {
        kind: "git",
        branch: "main",
        host: "github",
        dirtyCount: 0,
        ahead: 0,
        behind: 0,
        noteCount: 0,
        paths: [],
        blockReason: null,
      };
    case "git_diff":
      return { path: String(payload.path ?? ""), text: "", binary: false };
    case "git_publish":
      return {
        kind: "error",
        reason: "not_git",
        changedPaths: [],
        siblingPaths: [],
      };
    case "list_backlinks":
      return [
        { sourcePath: "Inbox/quick-thought.md", targetRaw: "Copper" },
        {
          sourcePath: "Projects/Copper/architecture.md",
          targetRaw: "Copper",
        },
      ];
    default:
      return null;
  }
}

window.copperDesktop = {
  packaged: false,
  updatesSupported: false,
  invoke: async (command, args) => {
    const assistant = await dispatchPreviewAssistant(command, args ?? {});
    return (
      assistant === PREVIEW_ASSISTANT_UNHANDLED
        ? dispatch(command, args)
        : assistant
    ) as never;
  },
  on: onPreviewAssistant,
};
