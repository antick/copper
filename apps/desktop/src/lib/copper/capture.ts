import { copperInvoke } from "@/lib/copper/invoke";
import type {
  CaptureShortcutState,
  CaptureState,
} from "../../../shared/capture";

/** Opens the small capture window over any app. */
export function open(): Promise<null> {
  return copperInvoke<null>("open_capture");
}

export function shortcut(): Promise<CaptureShortcutState> {
  return copperInvoke<CaptureShortcutState>("capture_shortcut");
}

/** Only the capture window itself can use the rest. */
export function state(): Promise<CaptureState> {
  return copperInvoke<CaptureState>("capture_state");
}

export function close(): Promise<null> {
  return copperInvoke<null>("capture_close");
}

export function openMain(): Promise<null> {
  return copperInvoke<null>("capture_open_main");
}
