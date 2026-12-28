import {
  BookOpenText,
  CalendarDays,
  FolderOpen,
  NotebookPen,
  Settings,
  SquareKanban,
  Timer,
} from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";

export function ActivityRail({
  platform,
  focusActive,
  onOpenFocus,
  calendarActive,
  onOpenCalendar,
  notesActive = true,
  tasksActive = false,
  tasksWaiting = 0,
  journalActive = false,
  settingsActive = false,
  onOpenNotes,
  onOpenTasks,
  onOpenJournal,
  onOpenVault,
  onOpenSettings,
}: {
  platform?: string;
  focusActive?: boolean;
  onOpenFocus?: () => void;
  calendarActive?: boolean;
  onOpenCalendar?: () => void;
  notesActive?: boolean;
  tasksActive?: boolean;
  /** Issues that wait for an answer of the user. */
  tasksWaiting?: number;
  journalActive?: boolean;
  settingsActive?: boolean;
  onOpenNotes?: () => void;
  onOpenTasks?: () => void;
  onOpenJournal?: () => void;
  onOpenVault: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <aside className="copper-activity-rail" aria-label="Workspace">
      <div
        className="copper-activity-rail-header"
        data-platform={platform}
        data-copper-drag-region
      />
      <div className="copper-activity-rail-modes">
        <Tooltip content="Notes" side="right">
          <IconButton
            label="Notes"
            aria-pressed={notesActive}
            onClick={onOpenNotes}
          >
            <NotebookPen size={16} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
        <Tooltip
          content={
            tasksWaiting ? `Tasks · ${tasksWaiting} waiting on you` : "Tasks"
          }
          side="right"
        >
          <IconButton
            label="Tasks"
            aria-pressed={tasksActive}
            onClick={onOpenTasks}
          >
            <SquareKanban size={16} strokeWidth={1.75} />
            {tasksWaiting ? (
              <span className="copper-rail-badge" aria-hidden>
                {Math.min(tasksWaiting, 99)}
              </span>
            ) : null}
          </IconButton>
        </Tooltip>
        <Tooltip content="Journal" side="right">
          <IconButton
            label="Journal"
            aria-pressed={journalActive}
            onClick={onOpenJournal}
          >
            <BookOpenText size={16} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
        {onOpenCalendar && (
          <Tooltip content="Calendar" side="right">
            <IconButton
              label="Calendar"
              aria-pressed={calendarActive}
              onClick={onOpenCalendar}
            >
              <CalendarDays size={16} strokeWidth={1.75} />
            </IconButton>
          </Tooltip>
        )}
        {onOpenFocus && (
          <Tooltip content="Focus" side="right">
            <IconButton
              label="Focus"
              aria-pressed={focusActive}
              onClick={onOpenFocus}
            >
              <Timer size={16} strokeWidth={1.75} />
            </IconButton>
          </Tooltip>
        )}
      </div>
      <span className="copper-header-spacer" data-copper-drag-region />
      <Tooltip content="Open another Vault" side="right">
        <IconButton label="Open another Vault" onClick={onOpenVault}>
          <FolderOpen size={16} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>
      <Tooltip content="Settings" side="right">
        <IconButton
          label="Open settings"
          aria-pressed={settingsActive}
          onClick={onOpenSettings}
        >
          <Settings size={16} strokeWidth={1.75} />
        </IconButton>
      </Tooltip>
    </aside>
  );
}
