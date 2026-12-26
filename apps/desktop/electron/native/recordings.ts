import fs from "node:fs";
import path from "node:path";
import { CopperError } from "./errors";
import { addToFolder } from "./files/attachments";

const MOST_BYTES = 25 * 1024 * 1024;

/** Saves a recording in the attachments folder. Its first bytes decide its kind. */
export function saveRecording(
  root: string,
  attachmentFolder: string,
  name: string,
  data: string,
): string {
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > MOST_BYTES)
    throw CopperError.invalid("The recording is larger than 25 MB");
  const extension =
    bytes.length > 8 && bytes.readUInt32BE(0) === 0x1a45dfa3
      ? ".webm"
      : bytes.subarray(4, 8).toString("latin1") === "ftyp"
        ? ".m4a"
        : "";
  if (!extension) throw CopperError.invalid("This is not a recording");
  if (!/^[\w .-]{1,80}$/.test(name) || path.basename(name) !== name)
    throw CopperError.invalid("Invalid name");
  return addToFolder(
    root,
    attachmentFolder,
    name,
    extension,
    bytes.length,
    () => bytes,
    (destination) => fs.writeFileSync(destination, bytes, { flag: "wx" }),
  );
}
