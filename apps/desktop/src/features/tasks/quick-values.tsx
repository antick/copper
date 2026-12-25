import { CalendarDays, Tag, X } from "lucide-react";
import { PRIORITY_LABELS } from "@/features/tasks/constants";
import { formatTaskDate } from "@/features/tasks/task-selectors";
import { TaskPriorityIcon } from "@/features/tasks/task-ui";
import type { IssuePriority } from "@/lib/copper/tasks";
import type { QuickValue } from "../../../shared/quick-issue";

const icon = { size: 12, "aria-hidden": true } as const;

/** What Copper read at the end of a title. Each one can become text again. */
export function QuickValues({
  found,
  onKeep,
}: {
  found: readonly QuickValue[];
  onKeep: (text: string) => void;
}) {
  if (!found.length) return null;
  return (
    <ul className="copper-quick-values" aria-label="Read from the title">
      {found.map(({ kind, text, value }) => {
        const label =
          kind === "due"
            ? formatTaskDate(value)
            : kind === "priority"
              ? PRIORITY_LABELS[value as IssuePriority]
              : value;
        return (
          <li key={`${kind}:${text}`}>
            {kind === "due" ? (
              <CalendarDays {...icon} />
            ) : kind === "priority" ? (
              <TaskPriorityIcon value={value as IssuePriority} />
            ) : (
              <Tag {...icon} />
            )}
            {label}
            <button
              type="button"
              aria-label={`Keep “${text}” in the title`}
              title={`Keep “${text}” in the title`}
              onClick={() => onKeep(text)}
            >
              <X {...icon} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
