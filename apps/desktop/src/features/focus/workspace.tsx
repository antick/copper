import {
  CalendarDays,
  ChartNoAxesColumn,
  ChevronDown,
  Coffee,
  Headphones,
  History,
  Link2,
  ListOrdered,
  Maximize2,
  Minimize2,
  PanelLeft,
  Pause,
  Play,
  Settings,
  Square,
  Target,
  Timer,
} from "lucide-react";
import { useMemo, useState } from "react";
import { WorkspaceTopBar } from "@/components/shell/workspace-top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { useNoteList } from "@/features/search/queries";
import {
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
} from "@/features/settings/settings-controls";
import { useTaskIssues, useTaskProjects } from "@/features/tasks/queries";
import {
  breakMinutes,
  chosenPreset,
  type EndSound,
  endSounds,
  free,
  type Timer as Interval,
  modes,
  nextStep,
  type Progress,
  progress,
} from "../../../shared/focus";
import { FocusPlans } from "./plans";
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
import { playEnd } from "./sound";
import { Timeline } from "./timeline";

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
      <div>
        <Target size={15} />
        Daily goal <strong>{Math.round((total / (d.goal * 60)) * 100)}%</strong>
      </div>
      <progress aria-label="Daily goal" value={total} max={d.goal * 60} />
      <span>
        {duration(total)} of {duration(d.goal * 60)}
        {view === "Today" &&
          ` · ${today.length} ${today.length === 1 ? "session" : "sessions"}`}
      </span>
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
                className="copper-nav-item"
                data-selected={view === v}
                key={v}
                aria-pressed={view === v}
                onClick={() => open(v)}
              >
                <Icon size={16} strokeWidth={1.75} />
                {v}
              </button>
            );
          })}
          {view !== "Today" && goal}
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
        <div className="copper-scroll focus-scroll" data-view={view}>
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

  const issues = useTaskIssues(vaultId),
    projects = useTaskProjects(vaultId),
    notes = useNoteList(vaultId, "all", "");
  const [key, pick] = useState("");
  const targets = useMemo(() => {
    const titles = new Map(projects.data?.map((p) => [p.id, p.title]));
    return [
      ...(issues.data ?? []).map((i) => ({
        key: `issue:${i.id}`,
        label: `${i.id} · ${i.title}`,
        projectId: i.project ?? undefined,
        project: titles.get(i.project ?? "") ?? "Tasks",
      })),
      ...(notes.data ?? []).map((n) => ({
        key: `note:${n.path}`,
        label: n.path,
        project: "Notes",
      })),
    ];
  }, [issues.data, projects.data, notes.data]);
  const [label, name] = useState("");
  if (!f) return null;
  const { d, completed } = f,
    mode = t?.mode ?? d.preferredMode ?? "Pomodoro";
  const at =
    mode === "Pomodoro"
      ? progress(d, completed?.mode === "Pomodoro" ? completed : null)
      : null;
  const plan = t
    ? Boolean(t.step)
    : Boolean(completed?.step ?? chosenPreset(d));
  const following = completed && !t ? nextStep(d, completed) : null;
  const limit =
    t?.limit ??
    (mode === "Pomodoro"
      ? ((plan ? (following ?? at?.steps[0])?.minutes : undefined) ?? d.minutes)
      : mode === "Countdown"
        ? d.countdown
        : 0) * 60;
  const target =
    targets.find((x) => x.key === key) ??
    (label.trim()
      ? { ...free, label: label.trim(), key: `custom:${label.trim()}` }
      : free);
  return (
    <div className="focus-timer" data-quiet={quiet}>
      {!quiet && (
        <div className="focus-segment">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              disabled={!!t && m !== mode}
              aria-pressed={mode === m}
              onClick={() => {
                if (!t) f.save({ preferredMode: m });
              }}
            >
              {m}
            </button>
          ))}
        </div>
      )}
      <Dial
        t={t}
        limit={limit}
        mode={mode}
        round={d.round}
        plan={
          plan && at
            ? { ...at, index: Math.min(at.index, at.steps.length - 1) }
            : null
        }
      />
      {at ? <Timeline t={t} {...at} /> : null}
      {t ? (
        <strong className="focus-current">{t.label}</strong>
      ) : (
        <div className="focus-setup">
          <div className="focus-activity">
            <label className="focus-picker" title="Link an issue or note">
              <Link2 size={15} />
              <ChevronDown size={12} />
              <select
                aria-label="Link activity"
                value={key}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">Custom activity</option>
                {["Issues", "Notes"].map((group, i) => (
                  <optgroup key={group} label={group}>
                    {targets
                      .filter((x) => x.key.startsWith(i ? "note:" : "issue:"))
                      .map((x) => (
                        <option key={x.key} value={x.key}>
                          {x.label}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {key ? (
              <button
                type="button"
                title="Clear linked activity"
                onClick={() => pick("")}
              >
                {target.label}
              </button>
            ) : (
              <input
                aria-label="Activity"
                placeholder="What are you working on?"
                value={label}
                onChange={(e) => name(e.target.value)}
              />
            )}
          </div>
          {mode === "Pomodoro" && d.presets?.length ? (
            <label className="focus-picker focus-plan-picker">
              <ListOrdered size={15} />
              <span>{chosenPreset(d)?.name || "Pomodoro"}</span>
              <ChevronDown size={12} />
              <select
                aria-label="Plan"
                value={chosenPreset(d)?.id ?? ""}
                onChange={(e) =>
                  f.save({ preset: e.target.value || undefined })
                }
              >
                <option value="">Pomodoro</option>
                {d.presets.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name || "Plan without a name"}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {mode !== "Stopwatch" && !(mode === "Pomodoro" && plan) && (
            <Minutes field={mode === "Countdown" ? "countdown" : "minutes"} />
          )}
        </div>
      )}
      <div className="focus-actions">
        {t ? (
          <Tooltip content="Stop and save">
            <IconButton label="Stop session" onClick={f.stop}>
              <Square size={15} />
            </IconButton>
          </Tooltip>
        ) : (
          <span />
        )}
        <button
          type="button"
          className="focus-primary"
          onClick={() => {
            if (t) f.pause();
            // The dial shows the next step of the plan, so that one starts.
            else if (
              plan &&
              mode === "Pomodoro" &&
              completed?.step &&
              following
            )
              f.next(target.key === free.key ? undefined : target);
            else f.start(target, mode);
          }}
        >
          {t?.since ? <Pause size={16} /> : <Play size={16} />}
          {t ? (t.since ? "Pause" : "Resume") : "Start"}
        </button>
        <Tooltip
          content={
            quiet ? "Exit distraction-free view" : "Distraction-free view"
          }
        >
          <IconButton label="Toggle distraction-free view" onClick={toggle}>
            {quiet ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </IconButton>
        </Tooltip>
      </div>
      {completed && !t && (
        <div className="focus-row focus-complete" role="status">
          {completed.step && !following
            ? "Plan complete"
            : completed.break
              ? "Break complete"
              : f.saved
                ? "Session saved"
                : "Session complete"}
          {following && (completed.step || following.kind === "break") && (
            <button type="button" onClick={() => f.next()}>
              {following.kind === "break"
                ? `Take ${following.minutes} min break`
                : `Start ${following.minutes} min of focus`}
            </button>
          )}
          <button
            type="button"
            onClick={() => f.start(completed, completed.mode, completed.limit)}
          >
            {completed.step ? "Start plan again" : "Start next"}
          </button>
        </div>
      )}
      {!quiet && (
        <div className="focus-options">
          <label className="focus-picker">
            <Headphones size={15} />
            {f.sound === "Off" ? "Sound off" : f.sound}
            <ChevronDown size={13} />
            <select
              aria-label="Ambient sound"
              value={f.sound}
              onChange={(e) => f.setSound(e.target.value)}
            >
              {["Off", "Rain", "Brown noise", "Fireplace"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {mode === "Pomodoro" && plan ? (
            <button type="button" onClick={() => f.open("Settings")}>
              <ListOrdered size={15} />
              Edit plans
            </button>
          ) : null}
          {mode === "Pomodoro" && !plan && (
            <button type="button" onClick={() => f.open("Settings")}>
              <Coffee size={15} />
              {breakMinutes(
                d,
                t?.break || (completed?.mode === "Pomodoro" && !completed.break)
                  ? d.round
                  : d.round + 1,
              )}{" "}
              min break
            </button>
          )}
        </div>
      )}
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
    <label className="focus-minutes">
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
      <SettingsSection title="Timer">
        {(["minutes", "short", "long", "countdown", "goal"] as const).map(
          (field, i) => (
            <SettingsRow
              key={field}
              label={
                [
                  "Focus duration",
                  "Short break",
                  "Long break",
                  "Countdown",
                  "Daily goal",
                ][i]
              }
              description={
                field === "long" ? "After four Pomodoro sessions" : undefined
              }
              control={<Minutes field={field} />}
            />
          ),
        )}
      </SettingsSection>
      <FocusPlans />
      <SettingsSection title="Steps">
        {(["breaks", "focus"] as const).map((field) => {
          const label =
            field === "breaks"
              ? "Start breaks automatically"
              : "Start focus automatically";
          const automatic = f.d.automatic ?? { breaks: false, focus: false };
          return (
            <SettingsRow
              key={field}
              label={label}
              description={
                field === "breaks"
                  ? "A break starts when a focus step ends"
                  : "Focus starts when a break ends. Its time counts in your totals"
              }
              control={
                <SettingsSwitch
                  label={label}
                  checked={automatic[field]}
                  onCheckedChange={(checked) =>
                    f.save({ automatic: { ...automatic, [field]: checked } })
                  }
                />
              }
            />
          );
        })}
        {(["step", "plan"] as const).map((field) => {
          const label =
            field === "step" ? "Sound after a step" : "Sound after a plan";
          const sounds = f.d.endSounds ?? { step: "Off", plan: "Off" };
          return (
            <SettingsRow
              key={field}
              label={label}
              control={
                <span className="focus-sound">
                  <select
                    aria-label={label}
                    value={sounds[field]}
                    onChange={(e) =>
                      f.save({
                        endSounds: {
                          ...sounds,
                          [field]: e.target.value as EndSound,
                        },
                      })
                    }
                  >
                    {endSounds.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="copper-text-button"
                    aria-label={`Listen to ${label.toLowerCase()}`}
                    disabled={sounds[field] === "Off"}
                    onClick={() => playEnd(sounds[field])}
                  >
                    Listen
                  </button>
                </span>
              }
            />
          );
        })}
      </SettingsSection>
      <SettingsSection title="Integrations">
        {(["notify", "journal"] as const).map((field, i) => {
          const label = [
            "Desktop notifications",
            "Show focus summary in Journal",
          ][i];
          return (
            <SettingsRow
              key={field}
              label={label}
              description={
                [
                  "When a session or break ends",
                  "Show today’s totals above your entries",
                ][i]
              }
              control={
                <SettingsSwitch
                  label={label}
                  checked={f.d[field]}
                  onCheckedChange={(checked) => f.save({ [field]: checked })}
                />
              }
            />
          );
        })}
        <SettingsRow
          label="Global start and pause shortcut"
          description="Ctrl or Cmd + Alt + Shift + F · This device and Vault only"
          control={
            <SettingsSwitch
              label="Global start and pause shortcut"
              checked={f.shortcut}
              onCheckedChange={f.setShortcut}
            />
          }
        />
      </SettingsSection>
    </>
  );
}

function Dial({
  t,
  limit,
  mode,
  round,
  plan,
}: {
  t: Interval | null;
  limit: number;
  mode: Interval["mode"];
  round: number;
  plan: Progress | null;
}) {
  const n = useTime(t);
  return (
    <div
      className="focus-dial"
      style={{
        background: `conic-gradient(var(--accent) ${100 * (limit ? n / limit : (n % 3600) / 3600)}%,var(--border-subtle) 0)`,
      }}
    >
      <div>
        <span className="focus-phase">
          {plan
            ? `${plan.steps[plan.index].kind === "break" ? "Break" : "Focus"} · ${plan.index + 1} of ${plan.steps.length}`
            : t?.break
              ? "Break"
              : mode === "Pomodoro"
                ? `Focus · ${(round % 4) + 1} of 4`
                : mode}
        </span>
        <strong role="timer">{clock(limit, n)}</strong>
        {t && !t.since ? (
          <span>Paused</span>
        ) : mode === "Pomodoro" && !t?.break && !plan ? (
          <div className="focus-rounds" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <i key={i} data-filled={i <= round % 4} />
            ))}
          </div>
        ) : (
          <span>{t ? "Running" : "Ready"}</span>
        )}
      </div>
    </div>
  );
}
