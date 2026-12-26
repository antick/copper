import { type ComponentProps, useEffect, useRef, useState } from "react";

const TYPED = /^(?:\d|Backspace|Delete|Arrow(?:Up|Down))$/;

/**
 * A date that is saved when it is complete. A day from the calendar is saved
 * at once. Typing makes half dates on the way, which are empty or in the year
 * 2, so a typed date waits for Enter or until the field is left. Escape puts
 * the old date back. `data-typing` is there while someone types.
 */
export function DateField({
  value,
  onChange,
  ...props
}: {
  /** `YYYY-MM-DD`, or empty without a date. */
  value: string;
  onChange: (value: string) => void;
} & Omit<
  ComponentProps<"input">,
  "type" | "value" | "defaultValue" | "onChange" | "onBlur" | "onKeyDown"
>) {
  const field = useRef<HTMLInputElement>(null);
  const [typing, showTyping] = useState(false);
  const current = useRef({ typing: false, value, onChange });
  current.current.value = value;
  current.current.onChange = onChange;

  function setTyping(next: boolean) {
    current.current.typing = next;
    showTyping(next);
  }
  function save(input: HTMLInputElement) {
    const { value: before, onChange: change } = current.current;
    current.current.typing = false;
    const next = input.value;
    if (next === before && !input.validity.badInput) return;
    // A part is missing, or the year is not all there yet.
    if (input.validity.badInput || (next && next < "1000")) {
      input.value = before;
      return;
    }
    change(next);
  }
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (field.current && !current.current.typing) field.current.value = value;
  }, [value]);
  useEffect(() => {
    const input = field.current;
    // A click beside a popover removes the field before the focus leaves it.
    return () => {
      if (input && current.current.typing) saveRef.current(input);
    };
  }, []);
  useEffect(() => {
    if (!typing) return;
    // Before a popover closes on the same key.
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (field.current) field.current.value = current.current.value;
      current.current.typing = false;
      showTyping(false);
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [typing]);

  return (
    <input
      {...props}
      ref={field}
      type="date"
      defaultValue={value}
      data-typing={typing || undefined}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          if (current.current.typing) save(event.currentTarget);
          showTyping(false);
        } else if (TYPED.test(event.key)) setTyping(true);
      }}
      onChange={(event) => {
        if (!current.current.typing) save(event.currentTarget);
      }}
      onBlur={(event) => {
        if (current.current.typing) save(event.currentTarget);
        showTyping(false);
      }}
    />
  );
}
