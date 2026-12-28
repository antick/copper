import { Pause, PictureInPicture2, Play, Square, Timer } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import type { Target } from "../../../shared/focus";
import { clock, day, duration, sum, useFocus, useTime } from "./provider";
export function FocusLink({
  target,
  issue = false,
  estimate: own,
  onEstimate,
}: {
  target: Target;
  issue?: boolean;
  /** Minutes in the file of the issue. An older one is still in Focus. */
  estimate?: number;
  onEstimate?: (minutes: number | null) => void;
}) {
  const f = useFocus();
  const [invalid, setInvalid] = useState(false);
  if (!f) return null;
  const sessions = f.d.sessions.filter((e) => e.key === target.key);
  const seconds = sum(sessions),
    total = duration(seconds),
    minutes = own ?? f.d.estimates[target.key],
    estimate = minutes * 60;
  const label = f.d.timer ? "Show active timer" : "Start focus session";
  const action = (
    <Tooltip
      content={`${label} · ${f.d.timer?.mode ?? f.d.preferredMode ?? "Pomodoro"} · ${total}`}
    >
      <IconButton label={label} onClick={() => f.start(target)}>
        <Timer size={16} />
      </IconButton>
    </Tooltip>
  );
  if (!issue) return action;
  return (
    <div className="focus-row focus-link">
      {action}
      <span>
        {total} tracked · {sessions.length}{" "}
        {sessions.length === 1 ? "session" : "sessions"}
      </span>
      <label>
        Estimate{" "}
        <input
          type="number"
          placeholder="—"
          min={1}
          max={1440}
          key={minutes}
          defaultValue={minutes}
          onChange={() => setInvalid(false)}
          onBlur={(e) => {
            const n = e.target.valueAsNumber;
            if (!e.target.validity.valid) {
              e.target.value = String(minutes ?? "");
              setInvalid(true);
              return;
            }
            if ((n || undefined) === minutes) return;
            const estimates = { ...f.d.estimates };
            if (n && !onEstimate) estimates[target.key] = n;
            else delete estimates[target.key];
            if (target.key in f.d.estimates || !onEstimate)
              f.save({ estimates });
            onEstimate?.(n || null);
          }}
        />{" "}
        min
      </label>
      {invalid && (
        <span role="alert">Enter a whole number from 1 to 1440 minutes.</span>
      )}
      {estimate > 0 && (
        <>
          <progress aria-label="Estimate used" max={estimate} value={seconds} />
          <span>
            {duration(Math.abs(estimate - seconds))}{" "}
            {seconds > estimate ? "over" : "remaining"}
          </span>
        </>
      )}
    </div>
  );
}
export function FocusStatus() {
  const f = useFocus(),
    t = f?.d.timer ?? null;
  const n = useTime(t);
  if (!f) return null;
  if (!t)
    return f.completed ? (
      <button
        type="button"
        className="focus-link"
        onClick={() => f.open("Timer")}
      >
        {f.completed.break ? "Break complete" : "Session complete"}
      </button>
    ) : null;
  return (
    <div className="focus-row focus-link">
      <button type="button" onClick={() => f.open("Timer")}>
        <Timer size={14} /> {clock(t.limit, n)} ·{" "}
        <span>{t.break ? "Break" : t.label}</span>
      </button>
      <IconButton
        label={t.since ? "Pause timer" : "Resume timer"}
        onClick={f.pause}
      >
        {t.since ? <Pause size={14} /> : <Play size={14} />}
      </IconButton>
      <IconButton label="Stop and save" onClick={f.stop}>
        <Square size={13} />
      </IconButton>
      <IconButton label="Floating timer" onClick={f.mini}>
        <PictureInPicture2 size={15} />
      </IconButton>
    </div>
  );
}
export function JournalFocus() {
  const f = useFocus();
  if (!f?.d.journal) return null;
  const entries = f.d.sessions.filter((e) => day(e.at) === day(Date.now()));
  return (
    <details className="focus-link">
      <summary>
        Today’s focus · {duration(sum(entries))} · {entries.length} sessions
      </summary>
      {entries.map((e) => (
        <p key={e.id}>
          <span>{e.label}</span>
          {duration(e.seconds, true)}
        </p>
      ))}
      <button type="button" onClick={() => f.open("Today")}>
        View today
      </button>
    </details>
  );
}
