import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Download,
  PanelLeft,
  Plus,
  Sun,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { WorkspaceTopBar } from "@/components/shell/workspace-top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { colorForText } from "@/features/calendar/calendar-color";
import {
  EventDialog,
  eventNote,
  newEvent,
  nextHour,
} from "@/features/calendar/event-dialog";
import {
  type CalendarItem,
  dateOfDay,
  ITEM_KINDS,
  KIND_LABELS,
  monthOf,
  moveMonth,
  weekOf,
} from "@/features/calendar/items";
import { MonthView } from "@/features/calendar/month-view";
import { TodayPage } from "@/features/calendar/today-page";
import type { RecentNote } from "@/features/calendar/today-sections";
import { useCalendar } from "@/features/calendar/use-calendar";
import { WeekView } from "@/features/calendar/week-view";
import { requestNoteLine } from "@/features/editor/note-heading-requests";
import { collectSupportedFilePaths } from "@/features/file-tree/types";
import { useFocus } from "@/features/focus/provider";
import { useLocalDay } from "@/features/journal/use-local-day";
import { useSettings } from "@/features/settings/settings-provider";
import { copper } from "@/lib/copper";
import { indexSavedFile } from "@/lib/copper/index-saved";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import {
  type CalendarEvent,
  type EventDraft,
  moveDay,
} from "../../../shared/calendar";
import { localDay } from "../../../shared/local-day";
import { calendarFolderOf } from "../../../shared/preferences";
import type { TodayLayout } from "../../../shared/today-sections";
import "./calendar.css";

const VIEWS = ["Today", "Week", "Month"] as const;
type View = (typeof VIEWS)[number];
const VIEW_ICONS = { Today: Sun, Week: CalendarRange, Month: CalendarDays };

const storeKey = (vaultId: string) => `copper:calendar:${vaultId}`;
function stored(vaultId: string): { view: View; hidden: string[] } {
  try {
    const value = JSON.parse(localStorage.getItem(storeKey(vaultId)) ?? "{}");
    return {
      view: VIEWS.includes(value.view) ? value.view : "Today",
      hidden: Array.isArray(value.hidden) ? value.hidden.map(String) : [],
    };
  } catch {
    return { view: "Today", hidden: [] };
  }
}

