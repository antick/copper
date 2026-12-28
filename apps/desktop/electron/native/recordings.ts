import fs from "node:fs";
import path from "node:path";
import { CopperError } from "./errors";
import { addToFolder } from "./files/attachments";
import { classifyKnownName } from "./files/classification";
import { isInsideRoot, resolveInVault } from "./path";

/**
 * Recordings that still grow, by Vault and path. Only these can be added to or
 * thrown away. They are known by file, so that the last sound arrives also
 * when the Vault closes meanwhile.
 */
const growing = new Map<string, { file: string; size: number }>();
const keyOf = (vaultId: string, relative: string) => `${vaultId}\n${relative}`;

/**
 * Starts a recording in the attachments folder with its first sound. The rest
 * follows bit by bit, so a long recording never has to fit in memory.
 */
export function startRecording(
  vaultId: string,
  root: string,
  attachmentFolder: string,
  name: string,
  data: string,
): string {
  const bytes = Buffer.from(data, "base64");
  // Its first bytes decide its kind.
  const extension =
    bytes.length > 8 && bytes.readUInt32BE(0) === 0x1a45dfa3
      ? ".webm"
      : bytes.subarray(4, 8).toString("latin1") === "ftyp"
        ? ".m4a"
        : "";
  if (!extension) throw CopperError.invalid("This is not a recording");
  if (!/^[\w .-]{1,80}$/.test(name) || path.basename(name) !== name)
    throw CopperError.invalid("Invalid name");
  const relative = addToFolder(
    root,
    attachmentFolder,
    name,
    extension,
    // Never go on in a file that was there before, even when it starts alike.
    Number.POSITIVE_INFINITY,
    () => bytes,
    (destination) => fs.writeFileSync(destination, bytes, { flag: "wx" }),
  );
  growing.set(keyOf(vaultId, relative), {
    file: resolveInVault(root, relative),
    size: bytes.length,
  });
  return relative;
}

function recordingOf(vaultId: string, relative: string) {
  const recording = growing.get(keyOf(vaultId, relative));
  if (!recording) throw CopperError.notFound("This recording has ended");
  const now = fs.lstatSync(recording.file, { throwIfNoEntry: false });
  if (!now?.isFile() || now.size !== recording.size)
    throw CopperError.notFound("The file of the recording was changed");
  return recording;
}

export function appendRecording(
  vaultId: string,
  relative: string,
  data: string,
): void {
  const recording = recordingOf(vaultId, relative);
  const bytes = Buffer.from(data, "base64");
  try {
    fs.appendFileSync(recording.file, bytes);
  } catch (error) {
    // Half of it can be there on a full disk, and the next try sends it again.
    fs.truncateSync(recording.file, recording.size);
    throw error;
  }
  recording.size += bytes.length;
}

/** Ends a recording. One that nobody wants is removed. */
export function endRecording(
  vaultId: string,
  relative: string,
  keep: boolean,
): void {
  try {
    if (!keep) fs.unlinkSync(recordingOf(vaultId, relative).file);
  } finally {
    growing.delete(keyOf(vaultId, relative));
  }
}

/** Whether a recording still grows at a place, which can't be locked then. */
export function isRecordingIn(root: string, relative: string): boolean {
  const place = resolveInVault(root, relative);
  return [...growing.values()].some(({ file }) => isInsideRoot(place, file));
}

/** Read as a whole to be decoded. About seven hours of a recording by Copper. */
const MOST_SOUND = 150 * 1024 * 1024;

/** The bytes of sound or video, to turn what is said into text. */
export function readSound(
  root: string,
  relative: string,
  most = MOST_SOUND,
): Buffer {
  const file = resolveInVault(root, relative);
  const kind = classifyKnownName(path.basename(file))?.kind;
  if (kind !== "audio" && kind !== "video")
    throw CopperError.invalid("This file has no sound");
  if (fs.statSync(file).size > most)
    throw CopperError.invalid("This file is too large to turn into text");
  return fs.readFileSync(file);
}
