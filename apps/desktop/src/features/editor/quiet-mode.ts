import { useSyncExternalStore } from "react";
import type { QuietDim } from "@/features/editor/extensions/quiet-writing";

/** Quiet writing hides everything but the note and fades other text. */
export interface QuietMode {
  on: boolean;
  dim: QuietDim;
}

const DIM_KEY = "copper:quiet-dim";
const storedDim = (): QuietDim => {
  const value = localStorage.getItem(DIM_KEY);
  return value === "paragraph" || value === "off" ? value : "sentence";
};

let mode: QuietMode | undefined;
const listeners = new Set<() => void>();
const current = () => {
  mode ??= { on: false, dim: storedDim() };
  return mode;
};

function publish(next: Partial<QuietMode>) {
  mode = { ...current(), ...next };
  for (const listener of listeners) listener();
}

export const useQuietMode = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, current);

export const setQuietMode = (on: boolean) => {
  if (current().on !== on) publish({ on });
};
export const toggleQuietMode = () => publish({ on: !current().on });

export function setQuietDim(dim: QuietDim) {
  localStorage.setItem(DIM_KEY, dim);
  publish({ dim });
}
