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
}

export const defaultPreferences: Preferences = {
  showEveryFile: true,
  showExtensions: false,
  useGitignore: false,
  smallerPictures: false,
};

/** Keeps known settings of the right type and fills in the rest. */
export function normalizePreferences(input: object): Preferences {
  const given = input as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(defaultPreferences).map(([name, value]) => [
      name,
      typeof given[name] === typeof value ? given[name] : value,
    ]),
  ) as unknown as Preferences;
}
