export const PREVIEW_PATH = "copper:preview-path";

export interface PreviewPathChange {
  vaultId: string;
  from: string;
  /** Absent when the note or folder was trashed. */
  to?: string;
}

export function updatePreviewPath(detail: PreviewPathChange) {
  window.dispatchEvent(new CustomEvent(PREVIEW_PATH, { detail }));
}
