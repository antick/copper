export const modes = ["Pomodoro", "Stopwatch", "Countdown"] as const;
export type Target = {
  key: string;
  label: string;
  project: string;
  projectId?: string;
};
export type Step = { kind: "focus" | "break"; minutes: number };
/** A named row of focus and break steps. */
export type Preset = { id: string; name: string; steps: Step[] };
export const MAX_STEPS = 24;
export const MAX_PRESETS = 30;
export const endSounds = ["Off", "Bell", "Chime", "Wood"] as const;
export type EndSound = (typeof endSounds)[number];
export type Entry = Target & { id: string; at: number; seconds: number };
export type Timer = Entry & {
  since: number | null;
  limit: number;
  mode: (typeof modes)[number];
  break: boolean;
  /** Step of a plan. A Pomodoro has none. */
  step?: { preset: string; index: number };
};
export type FocusData = {
  preferredMode?: Timer["mode"];
  sessions: Entry[];
  plans: Entry[];
  timer: Timer | null;
  round: number;
  minutes: number;
  short: number;
  long: number;
  goal: number;
  countdown: number;
  estimates: Record<string, number>;
  journal: boolean;
  notify: boolean;
  /** Plans of the user. Files from before them have none. */
  presets?: Preset[];
  /** Id of the plan to run. Without one it is the Pomodoro. */
  preset?: string;
  /** Steps that start without a click. */
  automatic?: { breaks: boolean; focus: boolean };
  /** Sounds after a step and after the last one of a plan. */
  endSounds?: { step: EndSound; plan: EndSound };
};
export const initial: FocusData = {
  sessions: [],
  plans: [],
  timer: null,
  round: 0,
  minutes: 25,
  short: 5,
  long: 15,
  countdown: 30,
  goal: 240,
  estimates: {},
  journal: false,
  notify: true,
};
export const free = {
  key: "free",
  label: "Focus session",
  project: "Personal",
};
function positive(n: number) {
  return Number.isSafeInteger(n) && n > 0 && n <= 1440;
}
function entry(e: Entry) {
  return (
    e &&
    [e.key, e.label, e.project].every((s) => typeof s === "string") &&
    (e.projectId === undefined || typeof e.projectId === "string") &&
    (e.id === undefined || (typeof e.id === "string" && e.id.length > 0)) &&
    Number.isSafeInteger(e.at) &&
    e.at > 0 &&
    e.at < 8640000000000000 &&
    Number.isFinite(e.seconds) &&
    e.seconds >= 0
  );
}
const step = (s: Step) =>
  s && (s.kind === "focus" || s.kind === "break") && positive(s.minutes);
