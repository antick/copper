import fs from "node:fs";
import { app, dialog, shell, type WebContents } from "electron";
import type { CalendarEvent, EventDraft } from "../../shared/calendar";
import { localDay } from "../../shared/local-day";
import type { PropertyScalar } from "../../shared/moved-value";
import {
  isDay,
  TODO_PRIORITIES,
  type TodoChange,
} from "../../shared/note-todos";
import { calendarFolderOf } from "../../shared/preferences";
import { parseRepeat } from "../../shared/repeat";
import { isTextEncoding } from "../../shared/text-encoding";
import type { WebClip } from "../../shared/web-clip";
import { followRecapFolders } from "../native/assistant/config";
import {
  followTagRename,
  readVaultAssistant,
  renamingWithRules,
  writeVaultAssistant,
} from "../native/assistant/exclusions";
import { backlinksFor } from "../native/backlinks";
import {
  calendarEvents,
  createEvent,
  deleteEvent,
  eventNotes,
  exportCalendars,
  importCalendar,
  updateEvent,
} from "../native/calendar";
import { captureNote } from "../native/capture-note";
import { currencyRates } from "../native/currency-rates";
import { CopperError } from "../native/errors";
import { importAttachment, savePastedImage } from "../native/files/attachments";
import { fileFacts, runsAsProgram } from "../native/files/other-apps";
import { moveProperty, updateProperties } from "../native/files/properties";
import {
  archiveFile,
  binaryMetadata,
  convertToUtf8,
  createFile,
  createFolder,
  duplicateFile,
  readBinaryFile,
  readFile,
  readText,
  restoreFile,
  saveFile,
  trashPath,
} from "../native/files/service";
import { scanTree } from "../native/files/tree";
import { moveFloatingNote } from "../native/floating-note";
import { readFocus, writeFocus } from "../native/focus";
import {
  GitCommandError,
  inspectGitDiff,
  inspectGitStatus,
  noteHistory,
  noteVersion,
  publishGitVault,
} from "../native/git";
import { indexPathFor } from "../native/index/db";
import {
  indexFilePath,
  indexSavedFile,
  indexSavedFiles,
  indexVault,
  rebuildIndex,
  removeIndexedPath,
} from "../native/index/indexer";
import { isPdfPath } from "../native/index/pdf-index";
import {
  archiveJournalEntry,
  createJournalEntry,
  deleteJournalEntry,
  listJournalEntries,
  listJournalProblems,
  restoreJournalEntry,
  updateJournalEntry,
} from "../native/journal/service";
import {
  ensureCompanionNote,
  importPdf,
  openLibraryNote,
} from "../native/library/library";
import { readingItems } from "../native/library/reading-list";
import { saveWebClip } from "../native/library/web-clip";
import { linkMap } from "../native/link-map";
import { suggestLinks } from "../native/link-suggestions";
import { assertUnlocked, readLocks, setLock } from "../native/locks";
import { parseFrontmatter } from "../native/markdown/frontmatter";
import { linkMentions, unlinkedMentions } from "../native/mentions";
import { loadNoteMarks, saveNoteMarks } from "../native/note-marks";
import { noteRecords } from "../native/note-records";
import type { NoteSearchOptions } from "../native/note-search";
import {
  changeNoteTodo,
  listNoteTodos,
  type TodoPlace,
  todoToIssue,
} from "../native/note-todos";
import { suggestParagraphs } from "../native/paragraphs";
import { searchPassages } from "../native/passage-search";
import { resolveInVault } from "../native/path";
import {
  appendRecording,
  endRecording,
  isRecordingIn,
  readSound,
  startRecording,
} from "../native/recordings";
import { previewRename, renameWithLinks, undoRename } from "../native/rename";
import { renameProperty } from "../native/rename-property";
import { followReview, habitsFile, reviewFile } from "../native/review";
import { notePathByTitle, notesInFolder, searchNotes } from "../native/search";
import {
  type CopperSettings,
  loadSession,
  loadSettings,
  saveSession,
  saveSettings,
  type VaultSession,
} from "../native/settings";
import { readSettingsFile, settingsFile } from "../native/settings-transfer";
import { loadSketchLibrary, saveSketchLibrary } from "../native/sketch-library";
import { readSynonyms, writeSynonyms } from "../native/synonyms";
import { readActivity } from "../native/tasks/activity";
import {
  answerIssue,
  type IssueAnswer,
  releaseIssue,
} from "../native/tasks/issue-work";
import {
  archiveProject,
  createProject,
  deleteProject,
  getProject,
  listProjects,
  updateProject,
  updateProjectWorkflow,
} from "../native/tasks/project-service";
import {
  addIssueComment,
  createIssue,
  deleteIssueComment,
  getIssue,
  listIssues,
  moveIssue,
  updateIssue,
  updateIssueComment,
} from "../native/tasks/service";
import { migrateTaskStorage } from "../native/tasks/storage";
import { migrateTaskSession } from "../native/tasks/storage-session";
import type {
  CreateIssueInput,
  CreateProjectInput,
  MoveIssueInput,
  UpdateIssueInput,
  UpdateProjectInput,
  UpdateProjectWorkflowInput,
} from "../native/tasks/types";
import { undoEdits } from "../native/undo-edits";
import { trashUnusedImages, unusedImages } from "../native/unused-images";
import { checkVault, hasOtherSettings } from "../native/vault-check";
import { listTags, renameTag } from "../native/vault-tags";
import { downloadPage } from "../native/web-fetch";
import { APP_IDENTITY } from "./identity";
import { readPdfTexts, stopPdfTexts } from "./pdf-texts";
import {
  moveRecentNotes,
  refreshRecentNotes,
  rememberNote,
} from "./recent-notes";
import { mainWindow } from "./security";
import { addSpellingWord, syncSpellChecker } from "./spelling";
import { appState } from "./state";
import { mcpSetup } from "./terminal-command";
import { moveToTrash } from "./vault-trash";
import { followVersions, listNoteVersions, noteVersionText } from "./versions";
import { stopVaultWatcher, watchVault } from "./watch";

