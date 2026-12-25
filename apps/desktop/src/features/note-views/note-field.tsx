import {
  type NoteRecord,
  noteFolder,
  noteValues,
} from "@/lib/copper/note-views";
import { pillTone } from "@/lib/pills";

const LABELS: Record<string, string> = {
  name: "Name",
  folder: "Folder",
  tags: "Tags",
  updated: "Updated",
};

export const fieldLabel = (property: string) =>
  LABELS[property] ?? property.charAt(0).toUpperCase() + property.slice(1);

const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const DAY = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/;

function readable(value: string) {
  const match = DAY.exec(value);
  if (!match) return value;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return Number.isNaN(date.getTime()) ? value : DATE.format(date);
}

/** Properties whose values read as labels. */
const isLabel = (note: NoteRecord, property: string) =>
  ["status", "type", "tags"].includes(property) ||
  Array.isArray(note.properties[property]);

export function NoteField({
  note,
  property,
}: {
  note: NoteRecord;
  property: string;
}) {
  if (property === "folder") return <>{noteFolder(note.path)}</>;
  const values = noteValues(note, property);
  if (!values.length) return null;
  if (!isLabel(note, property)) return <>{values.map(readable).join(", ")}</>;
  return (
    <span className="copper-note-field-labels">
      {values.map((value) => {
        const tone = pillTone(value);
        return (
          <span
            key={value}
            className="copper-chip"
            style={{ background: tone.bg, color: tone.fg }}
          >
            {value}
          </span>
        );
      })}
    </span>
  );
}
