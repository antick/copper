import type { FileTreeNode } from "@/features/file-tree/types";
import { copperInvoke } from "@/lib/copper/invoke";
import type { NoteVersion } from "../../../shared/note-version";
import {
  MAX_PASTED_IMAGE_BYTES,
  PASTED_IMAGE_TOO_LARGE,
} from "../../../shared/pasted-image";
import type { TextEncodingId } from "../../../shared/text-encoding";
import type { UnusedImage } from "../../../shared/unused-image";

export interface FileFacts {
  size: number;
  mtimeMs: number;
  /** Where the file is on this computer. */
  absolute: string;
}

export interface DiskRevision {
  path: string;
  size: number;
  mtimeNs: number;
  hash: string;
  /** Set when the file is not UTF-8. It is shown, but not edited. */
  encoding?: TextEncodingId;
}

export function tree(vaultId: string): Promise<FileTreeNode> {
  return copperInvoke<FileTreeNode>("vault_tree", { vaultId });
}

export function read(
  vaultId: string,
  path: string,
  encoding?: TextEncodingId,
): Promise<[string, DiskRevision]> {
  return copperInvoke<[string, DiskRevision]>("read_file", {
    vaultId,
    path,
    ...(encoding ? { encoding } : {}),
  });
}

/** Writes a file in another encoding again as UTF-8. */
export function convertToUtf8(
  vaultId: string,
  path: string,
  encoding: TextEncodingId,
  expectedHash: string,
): Promise<DiskRevision> {
  return copperInvoke<DiskRevision>("convert_to_utf8", {
    vaultId,
    path,
    encoding,
    expectedHash,
  });
}

/** Earlier texts that Copper kept on this computer, newest first. */
export function versions(vaultId: string, path: string) {
  return copperInvoke<NoteVersion[]>("list_note_versions", { vaultId, path });
}

export function versionText(vaultId: string, path: string, version: number) {
  return copperInvoke<string>("note_version_text", { vaultId, path, version });
}

export interface BinaryFileMetadata {
  mimeType: string;
  size: number;
}

export function binaryMetadata(
  vaultId: string,
  path: string,
): Promise<BinaryFileMetadata> {
  return copperInvoke<BinaryFileMetadata>("binary_file_metadata", {
    vaultId,
    path,
  });
}

export async function readBinary(
  vaultId: string,
  path: string,
): Promise<Uint8Array> {
  const response = await copperInvoke<ArrayBuffer | Uint8Array | number[]>(
    "read_binary_file",
    { vaultId, path },
  );
  if (response instanceof Uint8Array) return response;
  if (response instanceof ArrayBuffer) return new Uint8Array(response);
  return new Uint8Array(response);
}

export function save(
  vaultId: string,
  path: string,
  contents: string,
  expectedHash?: string,
): Promise<DiskRevision> {
  return copperInvoke<DiskRevision>("save_file", {
    vaultId,
    path,
    contents,
    ...(expectedHash === undefined ? {} : { expectedHash }),
  });
}

export function createFile(
  vaultId: string,
  path: string,
  contents = "",
): Promise<string> {
  return copperInvoke<string>("create_file", {
    vaultId,
    path,
    contents,
  });
}

export function createFolder(vaultId: string, path: string): Promise<string> {
  return copperInvoke<string>("create_folder", { vaultId, path });
}

export interface RenameResult {
  undo?: string;
  path: string;
  /** Notes whose links now lead to the new place. */
  updated: string[];
  /** Notes with links that could not be changed. */
  failed: number;
  /** Links could not be looked for, so some may lead to the old name. */
  unchecked?: boolean;
  /** Locked notes, whose links still lead to the old name. */
  locked?: string[];
}

export type RenamePreview = Omit<RenameResult, "path" | "undo"> & {
  review: string;
  examples?: { before: string; after: string }[];
};
export function previewRename(vaultId: string, from: string, to: string) {
  return copperInvoke<RenamePreview>("preview_rename", { vaultId, from, to });
}

export function rename(
  vaultId: string,
  from: string,
  to: string,
  /** `after` is the undo of an earlier move that belongs to the same action. */
  options?: { review: string; after?: string } | { undo: string },
): Promise<RenameResult> {
  return copperInvoke<RenameResult>("rename_path", {
    vaultId,
    from,
    to,
    ...options,
  });
}

export function archive(vaultId: string, path: string): Promise<string> {
  return copperInvoke<string>("archive_file", { vaultId, path });
}

export function restore(vaultId: string, path: string): Promise<string> {
  return copperInvoke<string>("restore_file", { vaultId, path });
}

export function trash(vaultId: string, path: string): Promise<void> {
  return copperInvoke<void>("trash_path", { vaultId, path });
}

