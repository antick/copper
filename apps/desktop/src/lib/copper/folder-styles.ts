/** Icons and colors chosen for Vault folders. They live in the session. */

export const FOLDER_COLORS = [
  { id: "default", label: "Default", value: undefined },
  { id: "blue", label: "Blue", value: "var(--pill-blue-fg)" },
  { id: "green", label: "Green", value: "var(--pill-green-fg)" },
  { id: "orange", label: "Orange", value: "var(--pill-orange-fg)" },
  { id: "purple", label: "Purple", value: "var(--pill-purple-fg)" },
  { id: "red", label: "Red", value: "var(--pill-red-fg)" },
] as const;
export type FolderColor = (typeof FOLDER_COLORS)[number]["id"];

export interface FolderStyle {
  icon?: string;
  color?: FolderColor;
}
export type FolderStyles = Record<string, FolderStyle>;

const MAX_FOLDERS = 1000;

export function normalizeFolderStyles(value: unknown): FolderStyles {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const styles = Object.entries(value).flatMap(([path, raw]) => {
    if (!path || path === "__proto__" || !raw || typeof raw !== "object")
      return [];
    const { icon, color } = raw as Record<string, unknown>;
    const style: FolderStyle = {
      ...(typeof icon === "string" && icon && icon.length <= 64
        ? { icon }
        : {}),
      ...(color !== "default" && FOLDER_COLORS.some(({ id }) => id === color)
        ? { color: color as FolderColor }
        : {}),
    };
    return style.icon || style.color ? [[path, style] as const] : [];
  });
  return Object.fromEntries(styles.slice(0, MAX_FOLDERS));
}

export function folderColor(style?: FolderStyle): string | undefined {
  return FOLDER_COLORS.find(({ id }) => id === style?.color)?.value;
}

/** Follows a renamed folder and the folders inside it. */
export function renameFolderStyles(
  styles: FolderStyles,
  from: string,
  to: string,
): FolderStyles {
  return Object.fromEntries(
    Object.entries(styles).map(([path, style]) => [
      path === from || path.startsWith(`${from}/`)
        ? `${to}${path.slice(from.length)}`
        : path,
      style,
    ]),
  );
}
