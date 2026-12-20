import {
  Archive,
  CalendarDays,
  Hash,
  Inbox,
  ListTodo,
  Pin,
} from "lucide-react";
import type { CSSProperties, MouseEvent } from "react";
import { TitleRegion } from "@/components/shell/title-region";
import type {
  JournalActivity,
  JournalTagNode,
} from "@/features/journal/journal-model";
import { JOURNAL_VIEW_LABELS } from "@/features/journal/journal-model";
import type { JournalTabTarget, JournalView } from "@/lib/copper/settings";

const VIEW_ICONS = {
  all: Inbox,
  today: CalendarDays,
  pinned: Pin,
  open: ListTodo,
  archived: Archive,
} satisfies Record<JournalView, unknown>;

const WEEKDAY_LABELS = ["Sun", "", "Tue", "", "Thu", "", "Sat"];

export type JournalOpenMode = "current" | "tab";

function openMode(event: MouseEvent): JournalOpenMode {
  return event.metaKey || event.ctrlKey ? "tab" : "current";
}

export function JournalHeatmap({ activity }: { activity: JournalActivity }) {
  return (
    <figure className="copper-journal-heatmap">
      <figcaption className="sr-only">
        {`${activity.activeDays} days with entries in the last ${activity.weeks.length} weeks`}
      </figcaption>
      <div
        className="copper-journal-heatmap-grid"
        style={{ "--journal-weeks": activity.weeks.length } as CSSProperties}
        aria-hidden
      >
        {activity.months.map((month) => (
          <span
            key={`${month.label}-${month.week}`}
            className="copper-journal-heatmap-month"
            style={{ gridColumn: `${month.week + 2} / span 3`, gridRow: 1 }}
          >
            {month.label}
          </span>
        ))}
        {WEEKDAY_LABELS.map((label, index) => (
          <span
            key={`weekday-${index.toString()}`}
            className="copper-journal-heatmap-weekday"
            style={{ gridColumn: 1, gridRow: index + 2 }}
          >
            {label}
          </span>
        ))}
        {activity.weeks.map((week, weekIndex) =>
          week.map((cell, dayIndex) => (
            <span
              key={
                cell?.day ??
                `empty-${weekIndex.toString()}-${dayIndex.toString()}`
              }
              className="copper-journal-heat-cell"
              data-level={cell?.level}
              data-empty={cell ? undefined : true}
              title={
                cell
                  ? `${cell.count} ${cell.count === 1 ? "entry" : "entries"} on ${cell.day}`
                  : undefined
              }
              style={{ gridColumn: weekIndex + 2, gridRow: dayIndex + 2 }}
            />
          )),
        )}
      </div>
    </figure>
  );
}

export function JournalSidebar({
  platform,
  vaultName,
  leftCollapsed,
  onToggleLeft,
  activity,
  counts,
  tags,
  target,
  onOpen,
}: {
  platform?: string;
  vaultName?: string;
  leftCollapsed: boolean;
  onToggleLeft: () => void;
  activity: JournalActivity;
  counts: Record<JournalView, number>;
  tags: JournalTagNode[];
  target: JournalTabTarget;
  onOpen: (target: JournalTabTarget, mode: JournalOpenMode) => void;
}) {
  return (
    <aside
      className="copper-pane copper-pane-left copper-pane-journal-nav"
      aria-label="Journal navigation"
    >
      <TitleRegion
        platform={platform}
        vaultName={vaultName}
        label="Journal"
        leftCollapsed={leftCollapsed}
        onToggleLeft={onToggleLeft}
      />
      <div className="copper-scroll copper-journal-navigation-body">
        <section className="copper-journal-overview" aria-label="Activity">
          <dl className="copper-journal-stats">
            <div>
              <dt>Entries</dt>
              <dd>{activity.total}</dd>
            </div>
            <div>
              <dt>Tags</dt>
              <dd>{activity.tagCount}</dd>
            </div>
            <div>
              <dt>Day streak</dt>
              <dd>{activity.streak}</dd>
            </div>
          </dl>
          <JournalHeatmap activity={activity} />
        </section>
        <nav aria-label="Journal views">
          <ul className="copper-nav-list">
            {(Object.keys(JOURNAL_VIEW_LABELS) as JournalView[]).map((view) => {
              const Icon = VIEW_ICONS[view];
              return (
                <li key={view}>
                  <button
                    type="button"
                    className="copper-nav-item"
                    data-selected={
                      target.kind === "view" && target.view === view
                    }
                    aria-current={
                      target.kind === "view" && target.view === view
                        ? "page"
                        : undefined
                    }
                    onClick={(event) =>
                      onOpen({ kind: "view", view }, openMode(event))
                    }
                  >
                    <Icon size={14} strokeWidth={1.75} aria-hidden />
                    <span className="copper-nav-item-label">
                      {JOURNAL_VIEW_LABELS[view]}
                    </span>
                    <span className="copper-nav-count">{counts[view]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="copper-section-heading">
          <span className="copper-section-label">
            <Hash size={13} aria-hidden /> Tags
          </span>
        </div>
        {tags.length ? (
          <ul className="copper-nav-list copper-journal-tag-list">
            {tags.map((node) => (
              <li key={node.tag}>
                <button
                  type="button"
                  className="copper-nav-item"
                  data-selected={
                    target.kind === "tag" && target.tag === node.tag
                  }
                  aria-current={
                    target.kind === "tag" && target.tag === node.tag
                      ? "page"
                      : undefined
                  }
                  style={{
                    paddingInlineStart: `calc(var(--left-row-inset) + ${node.depth * 14}px)`,
                  }}
                  title={`#${node.tag}`}
                  onClick={(event) =>
                    onOpen({ kind: "tag", tag: node.tag }, openMode(event))
                  }
                >
                  <span className="copper-journal-hash" aria-hidden>
                    #
                  </span>
                  <span className="copper-nav-item-label">{node.name}</span>
                  <span className="copper-nav-count">{node.count}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="copper-journal-sidebar-empty">
            Add <code>#tags</code> to entries to group them here.
          </p>
        )}
      </div>
    </aside>
  );
}
