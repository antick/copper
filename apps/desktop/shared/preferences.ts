/**
 * Simple settings. The page, the main process and the command check all read
 * them from here, so a new one needs a line in the type and its value at first.
 */
export interface Preferences {
  /** Lists files that only another app can open too. */
  showEveryFile: boolean;
  showExtensions: boolean;
  /** Leaves out files that the `.gitignore` files of a Vault name. */
  useGitignore: boolean;
  /** Makes large pictures smaller when they are pasted or dropped. */
  smallerPictures: boolean;
  /** Changed keyboard shortcuts, as JSON from command to keys. */
  shortcuts: string;
  vimKeys: boolean;
  /** Shows formatting controls over selected text. */
  selectionBar: boolean;
  /** Shows each AI request before it goes out. */
  previewRequests: boolean;
  /** What other AI apps may do: `off`, `read` or `write`. */
  mcpAccess: string;
}

/** Settings that take one of a few values. */
const CHOICES: Partial<Record<keyof Preferences, readonly string[]>> = {
  mcpAccess: ["off", "read", "write"],
};

export const defaultPreferences: Preferences = {
  showEveryFile: true,
  showExtensions: false,
  useGitignore: false,
  smallerPictures: false,
  shortcuts: "",
  vimKeys: false,
  selectionBar: true,
  previewRequests: false,
  mcpAccess: "off",
};

/** Keeps known settings of the right type and fills in the rest. */
export function normalizePreferences(input: object): Preferences {
  const given = input as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(defaultPreferences).map(([name, value]) => [
      name,
      typeof given[name] === typeof value &&
      (CHOICES[name as keyof Preferences]?.includes(String(given[name])) ??
        true)
        ? given[name]
        : value,
    ]),
  ) as unknown as Preferences;
}
