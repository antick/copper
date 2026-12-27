import * as Popover from "@radix-ui/react-popover";
import { Repeat as RepeatIcon } from "lucide-react";
import { useState } from "react";
import {
  nextRepeat,
  parseRepeat,
  type Repeat,
  type RepeatUnit,
  repeatText,
  WEEKDAY_NAMES,
} from "../../../shared/repeat";
import { formatTaskDate } from "./task-selectors";

const UNITS: RepeatUnit[] = ["day", "week", "month", "year"];
/** Monday first, as the calendar does. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const MONTH_DAYS = Array.from({ length: 31 }, (_, at) => at + 1);
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Chooses how an issue or a project review repeats. */
export function RepeatPopover({
  label = "Repeat",
  value,
  date = null,
  today,
  dates = true,
  onChange,
}: {
  label?: string;
  value: string | undefined;
  /** The date of the work, to show the next one. */
  date?: string | null;
  today: string;
  /** Offers days of the week and month, and counting from completion. */
  dates?: boolean;
  onChange: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const saved = parseRepeat(value);
  const [rule, setRule] = useState<Repeat>(saved ?? { every: 1, unit: "week" });
  const change = (next: Partial<Repeat>) => {
    const unit = next.unit ?? rule.unit;
    setRule({
      ...rule,
      ...(next.unit ? { weekdays: undefined, monthDay: undefined } : {}),
      ...next,
      unit,
    });
  };
  const valid = parseRepeat(repeatText(rule));
  const next = valid && dates ? nextRepeat(valid, date, today).day : null;
  function close(result?: string | null) {
    setOpen(false);
    if (result !== undefined && result !== (value ?? null)) onChange(result);
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(shown) => {
        if (shown) setRule(saved ?? { every: 1, unit: "week" });
        setOpen(shown);
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className="copper-task-property-button"
          aria-label={label}
        >
          <RepeatIcon size={13} aria-hidden />
          <span>{value ? capital(value) : label}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="copper-task-popover copper-repeat"
          sideOffset={5}
          collisionPadding={10}
          aria-label={label}
        >
          {value && !saved ? (
            <p role="status">
              Copper does not know “{value}”, so this does not repeat.
            </p>
          ) : null}
          <div className="copper-repeat-row">
            <label>
              Every{" "}
              <input
                type="number"
                min={1}
                max={999}
                value={rule.every || ""}
                onChange={(event) =>
                  change({ every: event.target.valueAsNumber || 0 })
                }
              />
            </label>
            <select
              aria-label="Unit"
              value={rule.unit}
              onChange={(event) =>
                change({ unit: event.target.value as RepeatUnit })
              }
            >
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {rule.every === 1 ? unit : `${unit}s`}
                </option>
              ))}
            </select>
          </div>
          {dates && rule.unit === "week" ? (
            <fieldset className="copper-repeat-days">
              <legend className="sr-only">Days of the week</legend>
              {WEEK.map((day) => {
                const chosen = rule.weekdays?.includes(day) ?? false;
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={chosen}
                    aria-label={capital(WEEKDAY_NAMES[day])}
                    onClick={() => {
                      const days = chosen
                        ? rule.weekdays?.filter((item) => item !== day)
                        : [...(rule.weekdays ?? []), day].sort((a, b) => a - b);
                      change({ weekdays: days?.length ? days : undefined });
                    }}
                  >
                    {capital(WEEKDAY_NAMES[day]).slice(0, 2)}
                  </button>
                );
              })}
            </fieldset>
          ) : null}
          {dates && rule.unit === "month" ? (
            <label className="copper-repeat-row">
              On{" "}
              <select
                value={rule.monthDay ?? ""}
                onChange={({ target }) =>
                  change({
                    monthDay:
                      target.value === ""
                        ? undefined
                        : target.value === "last"
                          ? "last"
                          : Number(target.value),
                  })
                }
              >
                <option value="">the same day</option>
                <option value="last">the last day</option>
                {MONTH_DAYS.map((day) => (
                  <option key={day} value={day}>
                    day {day}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {dates ? (
            <label className="copper-repeat-check">
              <input
                type="checkbox"
                checked={rule.whenDone ?? false}
                onChange={(event) =>
                  change({ whenDone: event.target.checked || undefined })
                }
              />
              Count from the day it is done
            </label>
          ) : null}
          {next ? (
            <p className="copper-repeat-next">
              Next: {formatTaskDate(next)}. The checklist starts unticked.
            </p>
          ) : null}
          <div className="copper-repeat-actions">
            {value ? (
              <button
                type="button"
                className="copper-text-button"
                onClick={() => close(null)}
              >
                {dates ? "Stop repeating" : "Remove"}
              </button>
            ) : null}
            <button
              type="button"
              className="copper-task-primary"
              disabled={!valid}
              onClick={() => close(valid && repeatText(valid))}
            >
              Save
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
