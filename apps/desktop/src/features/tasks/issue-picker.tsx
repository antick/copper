import * as Popover from "@radix-ui/react-popover";
import { Plus } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useState } from "react";
import { matchesIssueSearch } from "@/features/tasks/filter-issues";
import type { TaskIssue } from "@/lib/copper/tasks";

const MOST = 30;

/** Finds one issue by its id or title. */
export function IssuePicker({
  label,
  issues,
  onPick,
}: {
  label: string;
  issues: readonly TaskIssue[];
  onPick: (issue: TaskIssue) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const found = issues
    .filter((issue) => matchesIssueSearch(issue, query))
    .slice(0, MOST);
  const current = Math.min(at, found.length - 1);
  const currentId = found[current]?.id;
  useEffect(() => {
    if (open && currentId)
      document
        .getElementById(`${id}-${currentId}`)
        ?.scrollIntoView?.({ block: "nearest" });
  }, [open, currentId, id]);
  function pick(issue: TaskIssue | undefined) {
    if (!issue) return;
    setOpen(false);
    onPick(issue);
  }
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      setAt((current + step + found.length) % Math.max(1, found.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(found[current]);
    }
  }
  return (
    <Popover.Root
      // An issue over the board takes the wheel from everything outside it.
      modal
      open={open}
      onOpenChange={(shown) => {
        setOpen(shown);
        setQuery("");
        setAt(0);
      }}
    >
      <Popover.Trigger asChild>
        <button type="button" className="copper-text-button copper-issue-add">
          <Plus size={13} aria-hidden /> {label}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="copper-task-popover copper-issue-picker"
          sideOffset={5}
          aria-label={label}
        >
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls={id}
            aria-activedescendant={
              found[current] ? `${id}-${found[current].id}` : undefined
            }
            aria-label="Find an issue"
            placeholder="Find an issue…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setAt(0);
            }}
            onKeyDown={onKeyDown}
          />
          <div id={id} role="listbox" aria-label="Issues">
            {found.map((issue, index) => (
              <div
                key={issue.id}
                id={`${id}-${issue.id}`}
                role="option"
                tabIndex={-1}
                aria-selected={index === current}
                onPointerMove={() => setAt(index)}
                onClick={() => pick(issue)}
                onKeyDown={onKeyDown}
              >
                <code>{issue.id}</code>
                <span>{issue.title}</span>
              </div>
            ))}
          </div>
          {found.length ? null : <p role="status">No issue fits.</p>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
