export const modes = ["Pomodoro", "Stopwatch", "Countdown"] as const;
export type Target = {
  key: string;
  label: string;
  project: string;
  projectId?: string;
};
export type Entry = Target & { id: string; at: number; seconds: number };
export type Timer = Entry & {
  since: number | null;
  limit: number;
  mode: (typeof modes)[number];
  break: boolean;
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
    )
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
export function begin(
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
    round: d.round + Number(t.mode === "Pomodoro" && seconds === t.limit),
    sessions: seconds
      ? [{ id, at, label, key, project, projectId, seconds }, ...d.sessions]
      : d.sessions,
  };
}
