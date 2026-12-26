/** Build once per index or rename pass. Path order only breaks ties within a priority. */
export function createNoteResolver(
  notes: readonly { path: string; title: string }[],
) {
  const exact = new Map<string, string>();
  const suffix = new Map<string, string>();
  const stems = new Map<string, string>();
  const titles = new Map<string, string>();
  function first(map: Map<string, string>, key: string, path: string) {
    if (!map.has(key)) map.set(key, path);
  }
  for (const { path, title } of [...notes].sort((a, b) =>
    a.path.localeCompare(b.path),
  )) {
    const lower = path.toLowerCase();
    first(exact, lower, path);
    for (let i = lower.indexOf("/"); i >= 0; i = lower.indexOf("/", i + 1))
      first(suffix, lower.slice(i + 1), path);
    first(
      stems,
      lower.slice(lower.lastIndexOf("/") + 1).replace(/\.(md|markdown)$/, ""),
      path,
    );
    first(titles, title.toLowerCase(), path);
  }
  return (target: string) => {
    const key = target.trim().replaceAll("\\", "/").toLowerCase();
    if (!key) return undefined;
    const candidates = /\.(md|markdown)$/.test(key)
      ? [key]
      : [`${key}.md`, `${key}.markdown`];
    for (const map of [exact, suffix]) {
      for (const candidate of candidates) {
        const found = map.get(candidate);
        if (found) return found;
      }
    }
    return stems.get(key) ?? titles.get(key);
  };
}
