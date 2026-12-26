import { Check } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import "./accent-picker.css";

const COLORS = [
  ["Copper", "#8f4f36"],
  ["Blue", "#2f66c4"],
  ["Teal", "#2b7a78"],
  ["Green", "#397451"],
  ["Purple", "#7a4a9c"],
  ["Rose", "#b03a5b"],
  ["Amber", "#9a5a1f"],
] as const;

/** Chooses one accent for every theme, or the color of each theme. */
export function AccentPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (color: string) => void;
}) {
  const custom = value !== "" && !COLORS.some(([, color]) => color === value);
  return (
    <fieldset className="copper-accent-picker">
      <legend className="sr-only">Accent color</legend>
      <button
        type="button"
        className="copper-accent-default"
        aria-pressed={value === ""}
        onClick={() => onChange("")}
      >
        Theme color
      </button>
      {COLORS.map(([name, color]) => (
        <Tooltip key={color} content={name}>
          <button
            type="button"
            className="copper-accent-color"
            aria-label={name}
            aria-pressed={value === color}
            style={{ backgroundColor: color }}
            onClick={() => onChange(color)}
          >
            {value === color ? <Check size={14} aria-hidden /> : null}
          </button>
        </Tooltip>
      ))}
      <label className="copper-accent-custom" data-on={custom || undefined}>
        <input
          type="color"
          aria-label="Your own accent color"
          value={value || COLORS[0][1]}
          onChange={(event) => onChange(event.target.value)}
        />
        Your own…
      </label>
    </fieldset>
  );
}
