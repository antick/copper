import { useEffect, useRef } from "react";

/**
 * Requests that any part of the window can make of the app shell, without
 * passing a callback through every component in between.
 */
interface AppRequests {
  /** Creates a note called after a name, such as a link without a note. */
  "new-note": { title: string; contents?: string; folder?: string };
  "open-note": { path: string };
  /** Leaves the page or view that covers the open tabs. */
  "show-tabs": Record<string, never>;
  /** Asks for a folder and moves files or folders there. */
  "move-files": { paths: string[]; onReturnFocus?: () => void };
  "duplicate-file": { path: string };
  "set-lock": { path: string; locked: boolean };
  /** Lists the locked files and folders. */
  "show-locks": Record<string, never>;
  "remove-files": { paths: string[]; to: "trash" | "archive" };
  /** Opens the choices for an export. */
  "export-notes": {
    title: string;
    parts: readonly { path: string; label: string }[];
    /** These are the notes of a folder or a list. */
    collection?: boolean;
    /** Gives the focus back to where the export was asked for. */
    onReturnFocus?: () => void;
  };
  "show-shortcuts": Record<string, never>;
  /** Looks for problems and settings to bring over. */
  "check-vault": Record<string, never>;
  /** Opens the named sets of tabs. */
  "show-layouts": Record<string, never>;
  "open-settings": { page: string };
}

const nameOf = (name: keyof AppRequests) => `copper:request-${name}`;

export function requestApp<Name extends keyof AppRequests>(
  name: Name,
  detail: AppRequests[Name],
) {
  window.dispatchEvent(new CustomEvent(nameOf(name), { detail }));
}

export function useAppRequest<Name extends keyof AppRequests>(
  name: Name,
  run: (detail: AppRequests[Name]) => void,
) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const listen = (event: Event) =>
      latest.current((event as CustomEvent<AppRequests[Name]>).detail);
    window.addEventListener(nameOf(name), listen);
    return () => window.removeEventListener(nameOf(name), listen);
  }, [name]);
}
