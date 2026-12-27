import type { QueryClient } from "@tanstack/react-query";
import { fileKeys } from "@/features/editor/file-keys";
import { copper } from "@/lib/copper";
import { markCopperSave } from "@/lib/copper/events";
import type { DiskRevision } from "@/lib/copper/files";
import type { TextEncodingId } from "../../../shared/text-encoding";

type Payload = [contents: string, revision: DiskRevision];
const known = (client: QueryClient, vaultId: string, path: string) =>
  client.getQueryData<Payload>(fileKeys.detail(vaultId, path));

/** Reads a file. One that is not UTF-8 keeps the encoding picked for it. */
export const readKeepingEncoding = (
  client: QueryClient,
  vaultId: string,
  path: string,
) =>
  copper.files.read(vaultId, path, known(client, vaultId, path)?.[1].encoding);

/** Reads the file again as if it was written in another encoding. */
export async function readAs(
  client: QueryClient,
  vaultId: string,
  path: string,
  encoding: TextEncodingId,
): Promise<Payload> {
  const payload = await copper.files.read(vaultId, path, encoding);
  client.setQueryData(fileKeys.detail(vaultId, path), payload);
  return payload;
}

/** Writes the file as UTF-8. Undefined when it is that already. */
export async function convertToUtf8(
  client: QueryClient,
  vaultId: string,
  path: string,
): Promise<Payload | undefined> {
  const now = known(client, vaultId, path);
  if (!now?.[1].encoding) return undefined;
  markCopperSave(vaultId, path);
  const saved = await copper.files.convertToUtf8(
    vaultId,
    path,
    now[1].encoding,
    now[1].hash,
  );
  const payload: Payload = [now[0], saved];
  client.setQueryData(fileKeys.detail(vaultId, path), payload);
  return payload;
}