/** The page itself may not read the clipboard. */
export function editSelection(
  contents: WebContents | undefined,
  { action }: Record<string, unknown>,
): null {
  if (action === "cut") contents?.cut();
  else if (action === "copy") contents?.copy();
  else if (action === "paste-plain") contents?.pasteAndMatchStyle();
  else contents?.paste();
  return null;
}

export function vaultRoot(vaultId: string): string {
  if (!appState.vaults) {
    throw CopperError.notFound("Vault is not open");
  }
  return appState.vaults.get(vaultId).path;
}

function dbPath(vaultId: string): string {
  return indexPathFor(appState.dataDir, vaultId);
}

function hiddenFolders(): string[] {
  return loadSettings(appState.configDir).hiddenFolders;
}

const calendarFolder = () => calendarFolderOf(loadSettings(appState.configDir));

function templatesFolder(): string {
  return loadSettings(appState.configDir).templatesFolder;
}

/** What every search of a Vault leaves out, and the words it knows. */
const searchOptions = (args: Record<string, unknown>): NoteSearchOptions => ({
  hidden: hiddenFolders(),
  synonyms: readSynonyms(vaultRoot(String(args.vaultId))),
  ...(typeof args.self === "string" ? { self: args.self } : {}),
});

let moved: (vaultId: string, from: string, to: string) => void = () =>
  undefined;
/** Hears of each note or folder that gets another place. */
export function onMoved(listener: typeof moved): void {
  moved = listener;
}

function followOpenNote(vaultId: string, from: string, to: string) {
  if (from === to) return;
  try {
    moveFloatingNote(appState.configDir, vaultRoot(vaultId), from, to);
    moved(vaultId, from, to);
    moveRecentNotes(vaultId, from, to);
  } catch (error) {
    console.error("Couldn’t follow the open note:", error);
  }
}

const todoPlace = (args: Record<string, unknown>): TodoPlace => ({
  path: String(args.path),
  line: Number(args.line),
  raw: String(args.raw),
});

function platformName(): string {
  if (process.platform === "darwin") return "macos";
  if (process.platform === "win32") return "windows";
  return "linux";
}

/** The index knows which PDFs changed. Their text is read after this. */
function thenReadPdfs<T>(vaultId: string, result: T): T {
  readPdfTexts(dbPath(vaultId), vaultRoot(vaultId));
  return result;
}

const clips = new Map<string, AbortController>();
async function withClip<T>(
  requestId: string,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  clips.set(requestId, controller);
  try {
    return await run(controller.signal);
  } finally {
    clips.delete(requestId);
  }
}

