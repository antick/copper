const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[*_`~]/g, "")
    .replace(/[\s-]+/g, " ")
    .trim();

export function headingId(label: string, ids: Set<string>) {
  const base =
    label
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replace(/\s+/g, "-") || "section";
  let id = base;
  for (let i = 1; ids.has(id); i++) id = `${base}-${i}`;
  ids.add(id);
  return id;
}

export function headingResolver<T extends { text: string; id?: string }>(
  headings: T[],
) {
  const used = new Set<string>();
  const anchors = new Map<string, T>();
  const exact = new Map<string, T>();
  const normalized = new Map<string, T>();
  for (const heading of headings) {
    anchors.set(heading.id ?? headingId(heading.text, used), heading);
    const key = plain(heading.text);
    if (!exact.has(heading.text)) exact.set(heading.text, heading);
    if (!normalized.has(key)) normalized.set(key, heading);
  }
  return (name: string) =>
    anchors.get(name) ?? exact.get(name) ?? normalized.get(plain(name));
}
