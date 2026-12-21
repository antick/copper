import { CalendarDays, Clock3, Pencil, Play, Plus, Search } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { begin, type Entry, free } from "../../../shared/focus";
import { day, duration, sum, useFocus } from "./provider";

function dateInput(at: number) {
  const date = new Date(at);
  return new Date(at - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function Log({ today }: { today: boolean }) {
  const f = useFocus();
  const [search, find] = useState("");
  const [edit, set] = useState<{
    entry: Entry;
    plan: boolean;
    add: boolean;
  } | null>(null);
  if (!f) return null;
  const { d, save, open } = f;
  function rows(plan: boolean) {
    const field = plan ? "plans" : "sessions";
    const list = d[field]
      .filter(
        (e) =>
          (plan || !today || day(e.at) === day(Date.now())) &&
          e.label.toLowerCase().includes(search.toLowerCase()),
      )
      .sort((a, b) => (plan ? a.at - b.at : b.at - a.at));
    return list.length ? (
      list.map((e) => (
        <div className="focus-line" key={e.id}>
          <div>
            {e.label}
            <small>
              {new Date(e.at).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              · {e.project}
            </small>
          </div>
          <span>{duration(e.seconds)}</span>
          {plan && (
            <IconButton
              label="Start time block"
              disabled={!!d.timer}
              onClick={() => {
                const next = begin(
                  d,
                  e,
                  "Countdown",
                  Date.now(),
                  false,
                  e.seconds,
                );
                save({
                  timer: next.timer,
                  plans: d.plans.filter((p) => p.id !== e.id),
                });
                open("Timer");
              }}
            >
              <Play size={15} />
            </IconButton>
          )}
          <IconButton
            label="Edit entry"
            onClick={() => set({ entry: e, plan, add: false })}
          >
            <Pencil size={14} />
          </IconButton>
        </div>
      ))
    ) : (
      <div className="focus-empty">
        {plan ? <CalendarDays size={18} /> : <Clock3 size={18} />}
        {plan
          ? "No time blocks planned."
          : search
            ? "No matching sessions."
            : "No sessions recorded yet."}
      </div>
    );
  }
  return (
    <>
      <div className="focus-toolbar">
        {today ? (
          <span>
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </span>
        ) : (
          <label>
            <Search size={15} />
            <input
              type="search"
              placeholder="Search sessions"
              aria-label="Search sessions"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
        )}
        <button
          className="focus-add"
          aria-label={today ? "+ Time block" : "+ Add time"}
          type="button"
          onClick={() =>
            set({
              plan: today,
              add: true,
              entry: {
                id: crypto.randomUUID(),
                ...free,
                label: "",
                at: Date.now(),
                seconds: 1500,
              },
            })
          }
        >
          <Plus size={15} />
          {today ? "Time block" : "Add time"}
        </button>
      </div>
      {edit && (
        <form
          key={edit.entry.id}
          className="focus-form"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const field = edit.plan ? "plans" : "sessions";
            const label = String(form.get("label")).trim();
            if (!label) return;
            const e = {
              ...edit.entry,
              label,
              at:
                form.get("date") === dateInput(edit.entry.at)
                  ? edit.entry.at
                  : new Date(String(form.get("date"))).getTime(),
              seconds: Math.round(Number(form.get("minutes")) * 60),
            };
            save({
              [field]: edit.add
                ? [e, ...d[field]]
                : d[field].map((old) => (old.id === edit.entry.id ? e : old)),
            });
            set(null);
          }}
        >
          <label>
            Activity
            <input
              required
              name="label"
              placeholder={
                edit.plan ? "What are you planning?" : "What did you work on?"
              }
              aria-label="Activity"
              defaultValue={edit.entry.label}
            />
          </label>
          <label>
            Start time
            <input
              required
              type="datetime-local"
              min="1970-01-02T00:00"
              max="9999-12-31T23:59"
              aria-label="Start"
              name="date"
              defaultValue={dateInput(edit.entry.at)}
            />
          </label>
          <label>
            Duration (min)
            <input
              required
              type="number"
              name="minutes"
              min={edit.plan ? 1 : 0.01}
              step={edit.plan ? 1 : "any"}
              max={edit.plan ? 1440 : undefined}
              defaultValue={edit.entry.seconds / 60}
            />
          </label>
          <div className="focus-form-actions">
            <button className="focus-primary" type="submit">
              Save
            </button>
            <button type="button" onClick={() => set(null)}>
              Cancel
            </button>
            {!edit.add && (
              <button
                type="button"
                onClick={() => {
                  const field = edit.plan ? "plans" : "sessions";
                  save({
                    [field]: d[field].filter((e) => e.id !== edit.entry.id),
                  });
                  set(null);
                }}
              >
                Remove
              </button>
            )}
          </div>
        </form>
      )}
      {today && (
        <>
          <h3>Planned</h3>
          {rows(true)}
        </>
      )}
      <h3>Completed</h3>
      {rows(false)}
    </>
  );
}
export function Insights({ entries }: { entries: Entry[] }) {
  const totals = new Map<string, number>();
  for (const e of entries)
    totals.set(day(e.at), (totals.get(day(e.at)) ?? 0) + e.seconds);
  const days = Array.from({ length: 182 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - 181 + i);
    return { date, value: totals.get(day(date.getTime())) ?? 0 };
  });
  const week = days.slice(-7),
    total = sum(week.map((x) => ({ seconds: x.value })));
  const peak = Math.max(1, ...days.map((x) => x.value));
  let streak = 0;
  const start = new Date();
  if (!totals.has(day(start.getTime()))) start.setDate(start.getDate() - 1);
  while (totals.get(day(start.getTime()))) {
    streak++;
    start.setDate(start.getDate() - 1);
  }
  const projects = new Map<
      string,
      { name: string; seconds: number; at: number }
    >(),
    hours = new Map<number, number>();
  for (const e of entries) {
    if (!week.some((x) => x.date.toDateString() === day(e.at))) continue;
    const group = e.projectId
      ? `project:${e.projectId}`
      : e.key.startsWith("issue:")
        ? `legacy:${e.project}`
        : e.key.startsWith("note:")
          ? "notes"
          : "personal";
    const prev = projects.get(group);
    projects.set(group, {
      name: prev && prev.at > e.at ? prev.name : e.project,
      seconds: (prev?.seconds ?? 0) + e.seconds,
      at: Math.max(prev?.at ?? 0, e.at),
    });
    const h = new Date(e.at).getHours();
    hours.set(h, (hours.get(h) ?? 0) + e.seconds);
  }
  const labels = new Map<string, number>();
  for (const { name } of projects.values())
    labels.set(name, (labels.get(name) ?? 0) + 1);
  function projectLabel(group: string, name: string) {
    if (labels.get(name) === 1) return name;
    if (group.startsWith("project:")) return `${name} · ${group.slice(8)}`;
    if (group === "notes") return `${name} · Documents`;
    if (group === "personal") return `${name} · Personal activity`;
    return `${name} · Unlinked tasks`;
  }
  const best = [...hours].sort((a, b) => b[1] - a[1])[0]?.[0];
  return (
    <>
      <p>Last 7 days</p>
      <div className="focus-stats">
        {[
          ["Focus time", duration(total)],
          ["Daily average", duration(total / 7)],
          ["Current streak", streak === 1 ? "1 day" : `${streak} days`],
        ].map(([label, value]) => (
          <div key={label}>
            {label}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="focus-bars">
        {week.map(({ date, value }) => (
          <div key={date.toDateString()}>
            <small>{value ? duration(value) : "–"}</small>
            <i
              style={{
                height: Math.max(
                  2,
                  (110 * value) / Math.max(1, ...week.map((x) => x.value)),
                ),
              }}
            />
            {date.toLocaleDateString(undefined, { weekday: "short" })}
          </div>
        ))}
      </div>
      <h3>
        Consistency <small>Last 26 weeks</small>
      </h3>
      <div className="focus-heat">
        {days.map(({ date, value }) => (
          <i
            key={date.toDateString()}
            title={`${date.toDateString()} · ${duration(value)}`}
            style={{ opacity: value ? 0.25 + (0.75 * value) / peak : 0.09 }}
          />
        ))}
      </div>
      <h3>By project</h3>
      {[...projects].map(([group, { name, seconds: n }]) => {
        const project = projectLabel(group, name);
        return (
          <div className="focus-line" key={group}>
            <div>{project}</div>
            <progress aria-label={project} value={n} max={total || 1} />
            <span>{duration(n)}</span>
          </div>
        );
      })}
      {best !== undefined ? (
        <p>Most focused start hour · {best}:00</p>
      ) : (
        <p>Complete a session to see project totals.</p>
      )}
    </>
  );
}
