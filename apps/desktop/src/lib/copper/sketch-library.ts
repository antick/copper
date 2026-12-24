import { copperInvoke } from "@/lib/copper/invoke";

/** Shapes kept for reuse in every sketch, in Excalidraw's format. */
export function load(): Promise<unknown[]> {
  return copperInvoke<unknown[]>("load_sketch_library");
}

export function save(items: readonly unknown[]): Promise<void> {
  return copperInvoke<void>("save_sketch_library", { items });
}
