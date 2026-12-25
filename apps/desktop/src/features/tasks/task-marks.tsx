import type {
  IssuePriority,
  IssueStatus,
  WorkflowCategory,
} from "@/lib/copper/tasks";

const CATEGORY: Record<string, WorkflowCategory> = {
  backlog: "unstarted",
  todo: "unstarted",
  in_progress: "started",
  in_review: "started",
  done: "completed",
  canceled: "canceled",
};
/** How full the circle of a started status is. */
const PROGRESS: Record<string, number> = { in_progress: 0.5, in_review: 0.75 };
const RING = 2 * Math.PI * 2.5;

/** A status as a circle that fills up. A label beside it says the name. */
export function StatusMark({
  value,
  category = CATEGORY[value] ?? "unstarted",
  size = 14,
}: {
  value: IssueStatus;
  /** Needed for the columns people add to a project. */
  category?: WorkflowCategory;
  size?: number;
}) {
  return (
    <svg
      className="copper-status-mark"
      data-status={value}
      data-category={category}
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
    >
      {category === "completed" || category === "canceled" ? (
        <>
          <circle cx="7" cy="7" r="6.5" fill="currentColor" />
          <path
            className="copper-status-mark-cut"
            d={
              category === "completed"
                ? "M4.2 7.2 6.2 9.2 9.9 5.2"
                : "M5 5 9 9M9 5 5 9"
            }
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle
            cx="7"
            cy="7"
            r="5.75"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray={value === "backlog" ? "1.6 1.4" : undefined}
          />
          {category === "started" ? (
            <circle
              cx="7"
              cy="7"
              r="2.5"
              stroke="currentColor"
              strokeWidth="5"
              transform="rotate(-90 7 7)"
              strokeDasharray={`${RING * (PROGRESS[value] ?? 0.5)} ${RING}`}
            />
          ) : null}
        </>
      )}
    </svg>
  );
}

const BARS: Record<string, number> = { low: 1, medium: 2, high: 3 };

/** A priority as bars that rise with it, or a sign for urgent work. */
export function PriorityMark({ value }: { value: IssuePriority }) {
  return (
    <svg
      className="copper-task-priority-icon"
      data-priority={value}
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="currentColor"
      aria-hidden="true"
    >
      {value === "urgent" ? (
        <path
          fillRule="evenodd"
          d="M3 1h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2Zm3.1 2.8.3 4.2h1.2l.3-4.2H6.1ZM7 9.1a.95.95 0 1 0 0 1.9.95.95 0 0 0 0-1.9Z"
        />
      ) : value === "none" ? (
        [1.5, 5.75, 10].map((x) => (
          <rect key={x} x={x} y="6.25" width="2.5" height="1.5" rx=".5" />
        ))
      ) : (
        [0, 1, 2].map((bar) => (
          <rect
            key={bar}
            x={1.5 + bar * 4}
            y={8.5 - bar * 3}
            width="3"
            height={4 + bar * 3}
            rx=".75"
            opacity={bar < (BARS[value] ?? 0) ? 1 : 0.28}
          />
        ))
      )}
    </svg>
  );
}
