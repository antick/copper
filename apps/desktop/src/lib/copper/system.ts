import { copperInvoke } from "@/lib/copper/invoke";
import type { CurrencyRates } from "../../../shared/currency-rates";
import type { TerminalCommand } from "../../../shared/terminal-command";

/** Opens a note in a window of its own, or lets it float over other apps. */
export const openNoteWindow = (vaultId: string, path: string, float = false) =>
  copperInvoke<null>("open_note_window", { vaultId, path, float });

/** What a note window does with itself. Says whether it stays on top. */
export const noteWindow = (
  action: "close" | "pin" | "main",
  path?: string,
  /** Where a recording starts to play. */
  seconds?: number,
) =>
  copperInvoke<boolean>("note_window", {
    action,
    ...(path ? { path } : {}),
    ...(seconds === undefined ? {} : { seconds }),
  });

/** Searches or makes a note in the main window, which can do both. */
export const inMainWindow = (action: "search" | "create", text: string) =>
  copperInvoke<boolean>("note_window", { action, text });

/** Whether the shortcut of the floating note works on this desktop. */
export const floatingShortcut = () =>
  copperInvoke<boolean>("floating_shortcut");

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
}

export function appInfo(): Promise<AppInfo> {
  return copperInvoke<AppInfo>("app_info");
}

/** Cuts, copies or pastes in the field that has focus, like the shortcuts. */
export function editSelection(
  action: "cut" | "copy" | "paste" | "paste-plain",
) {
  return copperInvoke<null>("edit_selection", { action });
}

/** Keeps a word from being marked as a mistake. */
export function addSpellingWord(word: string): Promise<boolean> {
  return copperInvoke<boolean>("add_spelling_word", { word });
}

/** Keeps the window above others, or only asks when `on` is left out. */
export function stayOnTop(on?: boolean): Promise<boolean> {
  return copperInvoke<boolean>("stay_on_top", on === undefined ? {} : { on });
}

/** Adds, removes or finds the `copper` command for the terminal. */
export function terminalCommand(
  action?: "add" | "remove",
): Promise<TerminalCommand> {
  return copperInvoke<TerminalCommand>(
    "terminal_command",
    action ? { action } : {},
  );
}

/** Daily exchange rates, or null while they are off or not there yet. */
export const currencyRates = () =>
  copperInvoke<CurrencyRates | null>("currency_rates");
