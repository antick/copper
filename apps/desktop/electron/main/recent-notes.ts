/** Notes that were open last, for the Dock, the taskbar and the tray. */
import fs from "node:fs";
import path from "node:path";
import { app, Menu, type MenuItemConstructorOptions } from "electron";
import { writeAppLink } from "../../shared/app-link";
import { appState } from "./state";

const MOST = 8;
interface RecentNote {
  vault: string;
  path: string;
}

const file = () => path.join(appState.configDir, "recent-notes.json");
let open: (link: string) => void = () => undefined;
let changed: () => void = () => undefined;

export function recentNotes(): RecentNote[] {
  try {
    const value: unknown = JSON.parse(fs.readFileSync(file(), "utf8"));
    return (Array.isArray(value) ? value : [])
      .filter(
        (item): item is RecentNote =>
          typeof item?.vault === "string" && typeof item?.path === "string",
      )
      .slice(0, MOST);
  } catch {
    return [];
  }
}

const titleOf = (note: string) =>
  path.posix.basename(note).replace(/\.(md|markdown)$/i, "");
const linkOf = ({ vault, path: note }: RecentNote) =>
  writeAppLink({ kind: "open", vault, path: note });

export const recentItems = (): MenuItemConstructorOptions[] =>
  recentNotes().map((note) => ({
    label: titleOf(note.path),
    click: () => open(linkOf(note)),
  }));

function show(): void {
  if (process.platform === "darwin")
    app.dock?.setMenu(Menu.buildFromTemplate(recentItems()));
  if (process.platform === "win32")
    app.setJumpList([
      {
        type: "custom",
        name: "Recent notes",
        items: recentNotes().map((note) => ({
          type: "task",
          title: titleOf(note.path),
          description: note.path,
          program: process.execPath,
          args: linkOf(note),
        })),
      },
    ]);
  changed();
}

export function rememberNote(vault: string, note: string): void {
  const next = [
    { vault, path: note },
    ...recentNotes().filter(
      (item) => item.vault !== vault || item.path !== note,
    ),
  ].slice(0, MOST);
  try {
    fs.writeFileSync(file(), JSON.stringify(next));
  } catch {
    return;
  }
  show();
}

export function installRecentNotes(
  follow: (link: string) => void,
  onChange: () => void,
): void {
  open = follow;
  changed = onChange;
  show();
}
