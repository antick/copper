import { useRef, useState } from "react";
import { DateField } from "@/components/ui/date-field";
import { SuggestInput, type Suggestion } from "@/components/ui/suggest-input";
import { pillTone } from "@/lib/pills";

export function PropertyRow({
  name,
  value,
  onChange,
  suggestions = [],
}: {
  name: string;
  value: unknown;
  onChange: (value: unknown) => void;
  suggestions?: readonly Suggestion[];
}) {
  const words = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  const label = /[a-z][A-Z]/.test(name)
    ? words.charAt(0).toUpperCase() + words.slice(1)
    : name.charAt(0).toUpperCase() + name.slice(1);
  const key = name.toLowerCase();

  if (key === "type" || key === "status") {
    const text = String(value ?? "");
    const tone = pillTone(text);
    return (
      <div className="copper-property-row">
        <dt>{label}</dt>
        <dd>
          <span
            className="copper-pill"
            style={{ background: tone.bg, color: tone.fg }}
          >
            {key === "status" ? <span className="copper-pill-dot" /> : null}
            <SuggestField
              label={label}
              initial={text}
              onCommit={onChange}
              suggestions={suggestions}
            />
          </span>
        </dd>
      </div>
    );
  }

  if (key === "date") {
    return (
      <div className="copper-property-row">
        <dt>{label}</dt>
        <dd>
          <DateField
            aria-label="Date"
            value={dateInputValue(value)}
            onChange={onChange}
          />
        </dd>
      </div>
    );
  }

  if (Array.isArray(value) || key === "tags") {
    const items = Array.isArray(value) ? value.map(String) : [];
    return (
      <div className="copper-property-row">
        <dt>{label}</dt>
        <dd>
          <div className="copper-note-meta">
            {items.map((tag) => {
              const tone = pillTone(tag);
              return (
                <span
                  key={tag}
                  className="copper-chip"
                  style={{ background: tone.bg, color: tone.fg }}
                >
                  {tag}
                </span>
              );
            })}
          </div>
          <input
            className="copper-tag-editor"
            defaultValue={items.join(", ")}
            aria-label="Edit tags"
            onBlur={(event) =>
              onChange(
                event.target.value
                  .split(",")
                  .map((part) => part.trim())
                  .filter(Boolean),
              )
            }
          />
        </dd>
      </div>
    );
  }

  if (typeof value === "boolean") {
    return (
      <div className="copper-property-row">
        <dt>{label}</dt>
        <dd>
          <input
            type="checkbox"
            checked={value}
            onChange={(event) => onChange(event.target.checked)}
          />
        </dd>
      </div>
    );
  }

  return (
    <div className="copper-property-row">
      <dt>{label}</dt>
      <dd>
        <SuggestField
          label={label}
          initial={value == null ? "" : String(value)}
          suggestions={suggestions}
          onCommit={(next) => {
            if (typeof value === "number") {
              const parsed = Number(next);
              onChange(Number.isFinite(parsed) ? parsed : next);
              return;
            }
            onChange(next);
          }}
        />
      </dd>
    </div>
  );
}

function dateInputValue(value: unknown) {
  const text = String(value ?? "");
  const match = text.match(/^\d{4}-\d{2}-\d{2}/);
  return match?.[0] ?? "";
}

/** Commits when the field loses focus or a suggestion is chosen. */
function SuggestField({
  label,
  initial,
  onCommit,
  suggestions,
}: {
  label: string;
  initial: string;
  onCommit: (value: string) => void;
  suggestions: readonly Suggestion[];
}) {
  const [value, setValue] = useState(initial);
  const committed = useRef(initial);
  function commit(next: string) {
    if (next === committed.current) return;
    committed.current = next;
    onCommit(next);
  }
  return (
    <SuggestInput
      aria-label={label}
      value={value}
      onValue={setValue}
      suggestions={suggestions}
      onPick={commit}
      onBlur={() => commit(value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      style={{ color: "inherit", font: "inherit" }}
    />
  );
}
