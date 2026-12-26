import { useBlocker } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { registerCommand } from "@/app/commands/registry";
import { useEffectiveColorTheme } from "@/features/settings/settings-provider";
import { copperInvoke } from "@/lib/copper/invoke";
import {
  begin,
  beginNext,
  complete as completeStep,
  elapsed,
  endMessage,
  type FocusData,
  finish,
  free,
  initial,
  nextStep,
  type Target,
  type Timer,
  toggle,
} from "../../../shared/focus";
import "./focus.css";
import { playEnd, useSound } from "./sound";

export function duration(seconds: number, precise = false) {
  const n = Math.floor(seconds);
  if (n === 0) return "0m";
  return n < 60
    ? `${n}s`
    : [
        Math.floor(n / 3600) ? `${Math.floor(n / 3600)}h` : "",
        n % 3600 >= 60 ? `${Math.floor((n % 3600) / 60)}m` : "",
        precise && n % 60 ? `${n % 60}s` : "",
      ]
        .filter(Boolean)
        .join(" ");
}
export function clock(limit: number, elapsedSeconds: number) {
  const n = limit
    ? Math.ceil(limit - elapsedSeconds)
    : Math.floor(elapsedSeconds);
  return [Math.floor(n / 60), n % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
export const sum = (entries: { seconds: number }[]) =>
  entries.reduce((s, e) => s + e.seconds, 0);
export function day(at: number) {
  return new Date(at).toDateString();
}
export const views = [
  "Timer",
  "Today",
  "Insights",
  "History",
  "Settings",
] as const;
type View = (typeof views)[number];
type State = {
  shortcut: boolean;
  setShortcut: (enabled: boolean) => void;
  sound: string;
  setSound: (s: string) => void;
  d: FocusData;
  save: (patch: Partial<FocusData>) => void;
  open: (view: View) => void;
  view: View;
  start: (
    target: Target,
    mode?: Timer["mode"],
    countdownSeconds?: number,
  ) => void;
  pause: () => void;
  stop: () => void;
  saved: boolean;
  waitForSaves: () => Promise<boolean>;
  completed: Timer | null;
  /** Starts the step after the one that ended, on the same work or another. */
  next: (target?: Target) => void;
  mini: () => void;
};
const Context = createContext<State | null>(null);
export const useFocus = () => useContext(Context);
export function FocusNavigationGuard() {
  const focus = useFocus();
  return focus && !focus.saved ? (
    <UnsavedFocusBlocker waitForSaves={focus.waitForSaves} />
  ) : null;
}
function UnsavedFocusBlocker({ waitForSaves }: Pick<State, "waitForSaves">) {
  useBlocker({
    shouldBlockFn: async ({ current, next }) =>
      current.pathname !== next.pathname &&
      !(await waitForSaves()) &&
      !window.confirm(
        "Discard unsaved Focus changes and leave this Vault? Cancel to stay and retry saving or export a recovery copy.",
      ),
    enableBeforeUnload: false,
  });
  return null;
}
export function useTime(t: Timer | null) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!t?.since) return;
    const id = setInterval(() => refresh((x) => x + 1), 500);
    return () => clearInterval(id);
  }, [t]);
  return t ? elapsed(t, Date.now()) : 0;
}
export function FocusProvider({
  vaultId,
  show,
  children,
}: {
  vaultId?: string;
  show: () => void;
  children: ReactNode;
}) {
  const theme = useEffectiveColorTheme();
  const shortcutKey = `copper:focus-shortcut:${vaultId}`;
  const [shortcut, setShortcut] = useState(() => {
    try {
      return localStorage.getItem(shortcutKey) === "true";
    } catch {
      return false;
    }
  });
  const [shortcutError, setShortcutError] = useState("");
  const [sound, setSound] = useState("Off");
  const [notice, warn] = useState("");
  const [data, set] = useState<FocusData | null>(null);
  const [error, fail] = useState("");
  const [view, select] = useState<View>("Timer");
  const [completed, complete] = useState<Timer | null>(null);
  const dirty = useRef(false);
  const queue = useRef(Promise.resolve(true));
  async function waitForSaves() {
    // Other actions can append writes while navigation is waiting.
    for (;;) {
      const pending = queue.current;
      const success = await pending;
      if (pending === queue.current) return success;
    }
  }
  const revision = useRef("");
  const conflict = useRef(false);
  const [saved, markSaved] = useState(true);
  const current = useRef(initial);
  const d = data ?? initial;
  useSound(d.timer?.since && !d.timer.break ? sound : "Off");
  useEffect(() => {
    if (!vaultId) return;
    let live = true;
    copperInvoke<{ revision: string; data: FocusData | null }>("load_focus", {
      vaultId,
    })
      .then((r) => {
        if (!live) return;
        current.current = r.data ?? initial;
        revision.current = r.revision;
        set(current.current);
      })
      .catch((e) => {
        if (live) fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [vaultId]);
  function save(patch: Partial<FocusData>) {
    const next = { ...current.current, ...patch };
    // Another plan has nothing to do with the step that ended.
    if (next.timer || next.preset !== current.current.preset) complete(null);
    current.current = next;
    set(next);
    dirty.current = true;
    markSaved(false);
    window.copperDesktop?.setFocusSaving?.(true);
    const pending = queue.current.then(async () => {
      if (conflict.current) return false;
      try {
        revision.current = await copperInvoke<string>("save_focus", {
          vaultId,
          revision: revision.current,
          raw: JSON.stringify(next),
        });
        if (next === current.current) {
          fail("");
          dirty.current = false;
          markSaved(true);
        }
        return true;
      } catch (e) {
        // Only an explicit reload can adopt a different writer's revision.
        conflict.current = (e as { code?: string })?.code === "focus_conflict";
        fail(String(e));
        return false;
      }
    });
    queue.current = pending;
    void pending.then(() => {
      // A later snapshot may still be waiting for this write's revision.
      if (pending === queue.current)
        window.copperDesktop?.setFocusSaving?.(false);
    });
  }
  function open(v: View) {
    select(v);
    show();
  }
  function start(
    target: Target,
    mode: Timer["mode"] = current.current.preferredMode ?? "Pomodoro",
    countdownSeconds?: number,
  ) {
    if (!current.current.timer) {
      complete(null);
      save(
        begin(
          current.current,
          target,
          mode,
          Date.now(),
          false,
          countdownSeconds,
        ),
      );
    }
    open("Timer");
  }
  function pause() {
    save(toggle(current.current, Date.now()));
  }
  function stop() {
    const { timer } = current.current;
    save(finish(current.current, Date.now()));
    // A plan goes on after a step that was ended early.
    complete(timer?.step ? timer : null);
  }
  function next(target?: Target) {
    if (!completed) return;
    save(beginNext(current.current, completed, Date.now(), target));
    complete(null);
  }
  function desktop(
    event: string,
    palette = theme,
    enabled = shortcut,
    body?: string,
  ) {
    const t = current.current.timer;
    const n = t ? elapsed(t, Date.now()) : 0;
    return copperInvoke<boolean>("focus_desktop", {
      event,
      ...(body ? { body } : {}),
      theme: palette,
      shortcut: event !== "clear" && enabled,
      active: !!t && event !== "clear",
      running: !!t?.since,
      label: t?.label ?? "",
      clock: clock(t?.limit ?? 0, n),
    })
      .then((ok) => {
        warn(
          ok === false
            ? "Global shortcut unavailable. Choose Focus settings to disable it."
            : "",
        );
      })
      .catch((e) => warn(String(e)));
  }
  const tick = useEffectEvent(() => {
    const state = current.current,
      t = state.timer;
    if (!t) return;
    if (t.since && (!t.limit || elapsed(t, Date.now()) < t.limit))
      void desktop("tick");
    if (t.limit && elapsed(t, Date.now()) >= t.limit) {
      const next = completeStep(state, Date.now());
      complete(t);
      save(next);
      const last = t.mode === "Pomodoro" && !nextStep(next, t);
      playEnd(state.endSounds?.[last ? "plan" : "step"] ?? "Off");
      void desktop(
        state.notify ? (t.break ? "ready" : "done") : "sync",
        theme,
        shortcut,
        endMessage(next, t),
      );
    }
  });
  const act = useEffectEvent((a: unknown) => {
    if (a === "show") {
      open("Timer");
      return;
    }
    if (!data) return;
    if (a === "toggle") {
      if (current.current.timer) pause();
      else if (
        completed?.step &&
        (d.preferredMode ?? "Pomodoro") === "Pomodoro" &&
        nextStep(current.current, completed)
      )
        next();
      else start(free);
    }
    if (a === "stop") stop();
  });
  const sync = useEffectEvent(
    (event: string, palette?: typeof theme, enabled?: boolean) =>
      void desktop(event, palette, enabled),
  );
  useEffect(() => {
    if (!data) return;
    sync("sync", theme, shortcut);
  }, [data, theme, shortcut]);
  useEffect(() => {
    if (!vaultId) return;
    // Native close can resume before React commits the final save result.
    function protectUnsaved(event: BeforeUnloadEvent) {
      if (!dirty.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", protectUnsaved);
    const unregister = registerCommand("open-focus", () => act("show"));
    const off = window.copperDesktop?.on("focus:action", act);
    let today = day(Date.now());
    const id = setInterval(() => {
      tick();
      const next = day(Date.now());
      if (next !== today) {
        today = next;
        set((old) => (old ? { ...old } : old));
      }
    }, 1000);
    return () => {
      clearInterval(id);
      window.removeEventListener("beforeunload", protectUnsaved);
      unregister();
      off?.();
      sync("clear");
    };
  }, [vaultId]);
  return (
    <Context.Provider
      value={
        data
          ? {
              shortcut,
              setShortcut: (enabled) => {
                try {
                  localStorage.setItem(shortcutKey, String(enabled));
                  setShortcutError("");
                  setShortcut(enabled);
                } catch {
                  setShortcutError(
                    "Could not save the shortcut preference on this device.",
                  );
                }
              },
              sound,
              setSound,
              d,
              save,
              open,
              view,
              start,
              pause,
              stop,
              completed,
              saved,
              waitForSaves,
              next,
              mini: () => void desktop("mini"),
            }
          : null
      }
    >
      {children}
      {(shortcutError || notice) && !error && (
        <div role="alert" className="focus-error">
          {shortcutError || notice}
        </div>
      )}{" "}
      {error && (
        <div role="alert" className="focus-error">
          Focus error · {error} {data && "Changes are unsaved. "}
          {data && !conflict.current && (
            <button type="button" onClick={() => save({})}>
              Retry save
            </button>
          )}
          {data && (
            <button
              type="button"
              onClick={() => {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(
                  new Blob([JSON.stringify(current.current)]),
                );
                a.download = "focus-recovery.json";
                a.click();
                URL.revokeObjectURL(a.href);
              }}
            >
              Export recovery copy
            </button>
          )}
        </div>
      )}
    </Context.Provider>
  );
}
