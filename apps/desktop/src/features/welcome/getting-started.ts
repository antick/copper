import { showNotice } from "@/components/shell/notice";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import { indexSavedFile } from "@/lib/copper/index-saved";
import { guessPlatform } from "@/lib/copper/platform";
import { messageOf } from "@/lib/message-of";
import { isMacPlatform } from "@/lib/platform";

export const GETTING_STARTED = "Getting started.md";

/** A short tour to tick off. It is an ordinary note that can be deleted. */
export function gettingStarted(mac: boolean): string {
  const key = mac ? "⌘" : "Ctrl+";
  return `# Getting started

Tick each line when you have tried it. Delete this note when you are done.

## Write

- [ ] Click here and type. Copper saves by itself, in a plain Markdown file.
- [ ] Type \`/\` on an empty line to add a table, a list or a diagram.
- [ ] Select some words to see the formatting bar.
- [ ] Type \`[[\` to link to another note. A link to a note that does not exist yet can create it.
- [ ] Add a due date to this line: type \`[due:: 2030-01-01]\` at its end.

## Find

- [ ] Press **${key}K** and type what you want to do.
- [ ] Press **${key}P** to open a note by its name.
- [ ] Open **All Notes** and search for \`has:todo\`. This note is in the results.

## Plan

- [ ] Open **Tasks** in the left bar and create an issue.
- [ ] Open **Calendar** in the left bar. Your due dates are there.
- [ ] Open **To-dos** above the folders to see each open box of all notes.

## Make it yours

- [ ] Open **Settings → Appearance** and choose a theme.
- [ ] Open **Settings → Hotkeys** and look at the shortcuts.

> [!tip] Your files stay yours
> Each note is a file in the folder of this Vault. You can open, copy and back them up with any program.
`;
}

/** Opens the tour, and makes it when it is not there. */
export async function openGettingStarted(vaultId: string) {
  try {
    await copper.files.createFile(
      vaultId,
      GETTING_STARTED,
      gettingStarted(isMacPlatform(guessPlatform())),
    );
    await indexSavedFile(vaultId, GETTING_STARTED);
  } catch (cause) {
    if (!/already exists/i.test(messageOf(cause))) {
      showNotice({ text: `Couldn’t create the note: ${messageOf(cause)}` });
      return;
    }
  }
  requestApp("open-note", { path: GETTING_STARTED });
}