/** Events, due work, time blocks and Journal entries by day. */
export function CalendarWorkspace({
  vaultId,
  collapsed,
  toggle,
  recent,
  onOpenNote,
  onOpenLink,
  onOpenIssue,
  onDailyNote,
  onReview,
  todayLayout,
  onTodayLayout,
}: {
  vaultId: string;
  collapsed: boolean;
  toggle: () => void;
  recent: readonly RecentNote[];
  onOpenNote: (path: string) => void;
  /** Opens the note that a link means. False when there is none. */
  onOpenLink: (target: string) => boolean;
  onOpenIssue: (id: string) => void;
  onDailyNote: () => void;
  onReview?: () => void;
  /** Which sections Today shows. */
  todayLayout?: TodayLayout;
  onTodayLayout?: (layout: TodayLayout) => void;
}) {
  const today = localDay(useLocalDay());
  const settings = useSettings();
  const focus = useFocus();
  const [first] = useState(() => stored(vaultId));
  const [view, setView] = useState<View>(first.view);
  const [hiddenList, setHidden] = useState(first.hidden);
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState<{
    event?: CalendarEvent;
    draft: EventDraft;
  }>();
  const hidden = useMemo(() => new Set(hiddenList), [hiddenList]);
  useEffect(() => {
    localStorage.setItem(
      storeKey(vaultId),
      JSON.stringify({ view, hidden: hiddenList }),
    );
  }, [vaultId, view, hiddenList]);
  useEffect(() => {
    const key = `calendar-today:${vaultId}`;
    function show() {
      if (!sessionStorage.getItem(key)) return;
      sessionStorage.removeItem(key);
      setView("Today");
    }
    show();
    window.addEventListener("calendar-today", show);
    return () => window.removeEventListener("calendar-today", show);
  }, [vaultId]);

  const openingNote = useRef(false);
  const moved = useRef<{ held: Element; key: string }>(undefined);

  const days = view === "Month" ? monthOf(day) : weekOf(day);
  const from = view === "Today" ? today : (days[0] ?? day);
  const to = view === "Today" ? moveDay(today, 7) : (days.at(-1) ?? day);
  const calendar = useCalendar(vaultId, from, to, hidden);

  function open(item: CalendarItem) {
    if (item.kind === "event")
      setEditing({ event: item.event, draft: item.event });
    else if (item.kind === "issue") onOpenIssue(item.issue.id);
    else if (item.kind === "journal") onOpenNote(item.entry.path);
    else if (item.kind === "block") focus?.open("Today");
    else {
      requestNoteLine(vaultId, item.todo.path, item.todo);
      onOpenNote(item.todo.path);
    }
  }
  const add = (at = view === "Today" ? nextHour() : `${day}T09:00`) =>
    setEditing({ draft: newEvent(at) });

  async function openNoteOf(event: CalendarEvent) {
    // A second click must not make a second note.
    if (openingNote.current) return;
    openingNote.current = true;
    try {
      let path = calendar.notes.find(({ uid }) => uid === event.uid)?.path;
      if (!path) {
        const note = eventNote(
          event,
          calendarFolderOf(settings),
          collectSupportedFilePaths(await copper.files.tree(vaultId)),
        );
        path = note.path;
        await copper.files.createFile(vaultId, path, note.contents);
        await indexSavedFile(vaultId, path);
        await calendar.refresh();
      }
      setEditing(undefined);
      onOpenNote(path);
    } catch (cause) {
      showNotice({ text: `Couldn’t open the note: ${messageOf(cause)}` });
    } finally {
      openingNote.current = false;
    }
  }
  /** An item goes to another cell, and the focus goes with it. */
  function moveItem(item: CalendarItem, target: string) {
    const held = document.activeElement?.closest("[data-item]");
    moved.current = held ? { held, key: item.key } : undefined;
    void calendar.move(item, target);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the items change their place
  useEffect(() => {
    if (!moved.current || moved.current.held.isConnected) return;
    document
      .querySelector<HTMLElement>(
        `[data-item="${CSS.escape(moved.current.key)}"]`,
      )
      ?.focus();
    moved.current = undefined;
  }, [calendar.items]);
  const step = (by: number) =>
    setDay(view === "Month" ? moveMonth(day, by) : moveDay(day, by * 7));
  const flip = (name: string) =>
    setHidden(
      hidden.has(name)
        ? hiddenList.filter((one) => one !== name)
        : [...hiddenList, name],
    );
  const title =
    view === "Today"
      ? "Today"
      : view === "Month"
        ? dateOfDay(day).toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })
        : `${dateOfDay(from).toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${dateOfDay(to).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;

  return (
    <section
      className="focus-space copper-calendar"
      aria-label="Calendar workspace"
    >
      {collapsed ? null : (
        <aside>
          <div className="copper-header-row" data-copper-drag-region>
            <strong>Calendar</strong>
            <Tooltip content="Hide left sidebar">
              <IconButton label="Hide left sidebar" onClick={toggle}>
                <PanelLeft size={16} />
              </IconButton>
            </Tooltip>
          </div>
          {VIEWS.map((name) => {
            const Icon = VIEW_ICONS[name];
            return (
              <button
                type="button"
                className="copper-nav-item"
                data-selected={view === name}
                aria-pressed={view === name}
                key={name}
                onClick={() => setView(name)}
              >
                <Icon size={16} strokeWidth={1.75} />
                {name}
              </button>
            );
          })}
          <fieldset className="copper-calendar-shown">
            <legend>Show</legend>
            {ITEM_KINDS.map((kind) => (
              <label key={kind}>
                <input
                  type="checkbox"
                  checked={!hidden.has(kind)}
                  onChange={() => flip(kind)}
                />
                {KIND_LABELS[kind]}
              </label>
            ))}
          </fieldset>
          {calendar.files.length > 1 && !hidden.has("event") ? (
            <fieldset className="copper-calendar-shown">
              <legend>Calendars</legend>
              {calendar.files.map((file) => (
                <label key={file} title={file}>
                  <input
                    type="checkbox"
                    checked={!hidden.has(file)}
                    style={{
                      accentColor: `var(--pill-${colorForText(file)}-fg)`,
                    }}
                    onChange={() => flip(file)}
                  />
                  <span>{fileStem(file)}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <span className="copper-header-spacer" />
          <button
            type="button"
            className="copper-nav-item"
            onClick={() =>
              void calendar.change(async () => {
                const done = await copper.calendar.importFile(vaultId);
                if (done)
                  showNotice({
                    text: `${done.events} ${done.events === 1 ? "event" : "events"} imported to ${done.file}.`,
                  });
              })
            }
          >
            <Download size={16} strokeWidth={1.75} />
            Import a calendar…
          </button>
          <button
            type="button"
            className="copper-nav-item"
            disabled={!calendar.files.length}
            onClick={() =>
              void calendar.change(async () => {
                if (await copper.calendar.exportFile(vaultId))
                  showNotice({ text: "The calendar is exported." });
              })
            }
          >
            <Upload size={16} strokeWidth={1.75} />
            Export the calendar…
          </button>
        </aside>
      )}
      <div className="focus-main">
        <WorkspaceTopBar
          title={title}
          firstVisible={collapsed}
          onRestoreSidebar={collapsed ? toggle : undefined}
          actions={
            <>
              {view === "Today" ? null : (
                <>
                  <button
                    type="button"
                    className="copper-text-button"
                    onClick={() => setDay(today)}
                  >
                    Today
                  </button>
                  <Tooltip content={`Previous ${view.toLowerCase()}`}>
                    <IconButton
                      label={`Previous ${view.toLowerCase()}`}
                      onClick={() => step(-1)}
                    >
                      <ChevronLeft size={16} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip content={`Next ${view.toLowerCase()}`}>
                    <IconButton
                      label={`Next ${view.toLowerCase()}`}
                      onClick={() => step(1)}
                    >
                      <ChevronRight size={16} />
                    </IconButton>
                  </Tooltip>
                </>
              )}
              <Tooltip content="New event">
                <IconButton label="New event" onClick={() => add()}>
                  <Plus size={16} />
                </IconButton>
              </Tooltip>
            </>
          }
        />
        {calendar.problems.length || calendar.failed ? (
          <p role="alert" className="copper-calendar-problem">
            {calendar.failed
              ? messageOf(calendar.failed)
              : `Copper can’t read ${calendar.problems.join(", ")}.`}
          </p>
        ) : null}
        {view === "Today" ? (
          <div className="copper-scroll focus-scroll">
            <TodayPage
              vaultId={vaultId}
              layout={todayLayout}
              onLayout={onTodayLayout}
              onReview={onReview}
              onOpenIssue={onOpenIssue}
              today={today}
              items={calendar.items}
              recent={recent}
              onOpen={open}
              onMove={moveItem}
              onFinish={(item) => void calendar.finish(item)}
              onAdd={() => add()}
              onDailyNote={onDailyNote}
              onOpenNote={onOpenNote}
            />
          </div>
        ) : view === "Month" ? (
          <MonthView
            day={day}
            today={today}
            items={calendar.items}
            onDay={setDay}
            onOpen={open}
            onOpenDay={(one) => {
              setDay(one);
              setView("Week");
            }}
            onAdd={(one) => add(`${one}T09:00`)}
            onMove={moveItem}
          />
        ) : (
          <WeekView
            days={days}
            today={today}
            items={calendar.items}
            onOpen={open}
            onAdd={add}
            onMove={moveItem}
          />
        )}
      </div>
      {editing ? (
        <EventDialog
          event={editing.event}
          draft={editing.draft}
          files={calendar.files}
          note={
            calendar.notes.find(({ uid }) => uid === editing.event?.uid)?.path
          }
          onSave={(draft, only, file) =>
            calendar.change(() =>
              editing.event
                ? copper.calendar.update(vaultId, editing.event, draft, only)
                : copper.calendar.create(vaultId, draft, file),
            )
          }
          onDelete={(only) =>
            calendar.change(async () => {
              if (editing.event)
                await copper.calendar.remove(vaultId, editing.event, only);
            })
          }
          onOpenNote={() => {
            if (editing.event) void openNoteOf(editing.event);
          }}
          onOpenLink={(target) => {
            if (onOpenLink(target)) setEditing(undefined);
            else showNotice({ text: `There is no note called “${target}”.` });
          }}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </section>
  );
}
