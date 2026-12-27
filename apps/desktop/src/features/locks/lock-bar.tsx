import { Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useChangeLock, useLock } from "@/features/locks/locks";
import { fileName } from "@/lib/paths";
import { samePath } from "../../../shared/locks";
import "./locks.css";

/** Says that a file is locked and offers to unlock it. */
export function LockBar({
  vaultId,
  path,
  what = "file",
}: {
  vaultId: string;
  path: string;
  what?: "note" | "board" | "sketch" | "file";
}) {
  const lock = useLock(vaultId, path);
  const change = useChangeLock(vaultId);
  const bar = useRef<HTMLDivElement>(null);
  /** Where the bar was when the user unlocked the file. */
  const unlocked = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (lock || !unlocked.current) return;
    // The bar is gone, so the focus moves on to what can be edited now. The
    // editor around it can take a few frames until it accepts the focus.
    const around = unlocked.current;
    unlocked.current = null;
    let tries = 0;
    const focus = () => {
      const next = around.querySelector<HTMLElement>(
        '.cm-content, [data-cell][tabindex="0"], [tabindex="0"]',
      );
      next?.focus();
      if (next && document.activeElement !== next && ++tries < 20)
        requestAnimationFrame(focus);
    };
    requestAnimationFrame(focus);
  }, [lock]);
  if (!lock) return null;
  const own = samePath(lock, path);
  async function unlock() {
    if (!lock) return;
    unlocked.current = bar.current?.parentElement ?? null;
    setBusy(true);
    if (!(await change(lock, false))) unlocked.current = null;
    setBusy(false);
  }
  return (
    <div ref={bar} className="copper-lock-bar" role="status">
      <Lock size={14} strokeWidth={1.75} aria-hidden="true" />
      <span title="Other programs can still change it.">
        {own
          ? `This ${what} is locked.`
          : `This ${what} is in the locked folder “${fileName(lock)}”.`}
      </span>
      <button type="button" disabled={busy} onClick={() => void unlock()}>
        {own ? "Unlock" : "Unlock folder"}
      </button>
    </div>
  );
}

/** A small lock beside the name of a locked file or folder. */
export function LockMark({ size = 12 }: { size?: number }) {
  return (
    <Lock
      className="copper-lock-mark"
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
    />
  );
}
