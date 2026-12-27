import * as Popover from "@radix-ui/react-popover";
import { CalendarPlus, NotebookPen, SlidersHorizontal } from "lucide-react";
import { SortList } from "@/components/ui/sort-list";
import { dateOfDay } from "@/features/calendar/items";
import {
  TODAY_SECTIONS,
  type TodayContext,
} from "@/features/calendar/today-sections";
import {
  normalizeTodayLayout,
  reorderSections,
  sectionOrder,
  showSection,
  type TodayLayout,
} from "../../../shared/today-sections";

const KNOWN = TODAY_SECTIONS.map(({ id }) => id);
const FIRST = normalizeTodayLayout(undefined);

/** The day at a glance, with the sections that the user wants to see. */
export function TodayPage({
  layout = FIRST,
  onLayout,
  onAdd,
  onDailyNote,
  ...context
}: TodayContext & {
  layout?: TodayLayout;
  /** Without it, the sections can’t be arranged. */
  onLayout?: (layout: TodayLayout) => void;
  onAdd: () => void;
  onDailyNote: () => void;
}) {
  const sections = sectionOrder(layout, KNOWN).flatMap(
    (id) => TODAY_SECTIONS.find((section) => section.id === id) ?? [],
  );
  const shown = sections.filter(({ id }) => !layout.hidden.includes(id));
  return (
    <article className="copper-today">
      <header>
        <h1>
          {dateOfDay(context.today).toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </h1>
        <button type="button" onClick={onDailyNote}>
          <NotebookPen size={14} aria-hidden /> Today’s note
        </button>
        <button type="button" onClick={onAdd}>
          <CalendarPlus size={14} aria-hidden /> New event
        </button>
        {onLayout ? (
          <Popover.Root>
            <Popover.Trigger asChild>
              <button type="button">
                <SlidersHorizontal size={14} aria-hidden /> Customize
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                className="copper-task-popover copper-today-customize"
                align="end"
                sideOffset={5}
                collisionPadding={8}
                aria-label="Show on Today"
              >
                <strong>Show on Today</strong>
                <SortList
                  label="Sections of Today"
                  items={sections.map(({ id, title }) => ({ id, name: title }))}
                  onOrder={(ids) =>
                    onLayout(reorderSections(layout, KNOWN, ids))
                  }
                >
                  {({ id, name }) => (
                    <label>
                      <span>{name}</span>
                      <input
                        type="checkbox"
                        checked={!layout.hidden.includes(id)}
                        onChange={(event) =>
                          onLayout(
                            showSection(layout, id, event.target.checked),
                          )
                        }
                      />
                    </label>
                  )}
                </SortList>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        ) : null}
      </header>
      {shown.length ? (
        <div className="copper-today-columns">
          {shown.map(({ id, View }) => (
            <View key={id} {...context} hidden={layout.hidden} />
          ))}
        </div>
      ) : (
        <p>Choose what to show here with Customize.</p>
      )}
    </article>
  );
}
