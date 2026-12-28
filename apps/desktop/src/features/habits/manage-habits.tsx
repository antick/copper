import {
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { type FormEvent, type KeyboardEvent, useId, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { SortList } from "@/components/ui/sort-list";
import { Tooltip } from "@/components/ui/tooltip";
import { dateOfDay, monthOf, moveMonth } from "@/features/calendar/items";
import { type Habits, useHabits } from "@/features/habits/use-habits";
import {
  SettingsButton,
  SettingsNumberField,
  SettingsSelect,
} from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { moveDay } from "../../../shared/calendar";
import {
  addHabit,
  checkHabit,
  type Habit,
  type HabitRule,
  isRule,
  LONGEST_GAP,
  orderHabits,
  removeHabit,
  ruleLabel,
  updateHabit,
} from "../../../shared/habits";

/** Adds, changes, orders, archives and deletes habits. */
export function ManageHabits({
  vaultId,
  today,
  onClose,
  onReturnFocus,
}: {
  vaultId: string;
  today: string;
  onClose: () => void;
  onReturnFocus?: () => void;
}) {
  const { habits, change } = useHabits(vaultId);
  const [open, setOpen] = useState<string | null>(habits.length ? null : "new");
  const active = habits.filter(({ archived }) => !archived);
  const archived = habits.filter((habit) => habit.archived);

  function remove(habit: Habit) {
    const { length } = habit.done;
    const days = length
      ? ` and its ${length} ${length === 1 ? "day" : "days"}`
      : "";
    if (window.confirm(`Delete “${habit.name}”${days}? This can’t be undone.`))
      void change((data) => removeHabit(data, habit.id));
  }
  const actions = (habit: Habit) => (
    <>
      <span className="copper-habit-text">
        <span>{habit.name}</span>
        <small>{ruleLabel(habit.rule)}</small>
      </span>
      {habit.archived ? null : (
        <Tooltip content="Change">
          <IconButton
            label={`Change ${habit.name}`}
            aria-expanded={open === habit.id}
            onClick={() => setOpen(open === habit.id ? null : habit.id)}
          >
            <Pencil size={14} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
      )}
      <Tooltip content={habit.archived ? "Use again" : "Archive"}>
        <IconButton
          label={`${habit.archived ? "Use" : "Archive"} ${habit.name}${habit.archived ? " again" : ""}`}
          onClick={() =>
            void change((data) =>
              updateHabit(data, habit.id, { archived: !habit.archived }),
            )
          }
        >
          {habit.archived ? (
            <ArchiveRestore size={14} strokeWidth={1.75} />
          ) : (
            <Archive size={14} strokeWidth={1.75} />
          )}
        </IconButton>
      </Tooltip>
      <Tooltip content="Delete…">
        <IconButton
          label={`Delete ${habit.name}`}
          onClick={() => remove(habit)}
        >
          <Trash2 size={14} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>
    </>
  );
  const opened = active.find(({ id }) => id === open);
  return (
    <SettingsDialog
      title="Manage habits"
      description="Habits are kept in a file of your Vault. An archived habit leaves Today and keeps its days."
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      onReturnFocus={onReturnFocus}
    >
      <div className="copper-habits-dialog">
        {active.length ? (
          <SortList
            label="Habits"
            items={active}
            onOrder={(ids) => void change((data) => orderHabits(data, ids))}
          >
            {actions}
          </SortList>
        ) : null}
        {opened ? (
          <section aria-label={`Change ${opened.name}`} key={opened.id}>
            <HabitForm
              habit={opened}
              onCancel={() => setOpen(null)}
              onSave={async (name, rule) => {
                if (
                  await change((data) =>
                    updateHabit(data, opened.id, { name, rule }),
                  )
                )
                  setOpen(null);
              }}
            />
            <EarlierDays habit={opened} today={today} change={change} />
          </section>
        ) : null}
        {open === "new" ? (
          <section aria-label="New habit">
            <HabitForm
              onCancel={active.length ? () => setOpen(null) : undefined}
              onSave={async (name, rule) => {
                if (
                  await change((data) =>
                    addHabit(data, crypto.randomUUID(), name, rule),
                  )
                )
                  setOpen(null);
              }}
            />
          </section>
        ) : (
          <SettingsButton onClick={() => setOpen("new")}>
            <Plus size={14} strokeWidth={1.75} aria-hidden /> Add a habit
          </SettingsButton>
        )}
        {archived.length ? (
          <section aria-label="Archived habits">
            <h3>Archived</h3>
            <ul>
              {archived.map((habit) => (
                <li key={habit.id}>{actions(habit)}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </SettingsDialog>
  );
}

const KINDS: Record<HabitRule["kind"], string> = {
  daily: "Every day",
  weekdays: "On chosen weekdays",
  weekly: "A number of times a week",
  every: "Every few days",
};
const WEEKDAYS = Array.from({ length: 7 }, (_, day) =>
  // The first of August 2027 is a Sunday.
  new Date(2027, 7, 1 + day).toLocaleDateString(undefined, {
    weekday: "short",
  }),
);

function HabitForm({
  habit,
  onSave,
  onCancel,
}: {
  habit?: Habit;
  onSave: (name: string, rule: HabitRule) => Promise<void>;
  onCancel?: () => void;
}) {
  const id = useId();
  const rule = habit?.rule;
  const [name, setName] = useState(habit?.name ?? "");
  const [kind, setKind] = useState<HabitRule["kind"]>(rule?.kind ?? "daily");
  const [days, setDays] = useState<readonly number[]>(
    rule?.kind === "weekdays" ? rule.days : [1, 2, 3, 4, 5],
  );
  const [times, setTimes] = useState(
    String(rule?.kind === "weekly" ? rule.times : 3),
  );
  const [gap, setGap] = useState(
    String(rule?.kind === "every" ? rule.days : 2),
  );
  const [busy, setBusy] = useState(false);
  const next: HabitRule =
    kind === "daily"
      ? { kind }
      : kind === "weekdays"
        ? { kind, days: [...days].sort() }
        : kind === "weekly"
          ? { kind, times: Number(times) }
          : { kind, days: Number(gap) };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onSave(name.trim(), next);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="copper-habit-form"
      onSubmit={(event) => void submit(event)}
    >
      <label htmlFor={`${id}-name`}>Name</label>
      <input
        id={`${id}-name`}
        className="copper-settings-text"
        autoFocus
        value={name}
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
      />
      <label htmlFor={`${id}-kind`}>How often</label>
      <SettingsSelect
        id={`${id}-kind`}
        value={kind}
        onChange={(event) => setKind(event.target.value as HabitRule["kind"])}
      >
        {Object.entries(KINDS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SettingsSelect>
      {kind === "weekdays" ? (
        <fieldset>
          <legend>Weekdays</legend>
          {WEEKDAYS.map((label, day) => (
            <label key={label}>
              <input
                type="checkbox"
                checked={days.includes(day)}
                onChange={(event) =>
                  setDays(
                    event.target.checked
                      ? [...days, day]
                      : days.filter((one) => one !== day),
                  )
                }
              />
              {label}
            </label>
          ))}
        </fieldset>
      ) : null}
      {kind === "weekly" ? (
        <>
          <label htmlFor={`${id}-times`}>Times a week</label>
          <SettingsNumberField
            id={`${id}-times`}
            min={1}
            max={7}
            value={times}
            onChange={(event) => setTimes(event.target.value)}
          />
        </>
      ) : null}
      {kind === "every" ? (
        <>
          <label htmlFor={`${id}-gap`}>Every how many days</label>
          <SettingsNumberField
            id={`${id}-gap`}
            min={1}
            max={LONGEST_GAP}
            value={gap}
            onChange={(event) => setGap(event.target.value)}
          />
        </>
      ) : null}
      <footer>
        {onCancel ? (
          <button
            type="button"
            className="copper-text-button"
            onClick={onCancel}
          >
            Cancel
          </button>
        ) : null}
        <SettingsButton
          type="submit"
          disabled={busy || !name.trim() || !isRule(next)}
        >
          {habit ? "Save" : "Add"}
        </SettingsButton>
      </footer>
    </form>
  );
}

const ARROWS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

/** A month of days to mark or clear, for days that were forgotten. */
function EarlierDays({
  habit,
  today,
  change,
}: {
  habit: Habit;
  today: string;
  change: Habits["change"];
}) {
  /** The day that Tab reaches. */
  const [at, setAt] = useState(today);
  const grid = useId();
  const days = monthOf(at);
  const month = at.slice(0, 7);
  const step = (by: number) => {
    const next = moveMonth(at, by);
    setAt(next > today ? today : next);
  };
  function onKeyDown(event: KeyboardEvent) {
    const by = ARROWS[event.key];
    if (!by) return;
    event.preventDefault();
    const next = moveDay(at, by);
    if (next > today) return;
    setAt(next);
    requestAnimationFrame(() =>
      document
        .getElementById(grid)
        ?.querySelector<HTMLElement>(`[data-day="${next}"]`)
        ?.focus(),
    );
  }
  return (
    <div className="copper-habit-month">
      <div>
        <strong aria-live="polite">
          {dateOfDay(at).toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })}
        </strong>
        <IconButton label="Previous month" onClick={() => step(-1)}>
          <ChevronLeft size={16} />
        </IconButton>
        <IconButton
          label="Next month"
          disabled={month >= today.slice(0, 7)}
          onClick={() => step(1)}
        >
          <ChevronRight size={16} />
        </IconButton>
      </div>
      <div id={grid} className="copper-habit-grid" onKeyDown={onKeyDown}>
        {WEEKDAYS.map((label) => (
          <span key={label} aria-hidden>
            {label}
          </span>
        ))}
        {days.map((day) => {
          const done = habit.done.includes(day);
          return day.slice(0, 7) === month ? (
            <button
              key={day}
              type="button"
              data-day={day}
              data-today={day === today || undefined}
              tabIndex={day === at ? 0 : -1}
              disabled={day > today}
              aria-pressed={done}
              aria-label={dateOfDay(day).toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
              onClick={() => {
                setAt(day);
                void change((data) => checkHabit(data, habit.id, day, !done));
              }}
            >
              {Number(day.slice(8))}
            </button>
          ) : (
            <span key={day} />
          );
        })}
      </div>
    </div>
  );
}
