import type { DiskRevision } from "@/lib/copper/files";
import { copperInvoke } from "@/lib/copper/invoke";
import type { PropertyScalar } from "../../../shared/moved-value";

export interface Frontmatter {
  raw: string;
  body: string;
  values: Record<string, unknown>;
}

export function read(vaultId: string, path: string): Promise<Frontmatter> {
  return copperInvoke<Frontmatter>("read_properties", {
    vaultId,
    path,
  });
}

export function update(
  vaultId: string,
  path: string,
  values: Record<string, unknown>,
): Promise<[string, DiskRevision]> {
  return copperInvoke<[string, DiskRevision]>("update_properties", {
    vaultId,
    path,
    values,
  });
}

/** Moves a note to another board column. The rest of a list stays. */
export function move(
  vaultId: string,
  path: string,
  name: string,
  value: PropertyScalar,
): Promise<[string, DiskRevision]> {
  return copperInvoke<[string, DiskRevision]>("move_note_property", {
    vaultId,
    path,
    name,
    value,
  });
}
