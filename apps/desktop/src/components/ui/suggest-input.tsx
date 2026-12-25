import {
  type InputHTMLAttributes,
  type Ref,
  useId,
  useMemo,
  useState,
} from "react";
import "./suggest-input.css";

export interface Suggestion {
  value: string;
  detail?: string;
}

const LIMIT = 8;

/**
 * A text field that offers values already in use. The list never blocks a new
 * value: Enter keeps the typed text unless a suggestion is highlighted.
 */
export function SuggestInput({
  value,
  onValue,
  suggestions,
  inputRef,
  onPick,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onValue: (value: string) => void;
  suggestions: readonly Suggestion[];
  inputRef?: Ref<HTMLInputElement>;
  /** Called with a suggestion that was chosen from the list. */
  onPick?: (value: string) => void;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Everything is on offer until typing starts to narrow it down.
  const [typed, setTyped] = useState(false);
  const matches = useMemo(() => {
    const query = typed ? value.trim().toLowerCase() : "";
    const found = suggestions.filter(
      (item) =>
        item.value !== value.trim() && item.value.toLowerCase().includes(query),
    );
    return [
      ...found.filter((item) => item.value.toLowerCase().startsWith(query)),
      ...found.filter((item) => !item.value.toLowerCase().startsWith(query)),
    ].slice(0, LIMIT);
  }, [suggestions, value, typed]);
  const shown = open && matches.length > 0;

  function pick(item: Suggestion) {
    onValue(item.value);
    onPick?.(item.value);
    setOpen(false);
    setActive(-1);
  }

  return (
    <span className="copper-suggest">
      <input
        {...props}
        ref={inputRef}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-expanded={shown}
        aria-controls={shown ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={
          shown && active >= 0 ? `${listId}-${active}` : undefined
        }
        onFocus={(event) => {
          props.onFocus?.(event);
          setTyped(false);
          setOpen(true);
        }}
        onBlur={(event) => {
          setOpen(false);
          setActive(-1);
          props.onBlur?.(event);
        }}
        onChange={(event) => {
          onValue(event.target.value);
          setTyped(true);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (!matches.length) return;
            event.preventDefault();
            setOpen(true);
            const by = event.key === "ArrowDown" ? 1 : -1;
            setActive((current) =>
              current < 0 && by < 0
                ? matches.length - 1
                : (current + by + matches.length) % matches.length,
            );
            return;
          }
          const chosen = shown ? matches[active] : undefined;
          if (event.key === "Enter" && chosen) {
            event.preventDefault();
            pick(chosen);
            return;
          }
          if (event.key === "Escape" && shown && active >= 0) {
            // The first Escape leaves the list, the next one the field.
            event.preventDefault();
            event.stopPropagation();
            setActive(-1);
            setOpen(false);
            return;
          }
          props.onKeyDown?.(event);
        }}
      />
      {shown ? (
        <div className="copper-menu" role="listbox" id={listId}>
          {matches.map((item, index) => (
            <div
              key={item.value}
              id={`${listId}-${index}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === active}
              className="copper-menu-item"
              data-highlighted={index === active || undefined}
              // Choosing with the pointer must not blur the field first.
              onPointerDown={(event) => {
                event.preventDefault();
                pick(item);
              }}
            >
              {item.value}
              {item.detail ? (
                <span className="copper-menu-hint">{item.detail}</span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </span>
  );
}
