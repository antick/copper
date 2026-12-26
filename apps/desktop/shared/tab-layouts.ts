/** Named sets of tabs with the panes they were in. */
export interface TabLayout {
  name: string;
  /** Paths of each editor pane, from left to right. */
  panes: { paths: string[]; active?: string }[];
  /** The pane that has the focus. */
  focus: number;
}

const MOST = 50;
const PANES = 4;
const texts = (value: unknown) =>
  Array.isArray(value)
    ? [...new Set(value.filter((item) => typeof item === "string" && item))]
    : [];

export function normalizeLayouts(value: unknown): TabLayout[] {
  const names = new Set<string>();
  return (Array.isArray(value) ? value : [])
    .flatMap((item): TabLayout[] => {
      const { name, panes, focus } = (item ?? {}) as Partial<TabLayout>;
      const clean = typeof name === "string" ? name.trim().slice(0, 60) : "";
      if (!clean || names.has(clean) || !Array.isArray(panes)) return [];
      const kept = panes.slice(0, PANES).flatMap((pane) => {
        const paths = texts(pane?.paths) as string[];
        const active = paths.find((path) => path === pane?.active);
        return paths.length ? [{ paths, ...(active ? { active } : {}) }] : [];
      });
      if (!kept.length) return [];
      names.add(clean);
      return [
        {
          name: clean,
          panes: kept,
          focus: Math.min(
            kept.length - 1,
            Number.isInteger(focus) ? Math.max(0, focus ?? 0) : 0,
          ),
        },
      ];
    })
    .slice(0, MOST);
}

/** Changes every path of the layouts. A null leaves the path out. */
export function mapLayouts(
  layouts: readonly TabLayout[],
  change: (path: string) => string | null,
): TabLayout[] {
  return normalizeLayouts(
    layouts.map((layout) => ({
      ...layout,
      panes: layout.panes.map(({ paths, active }) => ({
        paths: paths.map(change),
        active: active && (change(active) ?? undefined),
      })),
    })),
  );
}