function preset(p: Preset) {
  return (
    p &&
    typeof p.id === "string" &&
    p.id.length > 0 &&
    typeof p.name === "string" &&
    Array.isArray(p.steps) &&
    p.steps.length > 0 &&
    p.steps.length <= MAX_STEPS &&
    p.steps.every(step)
  );
}
/** Settings that older versions of the file don't have. */
function added(d: FocusData) {
  const { presets, preset: chosen, automatic, endSounds: sounds } = d;
  const at = d.timer?.step;
  return (
    (presets === undefined ||
      (Array.isArray(presets) &&
        presets.length <= MAX_PRESETS &&
        presets.every(preset) &&
        new Set(presets.map(({ id }) => id)).size === presets.length)) &&
    (chosen === undefined || typeof chosen === "string") &&
    (automatic === undefined ||
      (automatic !== null &&
        typeof automatic.breaks === "boolean" &&
        typeof automatic.focus === "boolean")) &&
    (sounds === undefined ||
      (sounds !== null &&
        endSounds.includes(sounds.step) &&
        endSounds.includes(sounds.plan))) &&
    (at === undefined ||
      (at !== null &&
        typeof at.preset === "string" &&
        Number.isSafeInteger(at.index) &&
        at.index >= 0))
  );
}
export function parseFocus(raw: string): FocusData {
  const d: FocusData & { shortcut?: unknown } = JSON.parse(raw);
  // Legacy Vault files cannot grant a desktop shortcut on this device.
  if (d) delete d.shortcut;
  const t = d?.timer;
  if (
    !d ||
    (d.preferredMode !== undefined && !modes.includes(d.preferredMode)) ||
    !Array.isArray(d.sessions) ||
    !d.sessions.every(entry) ||
    !Array.isArray(d.plans) ||
    !d.plans.every(
      (e) =>
        entry(e) &&
        Number.isSafeInteger(e.seconds) &&
        e.seconds > 0 &&
        e.seconds <= 86400,
    ) ||
    ![d.minutes, d.short, d.long, d.goal, d.countdown].every(positive) ||
    ![d.notify, d.journal].every((b) => typeof b === "boolean") ||
    !Number.isSafeInteger(d.round) ||
    d.round < 0 ||
    !d.estimates ||
    typeof d.estimates !== "object" ||
    Array.isArray(d.estimates) ||
    !Object.values(d.estimates).every(positive) ||
    !(
      t === null ||
      (entry(t) &&
        modes.includes(t.mode) &&
        typeof t.break === "boolean" &&
        Number.isSafeInteger(t.limit) &&
        t.limit >= 0 &&
        t.limit <= 86400 &&
        (t.since === null || Number.isSafeInteger(t.since)))
    ) ||
    !added(d)
  )
    throw Error("Invalid Focus data");
  // Older Vaults have no IDs. Preserve each row even when start times match.
  const seen = new Set<string>();
  for (const e of [...d.sessions, ...d.plans, ...(t ? [t] : [])]) {
    e.id ??= crypto.randomUUID();
    if (seen.has(e.id)) throw Error("Duplicate Focus entry ID");
    seen.add(e.id);
  }
  return d;
}
export function breakMinutes(d: FocusData, round = d.round) {
  return round > 0 && round % 4 === 0 ? d.long : d.short;
}
/** The plan that a new timer runs, or undefined for the Pomodoro. */
export const chosenPreset = (d: FocusData) =>
  d.presets?.find(({ id }) => id === d.preset);

/** Four Pomodoros as steps, so that they can be drawn like a plan. */
export function pomodoroSteps(d: FocusData): Step[] {
  return [0, 1, 2, 3].flatMap((round): Step[] => [
    { kind: "focus", minutes: d.minutes },
    { kind: "break", minutes: round === 3 ? d.long : d.short },
  ]);
}

export interface Progress {
  steps: Step[];
  /** The running step, or the one that starts next. */
  index: number;
  name: string;
}

/** Where a timer, or the step that just ended, is in its plan. */
export function progress(d: FocusData, ended?: Timer | null): Progress | null {
  const t = d.timer ?? ended;
  if (t && t.mode !== "Pomodoro") return null;
  const after = d.timer ? 0 : 1;
  if (t?.step) {
    const plan = d.presets?.find(({ id }) => id === t.step?.preset);
    return (
      (plan && {
        steps: plan.steps,
        index: t.step.index + after,
        name: plan.name,
      }) ??
      null
    );
  }
  const plan = t ? undefined : chosenPreset(d);
  if (plan) return { steps: plan.steps, index: 0, name: plan.name };
  const steps = pomodoroSteps(d);
  // A finished focus step has already counted its round.
  const index =
    d.timer?.break || (ended && !ended.break && !d.timer && d.round > 0)
      ? ((d.round - 1 + 4) % 4) * 2 + 1
      : (d.round % 4) * 2;
  return { steps, index, name: "Pomodoro" };
}

/** Starts a step of a plan. */
export function beginStep(
  d: FocusData,
  target: Target,
  plan: Preset,
  index: number,
  now: number,
): FocusData {
  const { kind, minutes } = plan.steps[index];
  const next = interval(d, target, "Pomodoro", now, kind === "break");
  return {
    ...next,
    timer: next.timer && {
      ...next.timer,
      limit: minutes * 60,
      step: { preset: plan.id, index },
    },
  };
}

/** The step after one that ended. Null at the end of a plan. */
export function nextStep(d: FocusData, ended: Timer): Step | null {
  if (ended.mode !== "Pomodoro") return null;
  const at = progress({ ...d, timer: null }, ended);
  return at?.steps[at.index] ?? null;
}

