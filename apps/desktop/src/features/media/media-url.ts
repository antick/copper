import { vaultMediaUrl } from "../../../shared/vault-media";

/** Browser previews have no Vault files, so they can set their own address. */
declare global {
  interface Window {
    copperMediaUrl?: (path: string) => string | undefined;
  }
}

export const mediaUrl = (vaultId: string, path: string) =>
  window.copperMediaUrl?.(path) ?? vaultMediaUrl(vaultId, path);
