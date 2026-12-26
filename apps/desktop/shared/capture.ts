export const CAPTURE_SHOW_CHANNEL = "capture:show";
/** Starts Copper, or asks the running one, to open the capture window. */
export const CAPTURE_FLAG = "--capture";
export const wantsCapture = (args: readonly string[]) =>
  args.includes(CAPTURE_FLAG);

export interface CaptureState {
  /** The Vault an entry goes to: the one on screen, or the last one used. */
  vault: { id: string; name: string } | null;
  /** The window was already open when it was asked to show. */
  open?: boolean;
}

export interface CaptureShortcutState {
  /** False when another app has the shortcut or the desktop refuses it. */
  registered: boolean;
  /** For desktops that bind keys to commands themselves. */
  command: string;
}