export function beginNext(
  d: FocusData,
  ended: Timer,
  now: number,
  target: Target = ended,
): FocusData {
  const step = nextStep(d, ended);
  if (!step) return d;
  const plan = d.presets?.find(({ id }) => id === ended.step?.preset);
  return ended.step && plan
    ? beginStep(d, target, plan, ended.step.index + 1, now)
    : interval(d, target, "Pomodoro", now, step.kind === "break");
}

/** Longer than this after its end, the computer was asleep. */
const SLEPT_MS = 60_000;

/** Ends a step whose time is over and starts the next one if that is wanted. */
export function complete(d: FocusData, now: number): FocusData {
  const t = d.timer;
  if (!t) return d;
  const over =
    t.since === null ? 0 : now - t.since - (t.limit - t.seconds) * 1000;
  const done = finish(d, now);
  const step = nextStep(done, t);
  const wanted =
    step && (step.kind === "break" ? d.automatic?.breaks : d.automatic?.focus);
  if (!wanted || over > SLEPT_MS) return done;
  return beginNext(done, t, now);
}

const span = (minutes: number) =>
  minutes % 60
    ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}`
    : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;

/** What the notification says when a step ends. */
export function endMessage(d: FocusData, ended: Timer): string {
  if (ended.mode !== "Pomodoro")
    return ended.break ? "Break complete" : "Focus session complete";
  const done = ended.break ? "Break over." : "Focus done.";
  const step = nextStep(d, ended);
  if (!step) {
    const name = d.presets?.find(({ id }) => id === ended.step?.preset)?.name;
    return `${done} ${name ? `“${name}”` : "Your plan"} is complete.`;
  }
  const next =
    step.kind === "break"
      ? `a break of ${span(step.minutes)}`
      : `${span(step.minutes)} of focus`;
  return `${done} ${d.timer ? "Now" : "Next"}: ${next}.`;
}

/** Starts a timer. A chosen plan starts at its first step. */
export function begin(
  d: FocusData,
  target: Target,
  mode: Timer["mode"],
  now: number,
  rest = false,
  countdownSeconds?: number,
): FocusData {
  const plan = chosenPreset(d);
  return plan && mode === "Pomodoro" && !rest
    ? beginStep(d, target, plan, 0, now)
    : interval(d, target, mode, now, rest, countdownSeconds);
}
function interval(
  d: FocusData,
  target: Target,
  mode: Timer["mode"],
  now: number,
  rest = false,
  countdownSeconds?: number,
): FocusData {
  const minutes = rest
    ? breakMinutes(d)
    : mode === "Stopwatch"
      ? 0
      : mode === "Countdown"
        ? d.countdown
        : d.minutes;
  return {
    ...d,
    timer: {
      id: crypto.randomUUID(),
      projectId: target.projectId,
      key: target.key,
      label: target.label,
      project: target.project,
      mode,
      break: rest,
      limit:
        mode === "Countdown" && !rest
          ? (countdownSeconds ?? minutes * 60)
          : minutes * 60,
      since: now,
      at: now,
      seconds: 0,
    },
  };
}
export function elapsed(t: Timer, now: number) {
  return Math.min(
    t.limit || Infinity,
    t.seconds + (t.since === null ? 0 : Math.max(0, now - t.since) / 1000),
  );
}
export function toggle(d: FocusData, now: number): FocusData {
  const t = d.timer;
  return t
    ? {
        ...d,
        timer: {
          ...t,
          seconds: elapsed(t, now),
          since: t.since === null ? now : null,
        },
      }
    : d;
}
export function finish(d: FocusData, now: number): FocusData {
  const t = d.timer;
  if (!t || t.break) return { ...d, timer: null };
  const seconds = Math.floor(elapsed(t, now));
  const { id, at, label, key, project, projectId } = t;
  return {
    ...d,
    timer: null,
    // A plan has its own steps and does not count Pomodoros.
    round:
      d.round + Number(t.mode === "Pomodoro" && !t.step && seconds === t.limit),
    sessions: seconds
      ? [{ id, at, label, key, project, projectId, seconds }, ...d.sessions]
      : d.sessions,
  };
}
