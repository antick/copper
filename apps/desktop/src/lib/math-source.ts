/**
 * Takes the source out of a drawn formula and returns it. The renderer leaves
 * it as loose text, which other programs show beside the formula.
 */
export function takeMathSource(math: Element): string {
  const loose = [...math.childNodes].filter(
    ({ nodeType }) => nodeType === Node.TEXT_NODE,
  );
  const source =
    math.querySelector("annotation")?.textContent ??
    loose.map(({ textContent }) => textContent).join("");
  for (const text of loose) text.remove();
  return source.trim();
}