export async function handleCommand(
  command: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  if (typeof args.vaultId === "string") vaultRoot(args.vaultId);
  const str = (key: string) => String(args[key] ?? "");
  switch (command) {
    case "app_info":
      return {
        name: APP_IDENTITY.appName,
        version: app.getVersion(),
        platform: platformName(),
      };
    case "stay_on_top": {
      if (typeof args.on === "boolean") mainWindow()?.setAlwaysOnTop(args.on);
      return mainWindow()?.isAlwaysOnTop() ?? false;
    }
    case "edit_selection":
      return editSelection(mainWindow()?.webContents, args);
    case "add_spelling_word": {
      const contents = mainWindow()?.webContents;
      return contents ? addSpellingWord(contents.session, str("word")) : false;
    }
    case "list_recent_vaults":
      return appState.vaults?.listRecent() ?? [];
    case "open_vault": {
      if (!appState.vaults) {
        throw CopperError.io("Vault manager is not ready");
      }
      const info = appState.vaults.openVault(str("path"));
      migrateTaskSession(
        appState.dataDir,
        info.id,
        migrateTaskStorage(info.path),
      );
      watchVault(info.path);
      return info;
    }
    case "close_vault":
      stopPdfTexts();
      appState.gitTrust.revoke(vaultRoot(str("vaultId")));
      stopVaultWatcher();
      appState.vaults?.close(str("vaultId"));
      return null;
    case "pick_vault_folder": {
      const result = await dialog.showOpenDialog({
        title: "Open Vault",
        properties: ["openDirectory"],
      });
      if (result.canceled || !result.filePaths[0]) {
        return null;
      }
      if (!appState.vaults) throw CopperError.io("Vault manager is not ready");
      return appState.vaults.grantSelection(result.filePaths[0]);
    }
    case "vault_tree":
      return scanTree(vaultRoot(str("vaultId")), {
        everyFile: loadSettings(appState.configDir).showEveryFile,
        gitignore: loadSettings(appState.configDir).useGitignore,
      });
    case "resolve_path":
      return resolveInVault(vaultRoot(str("vaultId")), str("path"));
    case "read_file":
      return readText(
        vaultRoot(str("vaultId")),
        str("path"),
        isTextEncoding(args.encoding) ? args.encoding : undefined,
      );
    case "convert_to_utf8":
      if (!isTextEncoding(args.encoding))
        throw CopperError.invalid("Unknown text encoding");
      return convertToUtf8(
        vaultRoot(str("vaultId")),
        str("path"),
        args.encoding,
        str("expectedHash"),
      );
    case "list_note_versions":
      return listNoteVersions(str("vaultId"), str("path"));
    case "note_version_text":
      return noteVersionText(
        str("vaultId"),
        str("path"),
        Number(args.version),
        isTextEncoding(args.encoding) ? args.encoding : undefined,
      );
    case "binary_file_metadata":
      return binaryMetadata(vaultRoot(str("vaultId")), str("path"));
    case "read_binary_file":
      return readBinaryFile(vaultRoot(str("vaultId")), str("path"));
    case "save_file":
      return saveFile(
        vaultRoot(str("vaultId")),
        str("path"),
        str("contents"),
        typeof args.expectedHash === "string" ? args.expectedHash : undefined,
      );
    case "create_file":
      return createFile(
        vaultRoot(str("vaultId")),
        str("path"),
        typeof args.contents === "string" ? args.contents : "",
      );
    case "create_folder":
      return createFolder(vaultRoot(str("vaultId")), str("path"));
    case "preview_rename":
      return previewRename(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("from"),
        str("to"),
      );
    case "rename_path": {
      const paths = [
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("from"),
        str("to"),
      ] as const;
      const renamed = renamingWithRules(paths[0], str("from"), str("to"), () =>
        typeof args.undo === "string"
          ? undoRename(...paths, args.undo)
          : renameWithLinks(
              ...paths,
              typeof args.review === "string" ? args.review : undefined,
              typeof args.after === "string" ? args.after : undefined,
            ),
      );
      try {
        followRecapFolders(
          appState.configDir,
          str("vaultId"),
          str("from"),
          renamed.path,
        );
      } catch (error) {
        // The rename worked. Settings still show the folder a recap uses.
        console.error("Couldn’t update the recap folders:", error);
      }
      followVersions(str("vaultId"), str("from"), renamed.path);
      followOpenNote(str("vaultId"), str("from"), renamed.path);
      followReview(paths[0], str("from"), renamed.path);
      return renamed;
    }
    case "archive_file":
    case "restore_file": {
      const move = command === "archive_file" ? archiveFile : restoreFile;
      const moved = move(vaultRoot(str("vaultId")), str("path"));
      followVersions(str("vaultId"), str("path"), moved);
      followOpenNote(str("vaultId"), str("path"), moved);
      followReview(vaultRoot(str("vaultId")), str("path"), moved);
      return moved;
    }
    case "trash_path": {
      const root = vaultRoot(str("vaultId"));
      await trashPath(root, str("path"), moveToTrash(root));
      refreshRecentNotes();
      followReview(root, str("path"));
      return null;
    }
    case "list_locks":
      return readLocks(vaultRoot(str("vaultId")));
    case "set_lock": {
      const root = vaultRoot(str("vaultId"));
      if (args.locked === true && isRecordingIn(root, str("path")))
        throw CopperError.invalid("A recording still runs here. End it first.");
      return setLock(root, str("path"), args.locked === true);
    }
    case "duplicate_file":
      return duplicateFile(vaultRoot(str("vaultId")), str("path"));
    case "file_facts":
      return fileFacts(vaultRoot(str("vaultId")), str("path"));
    case "show_in_folder":
      shell.showItemInFolder(
        resolveInVault(vaultRoot(str("vaultId")), str("path")),
      );
      return null;
    case "open_in_app": {
      const absolute = resolveInVault(vaultRoot(str("vaultId")), str("path"));
      // A shared Vault can hold a program that looks like a document.
      if (runsAsProgram(absolute)) {
        shell.showItemInFolder(absolute);
        throw CopperError.invalid(
          "Copper does not start programs. The file is shown in its folder.",
        );
      }
      const problem = await shell.openPath(absolute);
      if (problem) throw CopperError.io(problem);
      return null;
    }
    case "import_attachment": {
      const result = await dialog.showMessageBox({
        type: "question",
        title: "Import attachment",
        message: "Copy this file into the vault?",
        detail: str("sourcePath"),
        buttons: ["Cancel", "Import"],
        defaultId: 0,
        cancelId: 0,
      });
      if (result.response !== 1) throw CopperError.invalid("Import canceled");
      return importAttachment(
        vaultRoot(str("vaultId")),
        str("attachmentFolder"),
        str("sourcePath"),
      );
    }
    case "save_pasted_image":
      return savePastedImage(
        vaultRoot(str("vaultId")),
        str("attachmentFolder"),
        str("name"),
        str("data"),
      );
    case "add_pdf_to_library": {
      const root = vaultRoot(str("vaultId"));
      const picked = await dialog.showOpenDialog({
        title: "Add PDF to Library",
        properties: ["openFile"],
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
      const source = picked.filePaths[0];
      if (picked.canceled || !source) return null;
      return importPdf(root, str("libraryFolder"), source, localDay());
    }
    case "clip_web_page":
      return withClip(str("requestId"), (signal) =>
        downloadPage(str("url"), { signal }),
      );
    case "save_web_clip": {
      const root = vaultRoot(str("vaultId"));
      return withClip(str("requestId"), async (signal) => {
        const saved = await saveWebClip(root, args.clip as WebClip, { signal });
        indexSavedFile(dbPath(str("vaultId")), root, saved.path);
        return saved;
      });
    }
    case "cancel_web_clip":
      clips.get(str("requestId"))?.abort();
      return null;
    case "capture_note":
      return captureNote(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("body"),
      );
    case "create_library_note": {
      const root = vaultRoot(str("vaultId"));
      const item = ensureCompanionNote(
        root,
        dbPath(str("vaultId")),
        str("path"),
        localDay(),
      );
      if (item.restoredFrom)
        followReview(root, item.restoredFrom, item.notePath);
      return item;
    }
    case "open_pdf_externally": {
      const root = vaultRoot(str("vaultId"));
      const absolute = resolveInVault(root, str("path"));
      if (!/\.pdf$/i.test(absolute)) {
        throw CopperError.invalid(
          "Only PDFs can be opened in the system viewer",
        );
      }
      const failure = await shell.openPath(absolute);
      if (failure) throw CopperError.io(failure);
      return null;
    }
    case "find_library_note":
      return openLibraryNote(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("path"),
      );
    case "reading_list":
      return readingItems(dbPath(str("vaultId")), hiddenFolders());
    case "rebuild_vault_index":
      // The new index has none of the pages that were read so far.
      stopPdfTexts();
      return thenReadPdfs(
        str("vaultId"),
        rebuildIndex(dbPath(str("vaultId")), vaultRoot(str("vaultId"))),
      );
    case "index_open_vault":
      return thenReadPdfs(
        str("vaultId"),
        indexVault(dbPath(str("vaultId")), vaultRoot(str("vaultId"))),
      );
    case "index_file_path":
      indexFilePath(
        dbPath(str("vaultId")),
        vaultRoot(str("vaultId")),
        str("path"),
      );
      if (isPdfPath(str("path"))) thenReadPdfs(str("vaultId"), null);
      return null;
    case "index_file_paths":
      indexSavedFiles(
        dbPath(str("vaultId")),
        vaultRoot(str("vaultId")),
        args.paths as string[],
      );
      if ((args.paths as string[]).some(isPdfPath))
        thenReadPdfs(str("vaultId"), null);
      return null;
    case "remove_indexed_file":
      removeIndexedPath(dbPath(str("vaultId")), str("path"));
      return null;
    case "search_vault":
      return searchNotes(dbPath(str("vaultId")), str("query"), {
        ...searchOptions(args),
        archive: str("folder") === "Archive",
      });
    case "search_passages": {
      let leftOut = false;
      const hits = await searchPassages(
        dbPath(str("vaultId")),
        str("query"),
        {
          matchCase: args.matchCase === true,
          wholeWord: args.wholeWord === true,
          pattern: args.pattern === true,
          path: str("path"),
          any: args.any === true,
        },
        searchOptions(args),
        () => {
          leftOut = true;
        },
      );
      return { hits, leftOut };
    }
    case "load_vault_assistant":
      return readVaultAssistant(vaultRoot(str("vaultId")));
    case "save_vault_assistant":
      return writeVaultAssistant(vaultRoot(str("vaultId")), args.rules);
    case "load_note_marks":
      return loadNoteMarks(vaultRoot(str("vaultId")));
    case "save_note_marks":
      saveNoteMarks(vaultRoot(str("vaultId")), str("path"), str("marks"));
      return null;
    case "mcp_setup":
      return mcpSetup(
        typeof args.vaultId === "string"
          ? appState.vaults?.get(args.vaultId).path
          : undefined,
      );
    case "load_synonyms":
      return readSynonyms(vaultRoot(str("vaultId")));
    case "save_synonyms":
      return writeSynonyms(vaultRoot(str("vaultId")), args.groups);
    case "suggest_links":
      return suggestLinks(
        dbPath(str("vaultId")),
        str("query"),
        str("path"),
        hiddenFolders(),
      );
    case "suggest_paragraphs":
      return suggestParagraphs(
        dbPath(str("vaultId")),
        str("query"),
        str("path"),
        hiddenFolders(),
      );
    case "link_map":
      return linkMap(
        dbPath(str("vaultId")),
        hiddenFolders(),
        templatesFolder(),
      );
    case "rename_property":
    case "undo_property_rename": {
      const root = vaultRoot(str("vaultId"));
      const index = dbPath(str("vaultId"));
      const result =
        command === "rename_property"
          ? renameProperty(root, index, str("from"), str("to"), hiddenFolders())
          : { taken: [], ...undoEdits(root, str("token")) };
      indexSavedFiles(index, root, result.changed);
      return result;
    }
    case "list_tags":
      return listTags(dbPath(str("vaultId")), hiddenFolders());
    case "rename_tag":
    case "undo_tag_rename": {
      const root = vaultRoot(str("vaultId"));
      const index = dbPath(str("vaultId"));
      if (command === "rename_tag")
        followTagRename(root, str("from"), str("to"));
      const result =
        command === "rename_tag"
          ? renameTag(root, index, str("from"), str("to"), hiddenFolders())
          : undoEdits(root, str("token"));
      indexSavedFiles(index, root, result.changed);
      return result;
    }
    case "currency_rates":
      // The page can't turn the download on, only the setting can.
      return loadSettings(appState.configDir).currencyRates
        ? currencyRates(appState.dataDir)
        : null;
    case "unused_images":
      return unusedImages(vaultRoot(str("vaultId")));
    case "trash_unused_images":
      return trashUnusedImages(
        vaultRoot(str("vaultId")),
        args.paths as string[],
        moveToTrash(vaultRoot(str("vaultId"))),
      );
    case "list_note_records":
      return noteRecords(
        dbPath(str("vaultId")),
        str("query"),
        searchOptions(args),
      );
    case "note_path_by_title":
      vaultRoot(str("vaultId"));
      return notePathByTitle(dbPath(str("vaultId")), str("title"));
    case "list_notes":
      vaultRoot(str("vaultId"));
      return notesInFolder(
        dbPath(str("vaultId")),
        str("folder"),
        hiddenFolders(),
      );
    case "read_properties": {
      const [source] = readFile(vaultRoot(str("vaultId")), str("path"));
      return parseFrontmatter(source);
    }
    case "update_properties":
      return updateProperties(
        vaultRoot(str("vaultId")),
        str("path"),
        args.values as Record<string, unknown>,
      );
    case "move_note_property":
      return moveProperty(
        vaultRoot(str("vaultId")),
        str("path"),
        str("name"),
        args.value as PropertyScalar,
      );
    case "list_backlinks":
      vaultRoot(str("vaultId"));
      return backlinksFor(dbPath(str("vaultId")), str("path"));
    case "list_mentions":
      return unlinkedMentions(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("path"),
        [...hiddenFolders(), templatesFolder()],
      );
    case "link_mentions": {
      const root = vaultRoot(str("vaultId"));
      const db = dbPath(str("vaultId"));
      const result = linkMentions(
        root,
        db,
        str("path"),
        args.sources as string[],
      );
      indexSavedFiles(db, root, result.linked);
      return result;
    }
    case "list_note_todos":
      return listNoteTodos(dbPath(str("vaultId")), [
        ...hiddenFolders(),
        templatesFolder(),
      ]);
    case "change_note_todo": {
      const root = vaultRoot(str("vaultId"));
      const change = args.change as TodoChange;
      if (change.due && !isDay(change.due))
        throw CopperError.invalid("Invalid due date");
      if (change.priority && !TODO_PRIORITIES.includes(change.priority))
        throw CopperError.invalid("Invalid priority");
      if (change.repeat && !parseRepeat(change.repeat))
        throw CopperError.invalid("Invalid repeat");
      const saved = changeNoteTodo(root, todoPlace(args), change);
      indexSavedFile(dbPath(str("vaultId")), root, str("path"));
      return saved;
    }
    case "calendar_events": {
      const root = vaultRoot(str("vaultId"));
      return {
        ...calendarEvents(root, calendarFolder(), str("from"), str("to")),
        notes: eventNotes(dbPath(str("vaultId"))),
      };
    }
    case "create_calendar_event":
      return createEvent(
        vaultRoot(str("vaultId")),
        calendarFolder(),
        args.event as EventDraft,
        typeof args.file === "string" ? args.file : undefined,
      );
    case "update_calendar_event":
      updateEvent(
        vaultRoot(str("vaultId")),
        calendarFolder(),
        args.before as CalendarEvent,
        args.event as EventDraft,
        args.only === true,
      );
      return null;
    case "delete_calendar_event":
      deleteEvent(
        vaultRoot(str("vaultId")),
        calendarFolder(),
        {
          file: str("path"),
          uid: str("uid"),
          occurrence:
            typeof args.occurrence === "string" ? args.occurrence : null,
        },
        args.only === true,
      );
      return null;
    case "import_calendar": {
      const root = vaultRoot(str("vaultId"));
      const picked = await dialog.showOpenDialog({
        title: "Import a calendar",
        properties: ["openFile"],
        filters: [{ name: "Calendar", extensions: ["ics"] }],
      });
      const source = picked.filePaths[0];
      return picked.canceled || !source
        ? null
        : importCalendar(root, calendarFolder(), source);
    }
    case "export_calendars": {
      const text = exportCalendars(vaultRoot(str("vaultId")), calendarFolder());
      const { filePath } = await dialog.showSaveDialog({
        title: "Export the calendar",
        defaultPath: "Calendar.ics",
        filters: [{ name: "Calendar", extensions: ["ics"] }],
      });
      if (!filePath) return false;
      assertUnlocked(filePath);
      fs.writeFileSync(filePath, text);
      return true;
    }
    case "note_todo_to_issue": {
      const root = vaultRoot(str("vaultId"));
      const db = dbPath(str("vaultId"));
      const result = todoToIssue(
        root,
        db,
        todoPlace(args),
        loadSettings(appState.configDir).issueIdPrefix,
      );
      indexSavedFile(db, root, str("path"));
      return result;
    }
    case "check_vault":
      return checkVault(vaultRoot(str("vaultId")));
    case "has_other_settings":
      return hasOtherSettings(vaultRoot(str("vaultId")));
    case "start_recording":
      return startRecording(
        str("vaultId"),
        vaultRoot(str("vaultId")),
        str("attachmentFolder"),
        str("name"),
        str("data"),
      );
    // The last sound can come after the Vault has closed.
    case "append_recording":
      appendRecording(str("vaultId"), str("path"), str("data"));
      return null;
    case "end_recording":
      endRecording(str("vaultId"), str("path"), args.keep === true);
      return null;
    case "read_sound":
      return readSound(vaultRoot(str("vaultId")), str("path"));
    case "note_opened":
      vaultRoot(str("vaultId"));
      rememberNote(str("vaultId"), str("path"));
      return null;
    case "load_settings":
      return loadSettings(appState.configDir);
    case "save_settings":
      saveSettings(appState.configDir, args.settings as CopperSettings);
      syncSpellChecker();
      return null;
    case "export_settings": {
      const { filePath } = await dialog.showSaveDialog({
        title: "Export settings",
        defaultPath: "Copper settings.json",
        filters: [{ name: "Copper settings", extensions: ["json"] }],
      });
      if (!filePath) return false;
      assertUnlocked(filePath);
      fs.writeFileSync(
        filePath,
        settingsFile(loadSettings(appState.configDir)),
      );
      return true;
    }
    case "import_settings": {
      const picked = await dialog.showOpenDialog({
        title: "Import settings",
        properties: ["openFile"],
        filters: [{ name: "Copper settings", extensions: ["json"] }],
      });
      const source = picked.filePaths[0];
      if (picked.canceled || !source) return false;
      if (fs.statSync(source).size > 1024 * 1024)
        throw CopperError.invalid("This file has no Copper settings");
      saveSettings(
        appState.configDir,
        readSettingsFile(
          fs.readFileSync(source, "utf8"),
          loadSettings(appState.configDir),
        ),
      );
      syncSpellChecker();
      return true;
    }
    case "load_sketch_library":
      return loadSketchLibrary(appState.configDir);
    case "save_sketch_library":
      saveSketchLibrary(appState.configDir, args.items as unknown[]);
      return null;
    case "load_review":
      return reviewFile.read(vaultRoot(str("vaultId")));
    case "save_review":
      return reviewFile.write(
        vaultRoot(str("vaultId")),
        str("raw"),
        str("revision"),
      );
    case "load_habits":
      return habitsFile.read(vaultRoot(str("vaultId")));
    case "save_habits":
      return habitsFile.write(
        vaultRoot(str("vaultId")),
        str("raw"),
        str("revision"),
      );
    case "load_focus":
      return readFocus(vaultRoot(str("vaultId")));
    case "save_focus":
      return writeFocus(vaultRoot(str("vaultId")), str("raw"), str("revision"));
    case "load_session":
      return loadSession(appState.dataDir, str("vaultId"));
    case "save_session":
      saveSession(
        appState.dataDir,
        str("vaultId"),
        args.session as VaultSession,
      );
      return null;
    case "list_issues":
      vaultRoot(str("vaultId"));
      return listIssues(dbPath(str("vaultId")), {
        includeArchived: args.includeArchived === true,
      });
    case "get_issue":
      return getIssue(vaultRoot(str("vaultId")), str("id"));
    case "create_issue":
      return createIssue(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        args as unknown as CreateIssueInput,
        loadSettings(appState.configDir).issueIdPrefix,
      );
    case "update_issue":
      return updateIssue(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
        args as unknown as UpdateIssueInput,
      );
    case "move_issue":
      return moveIssue(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
        args as unknown as MoveIssueInput,
      );
    case "add_issue_comment":
      return addIssueComment(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
        str("body"),
      );
    case "update_issue_comment":
      return updateIssueComment(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
        str("commentId"),
        str("body"),
      );
    case "delete_issue_comment":
      return deleteIssueComment(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
        str("commentId"),
      );
    case "issue_activity":
      return readActivity(vaultRoot(str("vaultId")), str("id"));
    case "release_issue":
      return releaseIssue(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
      );
    case "answer_issue":
      return answerIssue(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
        str("action") as IssueAnswer,
        typeof args.text === "string" ? args.text : "",
      );
    case "list_projects":
      vaultRoot(str("vaultId"));
      return listProjects(dbPath(str("vaultId")));
    case "get_project":
      return getProject(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
      );
    case "create_project":
      return createProject(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        args as unknown as CreateProjectInput,
      );
    case "update_project":
      return updateProject(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
        args as unknown as UpdateProjectInput,
      );
    case "update_project_workflow":
      return updateProjectWorkflow(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
        args as unknown as UpdateProjectWorkflowInput,
      );
    case "archive_project":
      archiveProject(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("id"),
      );
      return null;
    case "delete_project": {
      const root = vaultRoot(str("vaultId"));
      await deleteProject(
        root,
        dbPath(str("vaultId")),
        str("id"),
        moveToTrash(root),
      );
      return null;
    }
    case "list_journal_entries":
      vaultRoot(str("vaultId"));
      return listJournalEntries(dbPath(str("vaultId")), {
        includeArchived: args.includeArchived === true,
      });
    case "list_journal_problems":
      return listJournalProblems(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
      );
    case "create_journal_entry":
      return createJournalEntry(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        args.body,
      );
    case "update_journal_entry":
      return updateJournalEntry(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("path"),
        {
          body: typeof args.body === "string" ? args.body : undefined,
          pinned: typeof args.pinned === "boolean" ? args.pinned : undefined,
          expectedHash: str("expectedHash"),
        },
      );
    case "archive_journal_entry":
      return archiveJournalEntry(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("path"),
        typeof args.expectedHash === "string" ? args.expectedHash : undefined,
      );
    case "restore_journal_entry":
      return restoreJournalEntry(
        vaultRoot(str("vaultId")),
        dbPath(str("vaultId")),
        str("path"),
      );
    case "delete_journal_entry": {
      const root = vaultRoot(str("vaultId"));
      return deleteJournalEntry(
        root,
        dbPath(str("vaultId")),
        str("path"),
        moveToTrash(root),
      );
    }
    case "git_enable": {
      const root = vaultRoot(str("vaultId"));
      return appState.gitTrust.request(root, async () => {
        const result = await dialog.showMessageBox({
          type: "warning",
          title: "Enable Git",
          message: "Trust Git in this vault?",
          detail: `${root}\n\nGit configuration can run programs on your computer. Enable it only for a repository you trust. This permission lasts until you close the vault or quit Copper.`,
          buttons: ["Cancel", "Enable Git"],
          defaultId: 0,
          cancelId: 0,
        });
        return result.response === 1;
      });
    }
    case "git_status": {
      const root = vaultRoot(str("vaultId"));
      const state = appState.gitTrust.state(root);
      return state === "trusted"
        ? appState.gitTrust.run(root, () => inspectGitStatus(root))
        : { kind: state };
    }
    case "git_diff": {
      const root = vaultRoot(str("vaultId"));
      return appState.gitTrust.run(root, () =>
        inspectGitDiff(root, str("path")),
      );
    }
    case "git_history": {
      const root = vaultRoot(str("vaultId"));
      return appState.gitTrust.run(root, () => noteHistory(root, str("path")));
    }
    case "git_version": {
      const root = vaultRoot(str("vaultId"));
      return appState.gitTrust.run(root, () =>
        noteVersion(
          root,
          str("commit"),
          str("path"),
          typeof args.from === "string" ? args.from : undefined,
        ),
      );
    }
    case "git_publish": {
      const root = vaultRoot(str("vaultId"));
      appState.gitTrust.run(root, () => undefined);
      stopVaultWatcher();
      try {
        const result = await publishGitVault(root, {
          commitMessage: str("commitMessage"),
        });
        if (result.kind === "error") {
          console.error(`git_publish failed (${result.reason})`);
        }
        return result;
      } catch (error) {
        if (error instanceof GitCommandError) {
          console.error(error.stderr || error.message);
          return {
            kind: "error",
            reason: error.reason,
            changedPaths: [],
            siblingPaths: [],
          };
        }
        throw error;
      } finally {
        watchVault(root);
      }
    }
    default:
      throw CopperError.invalid(`Unknown command: ${command}`);
  }
}
