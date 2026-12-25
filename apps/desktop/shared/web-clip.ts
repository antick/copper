/** More pictures than this stay links to the page's site. */
export const MAX_CLIP_PICTURES = 50;

export interface WebPage {
  /** Where the page was after redirects. */
  url: string;
  html: boolean;
  body: string;
}

export interface WebClip {
  title: string;
  /** Vault folder for the note. */
  folder: string;
  attachmentFolder: string;
  contents: string;
  /** Pictures to save, and how each one's address is written in `contents`. */
  pictures: { url: string; target: string }[];
}

export interface WebClipResult {
  path: string;
  /** Pictures that are still links because they couldn't be saved. */
  missed: number;
}
