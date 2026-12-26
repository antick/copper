/** Build once per index or rename pass. Path order only breaks ties within a priority. */
export function createNoteResolver(
  notes: readonly { path: string; title: string }[],
) {
  const exact = new Map<string, string>();
  const suffix = new Map<string, string>();
  const foldedExact = new Map<string, string>();
  const foldedSuffix = new Map<string, string>();
  const stems = new Map<string, string>();
  const titles = new Map<string, string>();
  function first(map: Map<string, string>, key: string, path: string) {
    if (!map.has(key)) map.set(key, path);
  }
  for (const { path, title } of [...notes].sort((a, b) =>
    a.path.localeCompare(b.path),
  )) {
    const lower = path.toLowerCase();
    exact.set(path, path);
    first(foldedExact, lower, path);
    for (let i = path.indexOf("/"); i >= 0; i = path.indexOf("/", i + 1)) {
      const tail = path.slice(i + 1);
      first(suffix, tail, path);
      first(foldedSuffix, tail.toLowerCase(), path);
    }
    first(
      stems,
      lower.slice(lower.lastIndexOf("/") + 1).replace(/\.(md|markdown)$/, ""),
      path,
    );
    first(titles, title.toLowerCase(), path);
  }
  return (target: string) => {
    const written = target.trim().replaceAll("\\", "/");
    if (!written) return undefined;
    const candidates = /\.(md|markdown)$/i.test(written)
      ? [written]
      : [`${written}.md`, `${written}.markdown`];
    const folded = candidates.map((name) => name.toLowerCase());
    // A complete Vault path outranks any suffix. Prefer the written case
    // within each priority so distinct files remain independently addressable.
    for (const [map, names] of [
      [exact, candidates],
      [foldedExact, folded],
      [suffix, candidates],
      [foldedSuffix, folded],
    ] as const) {
      for (const name of names) {
        const found = map.get(name);
        if (found) return found;
      }
    }
    const key = written.toLowerCase();
    return stems.get(key) ?? titles.get(key);
  };
}
