export const groupColors = [
  "blue",
  "green",
  "purple",
  "orange",
  "red",
] as const;
export interface TabGroup {
  name: string;
  color: (typeof groupColors)[number];
  collapsed: boolean;
}
export function groupFields(value: unknown): { group?: TabGroup } {
  if (!value || typeof value !== "object") return {};
  const { name, color, collapsed } = value as Partial<TabGroup>;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    !color ||
    !groupColors.includes(color)
  )
    return {};
  return {
    group: {
      name: name.trim().slice(0, 48),
      color,
      collapsed: collapsed === true,
    },
  };
}
