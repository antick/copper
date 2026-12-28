import fs from "node:fs";
import path from "node:path";
import {
  MAX_PASTED_IMAGE_BYTES,
  PASTED_IMAGE_TOO_LARGE,
} from "../../../shared/pasted-image";
import { linkTarget, relativePath } from "../../../shared/vault-links";
import {
  MAX_CLIP_PICTURES,
  type WebClip,
  type WebClipResult,
} from "../../../shared/web-clip";
import { validateNoteFolder } from "../../../src/lib/copper/attachment-folder";
import { CopperError } from "../errors";
import { safeStem, savePastedImage } from "../files/attachments";
import { assertUnlocked } from "../locks";
import { resolveInVault, toPosix } from "../path";
import { download, type PageOptions } from "../web-fetch";

/** All pictures of one page together. */
const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
const AT_ONCE = 4;

async function downloadPictures(
  addresses: readonly string[],
  options: PageOptions,
): Promise<Map<string, Buffer>> {
  const pictures = new Map<string, Buffer>();
  const waiting = [...addresses];
  let total = 0;
  const worker = async () => {
    for (let url = waiting.shift(); url; url = waiting.shift()) {
      if (total >= MAX_TOTAL_BYTES) return;
      try {
        const { bytes } = await download(url, {
          ...options,
          accept: "image/png,image/jpeg,image/gif,image/webp,image/bmp",
          types: /^(image\/|application\/octet-stream)/i,
          maxBytes: MAX_PASTED_IMAGE_BYTES,
          wrongType: "The link is not a picture",
          tooLarge: PASTED_IMAGE_TOO_LARGE,
        });
        total += bytes.length;
        if (total <= MAX_TOTAL_BYTES) pictures.set(url, bytes);
      } catch {
        // The note keeps the web address of a picture that can't be saved.
        if (options.signal?.aborted) return;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return pictures;
}

/**
 * Writes a clipped page as a new note, with its pictures in the attachment
 * folder. Everything is downloaded first, so canceling leaves no files behind.
 */
export async function saveWebClip(
  root: string,
  clip: WebClip,
  options: PageOptions = {},
): Promise<WebClipResult> {
  const validation = validateNoteFolder(clip.folder);
  if (!validation.valid) throw CopperError.invalid(validation.message);
  const { folder } = validation;
  // Before the pictures, so that a locked folder needs no download.
  assertUnlocked(resolveInVault(root, folder));
  const wanted = clip.pictures.slice(0, MAX_CLIP_PICTURES);
  const pictures = await downloadPictures(
    wanted.map((picture) => picture.url),
    options,
  );
  if (options.signal?.aborted) throw CopperError.invalid("Canceled");

  // The characters after the first six would break a [[link]] to the note.
  const stem = safeStem(clip.title, '<>:"|?*/\\[]#^') || "Web page";
  /** Only new files. A picture that was there before belongs to other notes. */
  const written: string[] = [];
  try {
    let { contents } = clip;
    let missed = clip.pictures.length - wanted.length;
    for (const { url, target } of wanted) {
      const bytes = pictures.get(url);
      let saved: string;
      try {
        if (!bytes) throw new Error("Not downloaded");
        saved = savePastedImage(
          root,
          clip.attachmentFolder,
          stem,
          bytes.toString("base64"),
          (path) => written.push(path),
        );
      } catch {
        missed += 1;
        continue;
      }
      contents = contents.replaceAll(
        `](${target})`,
        () => `](${linkTarget(relativePath(`${folder}/note.md`, saved))})`,
      );
    }
    fs.mkdirSync(resolveInVault(root, folder), { recursive: true });
    for (let n = 1; ; n += 1) {
      const notePath = toPosix(
        path.join(folder, `${stem}${n === 1 ? "" : `-${n}`}.md`),
      );
      const absolute = resolveInVault(root, notePath);
      // A locked note with this name stays as it is.
      if (fs.existsSync(absolute)) continue;
      try {
        assertUnlocked(absolute);
        fs.writeFileSync(absolute, contents, { flag: "wx" });
        return { path: notePath, missed };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
  } catch (error) {
    for (const file of written)
      fs.rmSync(resolveInVault(root, file), { force: true });
    throw error;
  }
}
