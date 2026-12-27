import { ARCHIVE_DIR } from "../../../shared/task-paths";

export const DEFAULT_ATTACHMENT_FOLDER = "attachments";
export const DEFAULT_LIBRARY_FOLDER = "Library/Inbox";
export const DEFAULT_TEMPLATES_FOLDER = "Templates";

export type AttachmentFolderValidation =
  | { valid: true; folder: string }
  | { valid: false; message: string };

const EMPTY_FOLDER_MESSAGE = "Enter a folder path inside the active Vault.";
const ABSOLUTE_FOLDER_MESSAGE =
  "Use a relative folder path inside the active Vault.";
const TRAVERSAL_FOLDER_MESSAGE =
  "Remove '..' path segments so the folder stays inside the Vault.";
const INVALID_NAME_MESSAGE =
  "Folder names cannot contain control characters or Windows-reserved characters.";
const INVALID_PORTABLE_NAME_MESSAGE =
  "Folder names cannot end with a space or period on all supported systems.";
const RESERVED_NAME_MESSAGE =
  "Folder names cannot use Windows-reserved device names.";

const ARCHIVE_FOLDER_MESSAGE =
  "Choose a folder outside Archive, which is reserved for archived notes.";

const WINDOWS_RESERVED_NAME =
  /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\..*)?$/i;
const WINDOWS_INVALID_CHARACTERS = /[<>:"|?*]/;

function containsControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint < 32 || codePoint === 127;
  });
}

export function validateAttachmentFolder(
  input: unknown,
): AttachmentFolderValidation {
  if (typeof input !== "string" || input.trim().length === 0) {
    return { valid: false, message: EMPTY_FOLDER_MESSAGE };
  }

  const separated = input.replaceAll("\\", "/");
  if (separated.startsWith("/") || /^[a-zA-Z]:/.test(separated)) {
    return { valid: false, message: ABSOLUTE_FOLDER_MESSAGE };
  }

  const segments: string[] = [];
  for (const segment of separated.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      return { valid: false, message: TRAVERSAL_FOLDER_MESSAGE };
    }
    if (
      containsControlCharacter(segment) ||
      WINDOWS_INVALID_CHARACTERS.test(segment) ||
      segment.trim().length === 0
    ) {
      return { valid: false, message: INVALID_NAME_MESSAGE };
    }
    if (WINDOWS_RESERVED_NAME.test(segment)) {
      return { valid: false, message: RESERVED_NAME_MESSAGE };
    }
    if (/[ .]$/.test(segment)) {
      return { valid: false, message: INVALID_PORTABLE_NAME_MESSAGE };
    }
    segments.push(segment);
  }

  if (segments.length === 0) {
    return { valid: false, message: EMPTY_FOLDER_MESSAGE };
  }

  return { valid: true, folder: segments.join("/") };
}

export function normalizeAttachmentFolder(input: unknown): string {
  const result = validateAttachmentFolder(input);
  return result.valid ? result.folder : DEFAULT_ATTACHMENT_FOLDER;
}

/**
 * Checks a folder that Copper writes notes to. It follows the rules of the
 * attachment folder, and can't be in Archive, where no note can be created.
 */
export function validateNoteFolder(input: unknown): AttachmentFolderValidation {
  const result = validateAttachmentFolder(input);
  // Some systems treat "archive" and "Archive" as one folder.
  return result.valid &&
    result.folder.split("/")[0]?.toLowerCase() === ARCHIVE_DIR.toLowerCase()
    ? { valid: false, message: ARCHIVE_FOLDER_MESSAGE }
    : result;
}

export function normalizeLibraryFolder(input: unknown): string {
  const result = validateNoteFolder(input);
  return result.valid ? result.folder : DEFAULT_LIBRARY_FOLDER;
}

export function normalizeTemplatesFolder(input: unknown): string {
  const result = validateNoteFolder(input);
  return result.valid ? result.folder : DEFAULT_TEMPLATES_FOLDER;
}

/** Keeps valid folders once each, in the order they were added. */
export function normalizeHiddenFolders(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const folders = input.flatMap((item) => {
    const result = validateAttachmentFolder(item);
    return result.valid ? [result.folder] : [];
  });
  return [...new Set(folders)];
}

/** Whether a Vault path is a hidden folder or inside one. */
export function isHiddenPath(path: string, hidden: readonly string[]): boolean {
  return hidden.some(
    (folder) => path === folder || path.startsWith(`${folder}/`),
  );
}

/** Where a folder is after it, or one above it, was renamed. */
export const folderAfterRename = (folder: string, from: string, to: string) =>
  folder === from || folder.startsWith(`${from}/`)
    ? `${to}${folder.slice(from.length)}`
    : folder;

/** Settings that hold the Vault path of a folder, or of a note. */
const FOLDER_SETTINGS = [
  "attachmentFolder",
  "libraryFolder",
  "templatesFolder",
  "calendarFolder",
  "dailyFolder",
  "dailyTemplate",
] as const;

/**
 * Follows a renamed folder in the settings for folders. The settings are the
 * same for every Vault, so the old name of a hidden folder stays hidden too:
 * another Vault can still have it.
 */
export function renameSettingFolders<
  T extends Partial<Record<(typeof FOLDER_SETTINGS)[number], string>> & {
    hiddenFolders?: string[];
  },
>(settings: T, from: string, to: string): T {
  const renamed = (folder: string) => folderAfterRename(folder, from, to);
  const hidden = settings.hiddenFolders ?? [];
  const hiddenFolders = [...new Set([...hidden, ...hidden.map(renamed)])];
  const changes = Object.fromEntries(
    FOLDER_SETTINGS.flatMap((name) => {
      const now = settings[name];
      return now && renamed(now) !== now ? [[name, renamed(now)]] : [];
    }),
  );
  return !Object.keys(changes).length && hiddenFolders.length === hidden.length
    ? settings
    : { ...settings, ...changes, hiddenFolders };
}
