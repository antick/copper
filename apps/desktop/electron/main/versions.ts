import type { NoteVersion } from "../../shared/note-version";
import type { TextEncodingId } from "../../shared/text-encoding";
import { isUtf8 } from "../native/files/classification";
import { decodeText, guessEncoding } from "../native/files/encoding";
import { onBeforeOverwrite } from "../native/files/service";
import {
  keepVersion,
  listVersions,
  moveVersions,
  versionBytes,
  versionsPathFor,
} from "../native/note-versions";
import { plainForm } from "../native/text-form";
import { appState } from "./state";

const fileFor = (vaultId: string) => versionsPathFor(appState.dataDir, vaultId);

/** Keeps earlier texts of every file that Copper changes in an open Vault. */
export function startKeepingVersions(): void {
  onBeforeOverwrite((root, relative, previous, next, reason) => {
    const vault = appState.vaults?.findByPath(root);
    if (!vault) return;
    try {
      keepVersion(
        fileFor(vault.id),
        relative,
        previous,
        next,
        Date.now(),
        reason,
      );
    } catch (error) {
      // Saving the text matters more than keeping an old one.
      console.error("Couldn’t keep a version of the note:", error);
    }
  });
}

export function followVersions(vaultId: string, from: string, to: string) {
  try {
    moveVersions(fileFor(vaultId), from, to);
  } catch (error) {
    console.error("Couldn’t move the versions of the note:", error);
  }
}

export const listNoteVersions = (
  vaultId: string,
  relative: string,
): NoteVersion[] => listVersions(fileFor(vaultId), relative);

export function noteVersionText(
  vaultId: string,
  relative: string,
  id: number,
  encoding?: TextEncodingId,
): string {
  const bytes = versionBytes(fileFor(vaultId), relative, id);
  return plainForm(
    isUtf8(bytes)
      ? bytes.toString("utf8")
      : decodeText(bytes, encoding ?? guessEncoding(bytes)),
  );
}
