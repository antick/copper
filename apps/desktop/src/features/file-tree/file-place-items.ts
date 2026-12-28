import { showNotice } from "@/components/shell/notice";
import { isMarkdownPath } from "@/features/file-tree/file-names";
import { lockChange } from "@/features/locks/locks";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import { guessPlatform } from "@/lib/copper/platform";
import { messageOf } from "@/lib/message-of";
import { noteLink } from "@/lib/paths";
import { writeAppLink } from "../../../shared/app-link";

export interface PlaceItem {
  label: string;
  /** Takes how to give the focus back, for entries that open a dialog. */
  run: (returnFocus?: () => void) => void;
}

const say = (work: Promise<unknown>) =>
  void work.catch((cause: unknown) => showNotice({ text: messageOf(cause) }));

function copy(text: string, what: string) {
  say(
    navigator.clipboard
      .writeText(text)
      .then(() => showNotice({ text: `Copied the ${what}.` })),
  );
}

/** What the user can do with the place of a file or folder in every menu. */
export function placeItems(
  vaultId: string,
  path: string,
  isFolder = false,
  /** Locked files and folders of the Vault. */
  locks: readonly string[] = [],
): PlaceItem[] {
  const lock = lockChange(path, locks, isFolder);
  const folders = {
    macos: "Show in Finder",
    windows: "Show in File Explorer",
  } as Record<string, string>;
  return [
    ...(isFolder
      ? []
      : [
          {
            label: "Duplicate",
            run: () => requestApp("duplicate-file", { path }),
          },
        ]),
    {
      label: "Move to…",
      run: (onReturnFocus) =>
        requestApp("move-files", { paths: [path], onReturnFocus }),
    },
    {
      label: lock.label,
      run: () =>
        requestApp("set-lock", { path: lock.path, locked: lock.locked }),
    },
    ...(isMarkdownPath(path)
      ? [
          {
            label: "Open in a new window",
            run: () => say(copper.system.openNoteWindow(vaultId, path)),
          },
          {
            label: "Float over other apps",
            run: () => say(copper.system.openNoteWindow(vaultId, path, true)),
          },
          {
            label: "Copy link",
            run: () => copy(noteLink(path), "link"),
          },
        ]
      : []),
    ...(isFolder
      ? []
      : [
          {
            label: "Copy link for other apps",
            run: () =>
              copy(
                writeAppLink({
                  kind: "open",
                  vault: vaultId,
                  path,
                }),
                "link",
              ),
          },
        ]),
    { label: "Copy path", run: () => copy(path, "path") },
    {
      label: "Copy full path",
      run: () =>
        say(
          copper.files
            .facts(vaultId, path)
            .then(({ absolute }) => copy(absolute, "full path")),
        ),
    },
    {
      label: folders[guessPlatform() ?? ""] ?? "Show in folder",
      run: () => say(copper.files.showInFolder(vaultId, path)),
    },
    ...(isFolder
      ? []
      : [
          {
            label: "Open in another app",
            run: () => say(copper.files.openInApp(vaultId, path)),
          },
        ]),
  ];
}
