export interface FoundSetting {
  name:
    | "attachmentFolder"
    | "templatesFolder"
    | "dailyFolder"
    | "dailyName"
    | "dailyTemplate"
    | "vimKeys"
    | "spellCheck"
    | "textWidth"
    | "fontSize"
    | "accentColor";
  label: string;
  value: string | number | boolean;
  /** The value in words. */
  shown: string;
}

/** What Copper found in a Vault, before anything changes. */
export interface VaultReport {
  notes: number;
  others: number;
  findings: { label: string; count: number; paths: string[] }[];
  settings: FoundSetting[];
  /** Notes that the other app had in its bookmarks. */
  favorites: string[];
}
