import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { copperInvoke } from "@/lib/copper/invoke";
import {
  begin,
  elapsed,
  type FocusData,
  finish,
  free,
  initial,
  type Target,
  type Timer,
  toggle,
} from "../../../shared/focus";
import "./focus.css";
import { useSound } from "./sound";

export function duration(seconds: number) {
  const n = Math.floor(seconds);
  if (n === 0) return "0m";
  return n < 60
    ? `${n}s`
    : [
        Math.floor(n / 3600) ? `${Math.floor(n / 3600)}h` : "",
        n % 3600 >= 60 ? `${Math.floor((n % 3600) / 60)}m` : "",
      ]
        .filter(Boolean)
        .join(" ");
}
export function clock(seconds: number) {
  const n = Math.ceil(seconds);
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
  sound: string;
  setSound: (s: string) => void;
  d: FocusData;
  save: (patch: Partial<FocusData>) => void;
  open: (view: View) => void;
  view: View;
  start: (target: Target, mode?: Timer["mode"]) => void;
  pause: () => void;
  stop: () => void;
  completed: Timer | null;
  rest: () => void;
  mini: () => void;
};
const Context = createContext<State | null>(null);
export const useFocus = () => useContext(Context);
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
  const [sound, setSound] = useState("Off");
  const [notice, warn] = useState("");
  const [data, set] = useState<FocusData | null>(null);
  const [error, fail] = useState("");
  const [view, select] = useState<View>("Timer");
  const [completed, complete] = useState<Timer | null>(null);
  const queue = useRef(Promise.resolve(""));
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
        queue.current = Promise.resolve(r.revision);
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
    if (next.timer) complete(null);
    current.current = next;
    set(next);
    queue.current = queue.current.then((revision) =>
      copperInvoke<string>("save_focus", {
        vaultId,
        revision,
        raw: JSON.stringify(next),
      }),
    );
    void queue.current.catch((e) => fail(String(e)));
  }
  function open(v: View) {
    select(v);
    show();
  }
  function start(target: Target, mode: Timer["mode"] = "Pomodoro") {
    if (!current.current.timer) {
      complete(null);
      save(begin(current.current, target, mode, Date.now()));
    }
    open("Timer");
  }
  function pause() {
    save(toggle(current.current, Date.now()));
  }
  function stop() {
    complete(null);
    save(finish(current.current, Date.now()));
  }
  function desktop(event: string) {
    const t = current.current.timer;
    const n = t ? elapsed(t, Date.now()) : 0;
    return copperInvoke<boolean>("focus_desktop", {
      event,
      shortcut: event !== "clear" && current.current.shortcut,
      active: !!t && event !== "clear",
      running: !!t?.since,
      label: t?.label ?? "",
      clock: clock(t?.limit ? t.limit - n : n),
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
      complete(t);
      save(finish(state, Date.now()));
      void desktop(state.notify ? (t.break ? "ready" : "done") : "sync");
    }
  });
  const act = useEffectEvent((a: unknown) => {
    if (!data) return;
    if (a === "toggle") {
      if (current.current.timer) pause();
      else start(free);
    }
    if (a === "stop") stop();
    if (a === "show") open("Timer");
  });
  const sync = useEffectEvent((event: string) => void desktop(event));
  useEffect(() => {
    if (!data) return;
    sync("sync");
  }, [data]);
  useEffect(() => {
    if (!vaultId) return;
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
      off?.();
      sync("clear");
    };
  }, [vaultId]);
  return (
    <Context.Provider
      value={
        data
          ? {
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
              rest: () => {
                if (completed) {
                  save(begin(d, completed, "Pomodoro", Date.now(), true));
                  complete(null);
                }
              },
              mini: () => void desktop("mini"),
            }
          : null
      }
    >
      {children}
      {notice && !error && (
        <div role="alert" className="focus-error">
          {notice}
        </div>
      )}{" "}
      {error && (
        <div role="alert" className="focus-error">
          Focus error · {error} Check the Vault file before reopening.{" "}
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
