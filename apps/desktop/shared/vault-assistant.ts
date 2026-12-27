/** What a Vault allows AI to read. The settings travel with the Vault. */
export interface VaultAssistant {
  /** Folders whose files are never sent. */
  folders: string[];
  /** Folders that other AI apps may read but not change. */
  readOnly: string[];
  /** Tags of notes that are never sent. */
  tags: string[];
  /** Vault path of the note that says how to write, or empty. */
  styleNote: string;
}

export const EMPTY_VAULT_ASSISTANT: VaultAssistant = {
  folders: [],
  readOnly: [],
  tags: [],
  styleNote: "",
};

const list = (value: unknown, clean: (text: string) => string) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value
            .filter((item): item is string => typeof item === "string")
            .map((item) => clean(item.trim()))
            .filter(Boolean),
        ),
      ].slice(0, 200)
    : [];

const cleanFolder = (folder: string) =>
  folder.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");

export function cleanVaultAssistant(value: unknown): VaultAssistant {
  const given = (value ?? {}) as Partial<Record<keyof VaultAssistant, unknown>>;
  return {
    folders: list(given.folders, cleanFolder),
    readOnly: list(given.readOnly, cleanFolder),
    tags: list(given.tags, (tag) => tag.replace(/^#/, "").toLowerCase()),
    styleNote:
      typeof given.styleNote === "string" ? given.styleNote.trim() : "",
  };
}

/** The part of a request that the user sees before it goes out. */
export interface RequestPreview {
  provider: string;
  model: string;
  system: string;
  prompt: string;
}
