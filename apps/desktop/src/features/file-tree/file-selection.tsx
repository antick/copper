import {
  Archive,
  FolderInput,
  Link,
  NotebookText,
  Trash2,
  X,
} from "lucide-react";
import { type MouseEvent, useMemo, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { linkList, writeAsOnePage } from "@/features/combined/combined-notes";
import { isMarkdownPath } from "@/features/file-tree/file-names";
import { requestApp } from "@/lib/app-requests";
import { fileStem } from "@/lib/paths";
import "./file-selection.css";

export interface FileSelection {
  chosen: ReadonlySet<string>;
  /**
   * Changes the selection when a modifier key is held. False when the click
   * is an ordinary one, which also ends the selection.
   */
  pick: (event: MouseEvent, path: string) => boolean;
  clear: () => void;
}

/** Selects several files with Ctrl or Command and with Shift. */
export function useFileSelection(
  /** Files that can be selected, in the order on screen. */
  paths: readonly string[],
  /** The open file, which starts a selection made with Shift. */
  current?: string,
): FileSelection {
  const [marked, setMarked] = useState<readonly string[]>([]);
  const [anchor, setAnchor] = useState<string>();
  const chosen = useMemo(() => {
    const present = new Set(paths);
    return new Set(marked.filter((path) => present.has(path)));
  }, [marked, paths]);
  return {
    chosen,
    clear: () => setMarked([]),
    pick(event, path) {
      const add = event.metaKey || event.ctrlKey;
      if (!paths.includes(path)) return false;
      if (!add && !event.shiftKey) {
        setAnchor(path);
        if (marked.length) setMarked([]);
        return false;
      }
      event.preventDefault();
      // A file can leave the list, such as when its folder is closed.
      const start =
        [anchor, current].find((item) => item && paths.includes(item)) ?? path;
      if (event.shiftKey) {
        const [from, to] = [paths.indexOf(start), paths.indexOf(path)].sort(
          (a, b) => a - b,
        );
        const range = paths.slice(from, to + 1);
        setMarked(add ? [...new Set([...chosen, ...range])] : range);
        return true;
      }
      setAnchor(path);
      const next = new Set(chosen);
      // The open file takes part in the first selection.
      if (!next.size && current && current !== path && paths.includes(current))
        next.add(current);
      if (!next.delete(path)) next.add(path);
      setMarked([...next]);
      return true;
    },
  };
}

/** What can be done with the selected files. */
export function FileSelectionBar({ chosen, clear }: FileSelection) {
  if (!chosen.size) return null;
  const paths = [...chosen];
  const notes = paths.filter(isMarkdownPath);
  const actions = [
    {
      label: "Move to…",
      icon: FolderInput,
      run: () => requestApp("move-files", { paths }),
    },
    ...(notes.length
      ? [
          {
            label: "Copy links",
            icon: Link,
            run: () =>
              void navigator.clipboard
                .writeText(linkList(notes))
                .then(() =>
                  showNotice({ text: `Copied ${notes.length} links.` }),
                ),
          },
          {
            label: "Write as one page",
            icon: NotebookText,
            run: () => {
              const [first = ""] = notes;
              writeAsOnePage(
                notes,
                `${fileStem(first)} and others`,
                first.split("/").slice(0, -1).join("/"),
              );
              clear();
            },
          },
          {
            label: "Archive",
            icon: Archive,
            run: () => {
              requestApp("remove-files", { paths: notes, to: "archive" });
              clear();
            },
          },
        ]
      : []),
    {
      label: "Move to Trash…",
      icon: Trash2,
      run: () => requestApp("remove-files", { paths, to: "trash" }),
    },
    { label: "Clear selection", icon: X, run: clear },
  ];
  return (
    <section className="copper-file-selection" aria-label="Selected files">
      <span role="status">{chosen.size} selected</span>
      {actions.map(({ label, icon: Icon, run }) => (
        <Tooltip key={label} content={label}>
          <IconButton label={label} onClick={run}>
            <Icon size={15} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
      ))}
    </section>
  );
}
