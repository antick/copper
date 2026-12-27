export const NOTE_WINDOW_FLAG = "--copper-note=";
export const BACKGROUND_FLAG = "--background";

/** The note that a window of its own shows. */
export interface NoteWindowTarget {
  vaultId: string;
  path: string;
  /** Stays over other apps and comes and goes with a shortcut. */
  float: boolean;
}

export function noteWindowArgument(target: NoteWindowTarget): string {
  return NOTE_WINDOW_FLAG + encodeURIComponent(JSON.stringify(target));
}

export function readNoteWindow(
  args: readonly string[],
): NoteWindowTarget | undefined {
  const flag = args.find((arg) => arg.startsWith(NOTE_WINDOW_FLAG));
  if (!flag) return undefined;
  try {
    const target = JSON.parse(
      decodeURIComponent(flag.slice(NOTE_WINDOW_FLAG.length)),
    ) as Partial<NoteWindowTarget>;
    return typeof target.vaultId === "string" && typeof target.path === "string"
      ? {
          vaultId: target.vaultId,
          path: target.path,
          float: target.float === true,
        }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Tells the main window that a note window moved a file. */
export const NOTE_MOVED_CHANNEL = "note:moved";
export interface NoteMoved {
  vaultId: string;
  from: string;
  to: string;
}
