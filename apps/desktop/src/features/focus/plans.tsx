import { Copy, GripVertical, Plus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import {
  MAX_PRESETS,
  MAX_STEPS,
  type Preset,
  type Step,
} from "../../../shared/focus";
import { duration, useFocus } from "./provider";

const example = (): Preset => ({
  id: crypto.randomUUID(),
  name: "Deep work",
  steps: [
    { kind: "focus", minutes: 50 },
    { kind: "break", minutes: 10 },
    { kind: "focus", minutes: 50 },
    { kind: "break", minutes: 20 },
  ],
});

function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Plans of the user, with an editor for the steps of each. */
export function FocusPlans() {
  const f = useFocus();
  if (!f) return null;
  const presets = f.d.presets ?? [];
  const save = (next: Preset[]) => f.save({ presets: next });
  const running = f.d.timer?.step?.preset;
  return (
    <section className="focus-plans" aria-labelledby="focus-plans-title">
      <header>
        <h3 id="focus-plans-title">Plans</h3>
        <button
          type="button"
          className="focus-add"
          disabled={presets.length >= MAX_PRESETS}
          onClick={() => save([...presets, example()])}
        >
          <Plus size={14} /> New plan
        </button>
      </header>
      {presets.length ? null : (
        <p className="focus-empty">
          A plan is a row of focus and break steps with their own lengths. The
          Pomodoro stays available.
        </p>
      )}
      {presets.map((preset) => (
        <PlanEditor
          key={preset.id}
          preset={preset}
          running={running === preset.id}
          full={presets.length >= MAX_PRESETS}
          onChange={(next) =>
            save(presets.map((item) => (item.id === preset.id ? next : item)))
          }
          onDuplicate={() => {
            const at = presets.indexOf(preset);
            save([
              ...presets.slice(0, at + 1),
              {
                ...preset,
                id: crypto.randomUUID(),
                name: `${preset.name} copy`,
              },
              ...presets.slice(at + 1),
            ]);
          }}
          onDelete={() => {
            f.save({
              presets: presets.filter((item) => item.id !== preset.id),
              ...(f.d.preset === preset.id ? { preset: undefined } : {}),
            });
          }}
        />
      ))}
    </section>
  );
}

function PlanEditor({
  preset,
  running,
  full,
  onChange,
  onDuplicate,
  onDelete,
}: {
  preset: Preset;
  running: boolean;
  full: boolean;
  onChange: (next: Preset) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { steps } = preset;
  const [dragged, setDragged] = useState<number>();
  const [over, setOver] = useState<number>();
  const list = useRef<HTMLOListElement>(null);
  const name = preset.name.trim() || "Plan without a name";
  const setSteps = (next: Step[]) => onChange({ ...preset, steps: next });
  const change = (at: number, step: Partial<Step>) =>
    setSteps(
      steps.map((item, index) => (index === at ? { ...item, ...step } : item)),
    );
  const focusMinutes = steps
    .filter(({ kind }) => kind === "focus")
    .reduce((sum, { minutes }) => sum + minutes, 0);
  const allMinutes = steps.reduce((sum, { minutes }) => sum + minutes, 0);

  return (
    <fieldset className="focus-plan" aria-label={name}>
      <div className="focus-plan-head">
        <input
          aria-label="Plan name"
          defaultValue={preset.name}
          maxLength={60}
          onBlur={(e) => {
            const next = e.target.value.trim();
            if (next && next !== preset.name)
              onChange({ ...preset, name: next });
            else e.target.value = preset.name;
          }}
        />
        <span>
          {duration(allMinutes * 60)}, {duration(focusMinutes * 60)} of focus
        </span>
        <IconButton
          label={`Duplicate ${name}`}
          disabled={full}
          onClick={onDuplicate}
        >
          <Copy size={14} />
        </IconButton>
        <IconButton label={`Delete ${name}`} onClick={onDelete}>
          <Trash2 size={14} />
        </IconButton>
      </div>
      <ol ref={list}>
        {steps.map((step, at) => {
          const label = `Step ${at + 1}`;
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: a step is its place
              key={`${at}:${step.minutes}`}
              data-over={over === at || undefined}
              data-kind={step.kind}
              onDragOver={(event) => {
                if (dragged === undefined) return;
                event.preventDefault();
                setOver(at);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged !== undefined && dragged !== at)
                  setSteps(moved(steps, dragged, at));
                setDragged(undefined);
                setOver(undefined);
              }}
            >
              <button
                type="button"
                className="focus-step-grip"
                draggable
                aria-label={`Move step ${at + 1}, press Alt and an arrow key`}
                onDragStart={() => setDragged(at)}
                onDragEnd={() => {
                  setDragged(undefined);
                  setOver(undefined);
                }}
                onKeyDown={(event) => {
                  const by =
                    event.key === "ArrowUp"
                      ? -1
                      : event.key === "ArrowDown"
                        ? 1
                        : 0;
                  const to = at + by;
                  if (!event.altKey || !by || !steps[to]) return;
                  event.preventDefault();
                  setSteps(moved(steps, at, to));
                  // The focus goes with the step.
                  window.setTimeout(() =>
                    list.current
                      ?.querySelectorAll<HTMLElement>(".focus-step-grip")
                      [to]?.focus(),
                  );
                }}
              >
                <GripVertical size={14} />
              </button>
              <select
                aria-label={`${label} kind`}
                value={step.kind}
                onChange={(e) =>
                  change(at, { kind: e.target.value as Step["kind"] })
                }
              >
                <option value="focus">Focus</option>
                <option value="break">Break</option>
              </select>
              <label className="focus-minutes">
                <input
                  type="number"
                  aria-label={`${label} minutes`}
                  defaultValue={step.minutes}
                  min={1}
                  max={1440}
                  required
                  onBlur={(e) => {
                    const minutes = e.target.valueAsNumber;
                    if (!e.target.validity.valid)
                      e.target.value = String(step.minutes);
                    else if (minutes !== step.minutes) change(at, { minutes });
                  }}
                />{" "}
                min
              </label>
              <IconButton
                label={`Remove step ${at + 1}`}
                disabled={steps.length === 1}
                onClick={() =>
                  setSteps(steps.filter((_, index) => index !== at))
                }
              >
                <X size={14} />
              </IconButton>
            </li>
          );
        })}
      </ol>
      <div className="focus-plan-add">
        {(["focus", "break"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            disabled={steps.length >= MAX_STEPS}
            onClick={() =>
              setSteps([
                ...steps,
                { kind, minutes: kind === "focus" ? 50 : 10 },
              ])
            }
          >
            <Plus size={13} /> {kind === "focus" ? "Focus" : "Break"}
          </button>
        ))}
        {running ? <span>The running step keeps its length.</span> : null}
      </div>
    </fieldset>
  );
}
