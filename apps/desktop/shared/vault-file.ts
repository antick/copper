/** The code of an error when another program changed one of Copper’s files. */
export const VAULT_FILE_CHANGED = "vault_file_changed";

/** How Copper writes its own files, so that people can read them too. */
export const vaultFileText = (data: object) =>
  `${JSON.stringify(data, null, 2)}\n`;
