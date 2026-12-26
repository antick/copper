/** A fenced `card` block: the properties of a note as a small card. */

export interface FactCard {
  /** Another note, or empty for the note with the block. */
  note: string;
  /** Names of properties to show, or nothing for all. */
  show: string[] | null;
  /** The property that names the picture. */
  picture: string;
}

/** Properties that Copper uses itself and that tell a reader nothing. */
const QUIET = new Set([
  "aliases",
  "tags",
  "combined",
  "event",
  "title",
  "cssclasses",
  "position",
]);
const PICTURES = ["picture", "image", "cover", "photo"];

export function parseFactCard(source: string): FactCard {
  const card: FactCard = { note: "", show: null, picture: "" };
  for (const line of source.split("\n")) {
    const match = /^\s*(note|show|picture)\s*:\s*(.*?)\s*$/i.exec(line);
    if (!match) {
      if (line.trim() && !card.note)
        card.note = line.trim().replace(/^\[\[|\]\]$/g, "");
      continue;
    }
    const value = match[2] ?? "";
    if (match[1]?.toLowerCase() === "note")
      card.note = value.replace(/^\[\[|\]\]$/g, "");
    else if (match[1]?.toLowerCase() === "picture") card.picture = value;
    else
      card.show = value
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean);
  }
  return card;
}

/** The rows and the picture of a card. */
export function cardFacts(
  card: Pick<FactCard, "show" | "picture">,
  properties: Record<string, unknown>,
) {
  const names = Object.keys(properties);
  const find = (name: string) =>
    names.find((one) => one.toLowerCase() === name.toLowerCase());
  const pictureName = card.picture
    ? find(card.picture)
    : PICTURES.map(find).find(Boolean);
  const words = (value: unknown): string =>
    Array.isArray(value)
      ? value.map(words).filter(Boolean).join(", ")
      : value === true
        ? "Yes"
        : value === false
          ? "No"
          : typeof value === "string" || typeof value === "number"
            ? String(value)
            : "";
  const picture = pictureName ? words(properties[pictureName]) : card.picture;
  const rows = (
    card.show
      ? card.show.flatMap((name) => find(name) ?? [])
      : names.filter((name) => name !== pictureName && !QUIET.has(name))
  ).flatMap((name) => {
    const value = words(properties[name]);
    return value ? [{ name, value }] : [];
  });
  return {
    picture: picture.replace(/^!?\[\[|\]\]$/g, "").split("|")[0] ?? "",
    rows,
  };
}
