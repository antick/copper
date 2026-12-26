import { FileText } from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  editorPanes,
  type SessionState,
} from "@/features/tabs/session-reducer";
import { tabFolders } from "@/features/tabs/tab-folders";
import "./recent-tabs.css";

const SWITCH_EVENT = "copper:recent-tab";
/** Goes to the tab that was used before this one. */
export const switchToLastTab = () =>
  window.dispatchEvent(new Event(SWITCH_EVENT));

/** Open tabs, the last used one first. Tabs never used are at the end. */
export function byLastUse(
  open: readonly string[],
  used: readonly string[],
): string[] {
  const tabs = new Set(open);
  return [...new Set([...used.filter((path) => tabs.has(path)), ...open])];
}

/**
 * Shows the recent tabs while Ctrl is held. The notes in between are not
 * opened, only the one that is chosen when Ctrl is released.
 */
export function RecentTabs({
  session,
  enabled,
  titles = [],
  onChoose,
}: {
  session: SessionState;
  enabled: boolean;
  titles?: readonly { path: string; title: string }[];
  onChoose: (path: string) => void;
}) {
  const used = useRef<string[]>([]);
  const active = session.activePath;
  if (active && used.current[0] !== active)
    used.current = [active, ...used.current.filter((path) => path !== active)];
  const [shown, setShown] = useState<{ tabs: string[]; at: number }>();
  const state = useRef(shown);
  state.current = shown;
  const update = useCallback((next: typeof shown) => {
    // A key can come before the next drawing.
    state.current = next;
    setShown(next);
  }, []);

  const open = () =>
    byLastUse(
      editorPanes(session).flatMap((pane) => pane.tabs.map(({ path }) => path)),
      used.current,
    );
  const choose = useEffectEvent((path: string | undefined) => {
    update(undefined);
    if (path && path !== active) onChoose(path);
  });
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const current = state.current;
    if (event.key === "Tab" && event.ctrlKey && !event.altKey) {
      if (!enabled && !current) return;
      event.preventDefault();
      event.stopPropagation();
      const tabs = current?.tabs ?? open();
      if (tabs.length < 2) return;
      const from = current?.at ?? 0;
      const step = event.shiftKey ? -1 : 1;
      update({ tabs, at: (from + step + tabs.length) % tabs.length });
    } else if (current && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      update(undefined);
    }
  });
  const onKeyUp = useEffectEvent((event: KeyboardEvent) => {
    const current = state.current;
    if (event.key === "Control" && current) choose(current.tabs[current.at]);
  });
  const onSwitch = useEffectEvent(() => {
    if (enabled) choose(open()[1]);
  });
  useEffect(() => {
    const down = (event: KeyboardEvent) => onKeyDown(event);
    const up = (event: KeyboardEvent) => onKeyUp(event);
    const change = () => onSwitch();
    const stop = () => update(undefined);
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", stop);
    window.addEventListener(SWITCH_EVENT, change);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", stop);
      window.removeEventListener(SWITCH_EVENT, change);
    };
  }, [update]);

  const folders = useMemo(() => tabFolders(shown?.tabs ?? []), [shown?.tabs]);
  if (!shown) return null;
  const nameOf = (path: string) =>
    titles.find((note) => note.path === path)?.title ??
    path.slice(path.lastIndexOf("/") + 1);
  return (
    <div className="copper-recent-tabs">
      <p className="sr-only" role="status">
        {nameOf(shown.tabs[shown.at])}, {shown.at + 1} of {shown.tabs.length}
      </p>
      <ul aria-label="Recent tabs">
        {shown.tabs.map((path, index) => (
          <li key={path}>
            <button
              type="button"
              tabIndex={-1}
              aria-current={index === shown.at || undefined}
              ref={
                index === shown.at
                  ? (node) => node?.scrollIntoView?.({ block: "nearest" })
                  : undefined
              }
              onPointerDown={(event) => {
                event.preventDefault();
                choose(path);
              }}
            >
              <FileText size={14} strokeWidth={1.75} aria-hidden />
              <span>{nameOf(path)}</span>
              <small>
                {folders.get(path) ?? path.split("/").slice(0, -1).at(-1)}
              </small>
            </button>
          </li>
        ))}
      </ul>
      <footer aria-hidden="true">
        <kbd>Tab</kbd> next <kbd>⇧ Tab</kbd> back <kbd>Esc</kbd> stay here
      </footer>
    </div>
  );
}
