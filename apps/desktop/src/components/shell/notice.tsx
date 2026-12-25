import { useEffect, useSyncExternalStore } from "react";

export interface Notice {
  text: string;
  action?: { label: string; run: () => void };
}

const SHOW_MS = 12_000;
let notice: Notice | null = null;
const listeners = new Set<() => void>();

/** Shows a short message at the bottom of the window. */
export function showNotice(next: Notice | null) {
  notice = next;
  for (const listener of listeners) listener();
}

const useNotice = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => notice,
  );

export function NoticeBar() {
  const current = useNotice();
  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => showNotice(null), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [current]);
  return (
    <div className="copper-notice-region" aria-live="polite">
      {current ? (
        <div className="copper-notice">
          <span>{current.text}</span>
          {current.action ? (
            <button
              type="button"
              onClick={() => {
                showNotice(null);
                current.action?.run();
              }}
            >
              {current.action.label}
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => showNotice(null)}
          >
            ×
          </button>
        </div>
      ) : null}
    </div>
  );
}
