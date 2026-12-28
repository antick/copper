import {
  CalendarClock,
  CalendarDays,
  Folder,
  Repeat,
  Tag,
  Timer,
  X,
} from "lucide-react";
import { PRIORITY_LABELS } from "@/features/tasks/constants";
import { formatTaskDate } from "@/features/tasks/task-selectors";
import { TaskPriorityIcon } from "@/features/tasks/task-ui";
import type { IssuePriority } from "@/lib/copper/tasks";
import type { QuickKind, QuickValue } from "../../../shared/quick-issue";

const icon = { size: 12, "aria-hidden": true } as const;

const ICONS: Record<Exclude<QuickKind, "priority">, typeof Tag> = {
  due: CalendarDays,
  planned: CalendarClock,
  label: Tag,
  project: Folder,
  estimate: Timer,
  repeat: Repeat,
};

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
      {found.map(({ kind, text, value, label: named }) => {
        const Icon = kind === "priority" ? null : ICONS[kind];
        const label =
          kind === "due"
            ? formatTaskDate(value)
            : kind === "planned"
              ? `Plan ${formatTaskDate(value)}`
              : kind === "estimate"
                ? `${value} min`
                : kind === "priority"
                  ? PRIORITY_LABELS[value as IssuePriority]
                  : (named ?? value);
        return (
          <li key={`${kind}:${text}`}>
            {Icon ? (
              <Icon {...icon} />
            ) : (
              <TaskPriorityIcon value={value as IssuePriority} />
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
