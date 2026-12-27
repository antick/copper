import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import { useId } from "react";
import { COLOR_NAMES, PDF_COLORS, type PdfColor } from "./pdf-colors";

const Swatch = ({ color }: { color: PdfColor }) => (
  <span className="copper-pdf-swatch" data-color={color} aria-hidden="true" />
);

/** The color for a new highlight. */
export function ColorChoice({
  color,
  onChange,
}: {
  color: PdfColor;
  onChange: (color: PdfColor) => void;
}) {
  const name = useId();
  return (
    <fieldset className="copper-pdf-colors">
      <legend className="sr-only">Color</legend>
      {PDF_COLORS.map((item) => (
        <label key={item} title={COLOR_NAMES[item]}>
          <input
            type="radio"
            name={name}
            aria-label={COLOR_NAMES[item]}
            checked={item === color}
            onChange={() => onChange(item)}
          />
          <Swatch color={item} />
        </label>
      ))}
    </fieldset>
  );
}

/** Changes the color of a saved highlight. */
export function ColorMenu({
  color,
  disabled,
  onChange,
}: {
  color: PdfColor;
  disabled: boolean;
  onChange: (color: PdfColor) => void;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="copper-pdf-color-button"
          aria-label={`Color: ${COLOR_NAMES[color]}`}
          disabled={disabled}
        >
          <Swatch color={color} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="copper-menu"
          align="end"
          sideOffset={4}
          collisionPadding={8}
        >
          <DropdownMenu.RadioGroup
            value={color}
            onValueChange={(next) => onChange(next as PdfColor)}
          >
            {PDF_COLORS.map((item) => (
              <DropdownMenu.RadioItem
                key={item}
                value={item}
                className="copper-menu-item copper-pdf-color-item"
              >
                <Swatch color={item} />
                {COLOR_NAMES[item]}
                <DropdownMenu.ItemIndicator>
                  <Check size={13} aria-hidden="true" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Shows or hides the highlights of each color in the list. */
export function ColorFilter({
  counts,
  hidden,
  onToggle,
}: {
  counts: Record<PdfColor, number>;
  hidden: ReadonlySet<PdfColor>;
  onToggle: (color: PdfColor) => void;
}) {
  return (
    <fieldset className="copper-pdf-colors copper-pdf-filter">
      <legend className="sr-only">Show colors</legend>
      {PDF_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`${COLOR_NAMES[color]} (${counts[color]})`}
          title={COLOR_NAMES[color]}
          aria-pressed={!hidden.has(color)}
          disabled={!counts[color]}
          onClick={() => onToggle(color)}
        >
          <Swatch color={color} />
        </button>
      ))}
    </fieldset>
  );
}
