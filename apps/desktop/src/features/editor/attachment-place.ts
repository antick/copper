import { copper } from "@/lib/copper";
import type { CopperSettings } from "@/lib/copper/settings";
import { fileStem } from "@/lib/paths";

/** Name of the note in the folder setting, such as `attachments/{note}`. */
const NOTE = "{note}";
/** The folder of the note, such as `{folder}/images`. */
const FOLDER = "{folder}";

/** The folder for files that go into a note. */
export function attachmentPlace(setting: string, note: string): string {
  const folder = note.split("/").slice(0, -1).join("/");
  // A name can end with signs that a folder can't have on every system.
  const name = fileStem(note)
    .replace(/[<>:"|?*]/g, " ")
    .replace(/[ .]+$/, "");
  return (
    setting
      // As functions, because a `$` in plain text has a meaning here.
      .replaceAll(FOLDER, () => folder)
      .replaceAll(NOTE, () => name || "note")
      .replace(/\/{2,}/g, "/")
      .replace(/^\/|\/$/g, "") || "attachments"
  );
}

const WIDEST = 2400;
const QUALITY = 0.86;

/** A smaller copy of a large picture, or the picture when it is small enough. */
export async function smallerPicture(image: File): Promise<File> {
  // A GIF can move and a WebP is already small.
  if (!/^image\/(?:png|jpeg|bmp)$/.test(image.type)) return image;
  try {
    const bitmap = await createImageBitmap(image);
    const scale = Math.min(1, WIDEST / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", QUALITY),
    );
    return blob?.type === "image/webp" && blob.size < image.size * 0.9
      ? new File([blob], image.name.replace(/\.\w+$/, ".webp"), {
          type: blob.type,
        })
      : image;
  } catch {
    return image;
  }
}

/** Saves a picture for a note the way the settings say. Returns its path. */
export async function savePicture(
  vaultId: string,
  settings: Pick<CopperSettings, "attachmentFolder" | "smallerPictures">,
  note: string,
  image: File,
): Promise<string> {
  return copper.files.savePastedImage(
    vaultId,
    attachmentPlace(settings.attachmentFolder, note),
    settings.smallerPictures ? await smallerPicture(image) : image,
  );
}
