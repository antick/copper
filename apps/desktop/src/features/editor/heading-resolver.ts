const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[*_`~]/g, "")
    .replace(/[\s-]+/g, " ")
    .trim();

export function headingResolver<T extends { text: string }>(headings: T[]) {
  const exact = new Map<string, T>();
  const normalized = new Map<string, T>();
  for (const heading of headings) {
    const key = plain(heading.text);
    if (!exact.has(heading.text)) exact.set(heading.text, heading);
    if (!normalized.has(key)) normalized.set(key, heading);
  }
  return (name: string) => exact.get(name) ?? normalized.get(plain(name));
}