/** Comments, phrase versions and cuts of all notes of the Vault. */
export function loadMarks(
  vaultId: string,
): Promise<{ path: string; marks: unknown; damaged?: true }[]> {
  return copperInvoke("load_note_marks", { vaultId });
}

export function saveMarks(
  vaultId: string,
  path: string,
  marks: string,
): Promise<void> {
  return copperInvoke<void>("save_note_marks", { vaultId, path, marks });
}

/** Locked files and folders of the Vault. */
export function locks(vaultId: string): Promise<string[]> {
  return copperInvoke<string[]>("list_locks", { vaultId });
}

/** Locks or unlocks a file or folder and returns the new list. */
export function setLock(vaultId: string, path: string, locked: boolean) {
  return copperInvoke<string[]>("set_lock", { vaultId, path, locked });
}

/** Copies a file beside itself and returns the new Vault path. */
export function duplicate(vaultId: string, path: string): Promise<string> {
  return copperInvoke<string>("duplicate_file", { vaultId, path });
}

export function facts(vaultId: string, path: string): Promise<FileFacts> {
  return copperInvoke<FileFacts>("file_facts", { vaultId, path });
}

export function showInFolder(vaultId: string, path: string): Promise<void> {
  return copperInvoke<void>("show_in_folder", { vaultId, path });
}

export function openInApp(vaultId: string, path: string): Promise<void> {
  return copperInvoke<void>("open_in_app", { vaultId, path });
}

export function importAttachment(
  vaultId: string,
  sourcePath: string,
  attachmentFolder: string,
): Promise<string> {
  return copperInvoke<string>("import_attachment", {
    vaultId,
    sourcePath,
    attachmentFolder,
  });
}

/** Saves an image from the clipboard and returns its Vault path. */
export async function savePastedImage(
  vaultId: string,
  attachmentFolder: string,
  image: File,
): Promise<string> {
  if (image.size > MAX_PASTED_IMAGE_BYTES)
    throw new Error(PASTED_IMAGE_TOO_LARGE);
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(new Error("The image could not be read from the clipboard."));
    reader.readAsDataURL(image);
  });
  return copperInvoke<string>("save_pasted_image", {
    vaultId,
    attachmentFolder,
    // Browsers call every copied picture image.png.
    name: /^image\.\w+$/i.test(image.name)
      ? `pasted-${stamp(new Date())}`
      : image.name,
    data: url.slice(url.indexOf(",") + 1),
  });
}

function stamp(now: Date) {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
}

/**
 * Save a standalone export of a note through the native save dialog. The main
 * process chooses the file and renders PDFs in an isolated window.
 */
export function exportNote(
  format: "pdf" | "html",
  name: string,
  html: string,
): Promise<"saved" | "canceled"> {
  return copperInvoke<"saved" | "canceled">("export_note", {
    format,
    name,
    html,
  });
}

/** Images that nothing in the Vault shows. */
export function unusedImages(vaultId: string) {
  return copperInvoke<UnusedImage[]>("unused_images", { vaultId });
}

/** Moves images to the Trash, except the ones that are used by now. */
export function trashUnusedImages(vaultId: string, paths: string[]) {
  return copperInvoke<{ trashed: string[]; kept: string[]; locked?: string[] }>(
    "trash_unused_images",
    { vaultId, paths },
  );
}

/** Asks for a place and saves a Word document or a book there. */
export const exportFile = (
  format: "docx" | "epub",
  name: string,
  /** Base64. */
  data: string,
) => copperInvoke<"saved" | "canceled">("export_file", { format, name, data });

/** Asks for a folder and saves a website in a new folder inside it. */
export const exportSite = (
  name: string,
  pages: { path: string; html: string }[],
) => copperInvoke<string | null>("export_site", { name, pages });

/** Saves the first sound of a recording as an attachment. Returns its Vault path. */
export const startRecording = (
  vaultId: string,
  attachmentFolder: string,
  name: string,
  data: string,
) =>
  copperInvoke<string>("start_recording", {
    vaultId,
    attachmentFolder,
    name,
    data,
  });

export const appendRecording = (vaultId: string, path: string, data: string) =>
  copperInvoke<null>("append_recording", { vaultId, path, data });
/** Ends a recording. Without `keep`, its file is removed. */
export const endRecording = (vaultId: string, path: string, keep: boolean) =>
  copperInvoke<null>("end_recording", { vaultId, path, keep });

/** Keeps the note in the recent notes of the Dock and the taskbar. */
export const noteOpened = (vaultId: string, path: string) =>
  copperInvoke<null>("note_opened", { vaultId, path });
