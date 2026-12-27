import * as ContextMenu from "@radix-ui/react-context-menu";
import { ListFilter } from "lucide-react";
import { useState } from "react";
import type { IssueViewDefinition } from "@/lib/copper/task-settings";

/** The saved issue views in the sidebar. */
export function IssueViewList({
  views,
  selected,
  onSelect,
  onChange,
}: {
  views: readonly IssueViewDefinition[];
  selected: string | null;
  onSelect: (id: string, mode?: "current" | "tab") => void;
  onChange: (views: IssueViewDefinition[]) => void;
}) {
  const [renaming, setRenaming] = useState<string>();
  function rename(id: string, name: string) {
    setRenaming(undefined);
    if (name.trim())
      onChange(
        views.map((view) =>
          view.id === id ? { ...view, name: name.trim() } : view,
        ),
      );
  }
  function move(at: number, by: number) {
    const next = [...views];
    const [view] = next.splice(at, 1);
    next.splice(at + by, 0, view);
    onChange(next);
  }
  return (
    <ul className="copper-nav-list" aria-label="Issue views">
      {views.map((view, at) => (
        <li key={view.id}>
          {renaming === view.id ? (
            <input
              autoFocus
              className="copper-issue-view-name"
              aria-label={`New name of ${view.name}`}
              defaultValue={view.name}
              onFocus={(event) => event.target.select()}
              onBlur={(event) => rename(view.id, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") setRenaming(undefined);
              }}
            />
          ) : (
            <ContextMenu.Root>
              <ContextMenu.Trigger asChild>
                <button
                  type="button"
                  className="copper-nav-item"
                  data-selected={selected === view.id}
                  onClick={(event) =>
                    onSelect(
                      view.id,
                      event.metaKey || event.ctrlKey ? "tab" : "current",
                    )
                  }
                >
                  <ListFilter size={14} strokeWidth={1.75} aria-hidden />
                  <span className="copper-task-nav-title">{view.name}</span>
                </button>
              </ContextMenu.Trigger>
              <ContextMenu.Portal>
                <ContextMenu.Content className="copper-menu">
                  {(
                    [
                      ["Open in new tab", () => onSelect(view.id, "tab"), true],
                      ["Rename…", () => setRenaming(view.id), true],
                      ["Move up", () => move(at, -1), at > 0],
                      ["Move down", () => move(at, 1), at < views.length - 1],
                      [
                        "Remove view",
                        () =>
                          onChange(views.filter(({ id }) => id !== view.id)),
                        true,
                      ],
                    ] as const
                  ).map(([label, run, enabled]) => (
                    <ContextMenu.Item
                      key={label}
                      className="copper-menu-item"
                      disabled={!enabled}
                      onSelect={run}
                    >
                      {label}
                    </ContextMenu.Item>
                  ))}
                </ContextMenu.Content>
              </ContextMenu.Portal>
            </ContextMenu.Root>
          )}
        </li>
      ))}
    </ul>
  );
}
