import { copperInvoke } from "@/lib/copper/invoke";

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

/** Keeps the window above others, or only asks when `on` is left out. */
export function stayOnTop(on?: boolean): Promise<boolean> {
  return copperInvoke<boolean>("stay_on_top", on === undefined ? {} : { on });
}
