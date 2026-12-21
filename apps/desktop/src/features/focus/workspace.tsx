import {
  CalendarDays,
  ChartNoAxesColumn,
  Headphones,
  History,
  Maximize2,
  Minimize2,
  PanelLeft,
  Pause,
  Play,
  Settings,
  Square,
  Timer,
} from "lucide-react";
import { useState } from "react";
import { WorkspaceTopBar } from "@/components/shell/workspace-top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { useNoteList } from "@/features/search/queries";
import { useTaskIssues, useTaskProjects } from "@/features/tasks/queries";
import { free, type Timer as Interval, modes } from "../../../shared/focus";
import {
  clock,
  day,
  duration,
  sum,
  useFocus,
  useTime,
  views,
} from "./provider";
import { Insights, Log } from "./reports";

const icons = [Timer, CalendarDays, ChartNoAxesColumn, History, Settings];
export function FocusWorkspace({
  vaultId,
  collapsed,
  toggle,
}: {
  vaultId: string;
  collapsed: boolean;
  toggle: () => void;
}) {
  const f = useFocus();
  const [quiet, hide] = useState(false);
  if (!f) return <p role="status">Opening Focus…</p>;
  const { d, view, open } = f;
  const today = d.sessions.filter((e) => day(e.at) === day(Date.now()));
  const total = sum(today);
  const goal = (
    <div className="focus-goal">
      Daily goal
      <progress value={total} max={d.goal * 60} />
      {duration(total)} / {duration(d.goal * 60)}
    </div>
  );
  const hidden = collapsed || quiet;
  return (
    <section className="focus-space" aria-label="Focus workspace">
      {!hidden && (
        <aside>
          <div className="copper-header-row" data-copper-drag-region>
            <strong>Focus</strong>
            <Tooltip content="Hide left sidebar">
              <IconButton label="Hide left sidebar" onClick={toggle}>
                <PanelLeft size={16} />
              </IconButton>
            </Tooltip>
          </div>
          {views.map((v, i) => {
            const Icon = icons[i];
            return (
              <button
                type="button"
                key={v}
                aria-pressed={view === v}
                onClick={() => open(v)}
              >
                <Icon size={16} />
                {v}
              </button>
            );
          })}
          {goal}
        </aside>
      )}
      <div className="focus-main">
        <WorkspaceTopBar
          title={view}
          firstVisible={hidden}
          onRestoreSidebar={
            hidden
              ? () => {
                  hide(false);
                  if (collapsed) toggle();
                }
              : undefined
          }
        />
        <div className="copper-scroll focus-scroll">
          <article>
            {view === "Timer" ? (
              <TimerView
                vaultId={vaultId}
                quiet={quiet}
                toggle={() => hide(!quiet)}
              />
            ) : (
              <>
                <h1>{view}</h1>
                {view === "Settings" ? (
                  <Preferences />
                ) : view === "Insights" ? (
                  <Insights entries={d.sessions} />
                ) : (
                  <>
                    {view === "Today" && goal}
                    <Log key={view} today={view === "Today"} />
                  </>
                )}
              </>
            )}
          </article>
        </div>
      </div>
    </section>
  );
}
function TimerView({
  vaultId,
  quiet,
  toggle,
}: {
  vaultId: string;
  quiet: boolean;
  toggle: () => void;
}) {
  const f = useFocus();
  const t = f?.d.timer ?? null;
  const n = useTime(t);
  const [choice, choose] = useState<Interval["mode"]>("Pomodoro");
  const issues = useTaskIssues(vaultId),
    projects = useTaskProjects(vaultId),
    notes = useNoteList(vaultId, "all", "");
  const [key, pick] = useState("");
  const targets = [
    ...(issues.data ?? []).map((i) => ({
      key: `issue:${i.id}`,
      label: `${i.id} · ${i.title}`,
      project: projects.data?.find((p) => p.id === i.project)?.title ?? "Tasks",
    })),
    ...(notes.data ?? []).map((n) => ({
      key: `note:${n.path}`,
      label: n.path,
      project: "Notes",
    })),
  ];
  const [label, name] = useState("");
  if (!f) return null;
  const { d, completed } = f,
    mode = t?.mode ?? choice;
  const limit =
    t?.limit ??
    (mode === "Pomodoro" ? d.minutes : mode === "Countdown" ? d.countdown : 0) *
      60;
  const target =
    targets.find((x) => x.key === key) ??
    (label.trim()
      ? { ...free, label: label.trim(), key: `custom:${label.trim()}` }
      : free);
  return (
    <div className="focus-timer">
      {!quiet && (
        <div className="focus-segment">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              disabled={!!t && m !== mode}
              aria-pressed={mode === m}
              onClick={() => choose(m)}
            >
              {m}
            </button>
          ))}
        </div>
      )}
      <div
        className="focus-dial"
        style={{
          background: `conic-gradient(var(--accent) ${100 * (limit ? n / limit : (n % 3600) / 3600)}%,var(--border-subtle) 0)`,
        }}
      >
        <div>
          <span>
            {t?.break
              ? "Break"
              : mode === "Pomodoro"
                ? `Focus · ${(d.round % 4) + 1} of 4`
                : mode}
          </span>
          <strong role="timer">{clock(limit ? limit - n : n)}</strong>
          <span>
            {t && !t.since
              ? "Paused"
              : mode === "Pomodoro"
                ? Array.from({ length: 4 }, (_, i) =>
                    i < d.round % 4 ? "●" : "○",
                  ).join("　")
                : t
                  ? "Running"
                  : "Ready"}
          </span>
        </div>
      </div>
      {t ? (
        <strong>{t.label}</strong>
      ) : (
        <div className="focus-row">
          <select
            aria-label="Link activity"
            value={key}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">Custom activity</option>
            {targets.map((x) => (
              <option key={x.key} value={x.key}>
                {x.label}
              </option>
            ))}
          </select>
          {!key && (
            <input
              aria-label="Activity"
              placeholder="What are you working on?"
              value={label}
              onChange={(e) => name(e.target.value)}
            />
          )}
          {mode !== "Stopwatch" && (
            <Minutes field={mode === "Countdown" ? "countdown" : "minutes"} />
          )}
        </div>
      )}
      <div className="focus-row">
        <button
          type="button"
          className="focus-primary"
          onClick={() => (t ? f.pause() : f.start(target, mode))}
        >
          {t?.since ? <Pause size={16} /> : <Play size={16} />}
          {t ? (t.since ? "Pause" : "Resume") : "Start"}
        </button>
        {t && (
          <IconButton label="Stop session" onClick={f.stop}>
            <Square size={16} />
          </IconButton>
        )}
        <IconButton label="Toggle distraction-free view" onClick={toggle}>
          {quiet ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </IconButton>
      </div>
      {completed && !t && (
        <div className="focus-row" role="status">
          {completed.break ? "Break complete" : "Session saved"}
          {!completed.break && completed.mode === "Pomodoro" && (
            <button type="button" onClick={f.rest}>
              Take {d.round > 0 && d.round % 4 === 0 ? d.long : d.short} min
              break
            </button>
          )}
          <button
            type="button"
            onClick={() => f.start(completed, completed.mode)}
          >
            Start next
          </button>
        </div>
      )}
      <div className="focus-row">
        <Headphones size={15} />
        <select
          aria-label="Ambient sound"
          value={f.sound}
          onChange={(e) => f.setSound(e.target.value)}
        >
          {["Off", "Rain", "Brown noise", "Fireplace"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>{" "}
        <button type="button" onClick={() => f.open("Settings")}>
          {d.short} min break
        </button>
      </div>
    </div>
  );
}
function Minutes({
  field,
}: {
  field: "minutes" | "short" | "long" | "goal" | "countdown";
}) {
  const f = useFocus();
  if (!f) return null;
  return (
    <label>
      <input
        key={field}
        type="number"
        aria-label={`${field} minutes`}
        defaultValue={f.d[field]}
        min={1}
        max={1440}
        required
        onBlur={(e) => {
          if (e.target.validity.valid)
            f.save({ [field]: e.target.valueAsNumber });
          else e.target.value = String(f.d[field]);
        }}
      />{" "}
      min
    </label>
  );
}
function Preferences() {
  const f = useFocus();
  if (!f) return null;
  return (
    <>
      {(["minutes", "short", "long", "countdown", "goal"] as const).map(
        (field, i) => (
          <div className="focus-line" key={field}>
            {
              [
                "Focus duration",
                "Short break",
                "Long break after four rounds",
                "Countdown",
                "Daily goal",
              ][i]
            }
            <Minutes field={field} />
          </div>
        ),
      )}
      {(["notify", "journal", "shortcut"] as const).map((field, i) => (
        <label className="focus-line" key={field}>
          {
            [
              "Desktop notifications",
              "Show focus summary in Journal",
              "Global start / pause · Ctrl or Cmd + Alt + Shift + F",
            ][i]
          }
          <input
            type="checkbox"
            checked={f.d[field]}
            onChange={(e) => f.save({ [field]: e.target.checked })}
          />
        </label>
      ))}
    </>
  );
}
