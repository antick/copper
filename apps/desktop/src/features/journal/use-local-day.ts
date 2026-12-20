import { useEffect, useMemo, useState } from "react";
import { localDayKey } from "@/features/journal/journal-model";

/**
 * The current local day, updated at midnight and whenever the window regains
 * focus or becomes visible (timers may not fire while the computer sleeps).
 * Returns a Date for that day so date-based views can depend on it.
 */
export function useLocalDay(): Date {
  const [day, setDay] = useState(() => localDayKey(new Date()));
  useEffect(() => {
    let timer = 0;
    const refresh = () => {
      setDay(localDayKey(new Date()));
      window.clearTimeout(timer);
      const now = new Date();
      const midnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        1,
      );
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new Date only when the day changes
  return useMemo(() => new Date(), [day]);
}
