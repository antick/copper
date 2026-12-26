/** Address scheme for sound and video of a Vault. */
export const MEDIA_SCHEME = "copper-media";

export const vaultMediaUrl = (vaultId: string, path: string) =>
  `${MEDIA_SCHEME}://vault/${encodeURIComponent(vaultId)}/${encodeURIComponent(path)}`;

export function vaultMediaPlace(
  address: string,
): { vaultId: string; path: string } | undefined {
  const url = new URL(address);
  const [vaultId, path, ...rest] = url.pathname.slice(1).split("/");
  return url.protocol === `${MEDIA_SCHEME}:` && vaultId && path && !rest.length
    ? { vaultId: decodeURIComponent(vaultId), path: decodeURIComponent(path) }
    : undefined;
}
