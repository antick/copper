import { BACKGROUND_FLAG } from "../../shared/note-window";

/** Quotes a path the way desktop entry files want it. */
function quoted(program: string): string {
  return `"${program.replace(/(["`$\\])/g, "\\$1").replaceAll("%", "%%")}"`;
}

export const desktopEntry = (program: string) =>
  [
    "[Desktop Entry]",
    "Type=Application",
    "Name=Copper",
    "Comment=Keeps the floating note ready",
    `Exec=${quoted(program)} ${BACKGROUND_FLAG}`,
    "Terminal=false",
    "X-GNOME-Autostart-enabled=true",
    "",
  ].join("\n");
