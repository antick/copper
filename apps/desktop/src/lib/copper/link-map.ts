import { copperInvoke } from "@/lib/copper/invoke";
import type { LinkMap } from "../../../shared/link-map";

export function load(vaultId: string): Promise<LinkMap> {
  return copperInvoke<LinkMap>("link_map", { vaultId });
}
