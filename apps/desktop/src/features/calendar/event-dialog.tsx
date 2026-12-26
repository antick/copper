import { useId, useRef, useState } from "react";
import { DateField } from "@/components/ui/date-field";
import {
  SettingsButton,
  SettingsSelect,
} from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { fileStem } from "@/lib/paths";
import {
  type CalendarEvent,
  dayOf,
  type EventDraft,
  instantOfTime,
  isWholeDay,
  minutesBetween,
  moveDay,
  moveTime,
  repeatLabel,
} from "../../../shared/calendar";
import { localDay } from "../../../shared/local-day";
import { wikiLinkParts } from "../../../shared/note-links";

const REPEATS = [
  ["", "Does not repeat"],
  ["FREQ=DAILY", "Every day"],
  ["FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "Every weekday"],
  ["FREQ=WEEKLY", "Every week"],
  ["FREQ=WEEKLY;INTERVAL=2", "Every 2 weeks"],
  ["FREQ=MONTHLY", "Every month"],
  ["FREQ=YEARLY", "Every year"],
] as const;
const REMINDERS = [
  ["", "No reminder"],
  ["0", "At the start"],
  ["5", "5 minutes before"],
  ["10", "10 minutes before"],
  ["30", "30 minutes before"],
  ["60", "1 hour before"],
  ["1440", "1 day before"],
  ["10080", "1 week before"],
] as const;

const UNTIL = /;?UNTIL=(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/i;
/** A rule and its last day, which has a field of its own. */
export function splitRepeat(repeat: string | null) {
  const match = UNTIL.exec(repeat ?? "");
  const day = match?.slice(1, 4).join("-") ?? "";
  return {
    rule: (repeat ?? "").replace(UNTIL, ""),
    until: match?.[7]
      ? localDay(new Date(`${day}T${match.slice(4, 7).join(":")}Z`))
      : day,
  };
}
export function joinRepeat(rule: string, until: string, whole: boolean) {
  if (!rule) return null;
  if (!until) return rule;
  // Everything on the last day still belongs to the series.
  const last = whole
    ? until.replaceAll("-", "")
    : new Date(instantOfTime(`${until}T23:59`))
        .toISOString()
        .replace(/[-:]|\.\d{3}/g, "");
  return `${rule.replace(/;?COUNT=\d+/i, "")};UNTIL=${last}`;
}

export function newEvent(at: string): EventDraft {
  const whole = isWholeDay(at);
  return {
    title: "",
    start: at,
    end: whole ? at : moveTime(at, 60),
    repeat: null,
    place: "",
    notes: "",
    remind: whole ? null : 10,
  };
}

export function EventDialog({
  event,
  draft: given,
  files,
  note,
  onSave,
  onDelete,
  onOpenNote,
  onOpenLink,
  onClose,
}: {
  /** The event that is changed, or nothing for a new one. */
  event?: CalendarEvent;
  draft: EventDraft;
  files: readonly string[];
  /** Path of the note that belongs to the event. */
  note?: string;
  onSave: (draft: EventDraft, only: boolean, file?: string) => Promise<boolean>;
  onDelete: (only: boolean) => Promise<boolean>;
  onOpenNote: () => void;
  onOpenLink: (target: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(given);
  const [only, setOnly] = useState(true);
  const [file, setFile] = useState("");
  /** The calendar on screen is always the one that gets the event. */
  const shownFile =
    file || files.find((one) => /(^|\/)Events\.ics$/i.test(one)) || files[0];
  const pickFile = !event && files.length > 1;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const whole = isWholeDay(draft.start);
  const series = Boolean(event?.repeat);
  const { rule, until } = splitRepeat(draft.repeat);
  const set = (change: Partial<EventDraft>) => {
    setError("");
    setDraft({ ...draft, ...change });
  };
  /** The end follows the start, so an event keeps its length. */
  function setStart(start: string) {
    if (start.length < 10) return;
    set({
      start,
      end: moveTime(start, minutesBetween(draft.start, draft.end)),
    });
  }
  const links = [...draft.notes.matchAll(/\[\[([^[\]\n]+)\]\]/g)].map(
    ([, inner = ""]) => wikiLinkParts(inner).note,
  );
  async function run(work: () => Promise<boolean>) {
    if (busy) return;
    setBusy(true);
    if (await work()) onClose();
    else setBusy(false);
  }
  function save() {
    if (!draft.title.trim()) {
      field.current?.focus();
      return setError("Give the event a name.");
    }
    if (draft.end < draft.start)
      return setError("The end is before the start.");
    void run(() =>
      onSave(draft, series && only, pickFile ? shownFile : undefined),
    );
  }
  const time = (name: "start" | "end", label: string) => (
    <div className="copper-event-time">
      <label htmlFor={`${id}-${name}`}>{label}</label>
      <DateField
        id={`${id}-${name}`}
        value={dayOf(draft[name])}
        onChange={(day) => {
          if (!day) return;
          const next = `${day}${draft[name].slice(10)}`;
          if (name === "start") setStart(next);
          else set({ end: next });
        }}
      />
      {whole ? null : (
        <input
          type="time"
          aria-label={`${label} time`}
          value={draft[name].slice(11)}
          onChange={({ target }) => {
            if (!target.value) return;
            const next = `${dayOf(draft[name])}T${target.value}`;
            if (name === "start") setStart(next);
            else set({ end: next });
          }}
        />
      )}
    </div>
  );
  return (
    <SettingsDialog
      title={event ? "Event" : "New event"}
      description={
        event
          ? `Saved in ${event.file}.`
          : "Copper saves it in a calendar file that other apps can open too."
      }
      open
      initialFocusRef={field}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <form
        className="copper-file-name-form copper-event-form"
        onSubmit={(submit) => {
          submit.preventDefault();
          save();
        }}
      >
        <label className="copper-file-name-field">
          Name
          <input
            ref={field}
            value={draft.title}
            maxLength={300}
            aria-invalid={error && !draft.title.trim() ? true : undefined}
            onChange={({ target }) => set({ title: target.value })}
          />
        </label>
        <label className="copper-clip-pictures">
          <input
            type="checkbox"
            checked={whole}
            onChange={({ target }) =>
              set(
                target.checked
                  ? { start: dayOf(draft.start), end: dayOf(draft.end) }
                  : {
                      start: `${draft.start}T09:00`,
                      end: `${draft.end}T10:00`,
                    },
              )
            }
          />
          Whole day
        </label>
        <div className="copper-event-times">
          {time("start", "Starts")}
          {time("end", "Ends")}
        </div>
        <div className="copper-event-times">
          <div className="copper-file-name-field">
            <label htmlFor={`${id}-repeat`}>Repeats</label>
            <SettingsSelect
              id={`${id}-repeat`}
              disabled={series && only}
              title={
                series && only
                  ? "Choose “All events of the series” to change this"
                  : undefined
              }
              value={rule}
              onChange={({ target }) =>
                set({ repeat: joinRepeat(target.value, until, whole) })
              }
            >
              {REPEATS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
              {REPEATS.some(([value]) => value === rule) ? null : (
                <option value={rule}>{repeatLabel(rule)}</option>
              )}
            </SettingsSelect>
          </div>
          {rule ? (
            <div className="copper-event-time">
              <label htmlFor={`${id}-until`}>Until</label>
              <DateField
                id={`${id}-until`}
                value={until}
                onChange={(day) =>
                  set({ repeat: joinRepeat(rule, day, whole) })
                }
              />
            </div>
          ) : null}
          <div className="copper-file-name-field">
            <label htmlFor={`${id}-remind`}>Reminder</label>
            <SettingsSelect
              id={`${id}-remind`}
              value={draft.remind ?? ""}
              onChange={({ target }) =>
                set({
                  remind: target.value === "" ? null : Number(target.value),
                })
              }
            >
              {REMINDERS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
              {REMINDERS.some(
                ([value]) => value === String(draft.remind ?? ""),
              ) ? null : (
                <option value={String(draft.remind)}>
                  {draft.remind} minutes before
                </option>
              )}
            </SettingsSelect>
          </div>
        </div>
        <label className="copper-file-name-field">
          Place
          <input
            value={draft.place}
            onChange={({ target }) => set({ place: target.value })}
          />
        </label>
        <label className="copper-file-name-field">
          Notes
          <textarea
            rows={3}
            value={draft.notes}
            placeholder="[[A note]] makes a link"
            onChange={({ target }) => set({ notes: target.value })}
          />
        </label>
        {links.length ? (
          <div className="copper-event-links">
            {[...new Set(links)].map((target) => (
              <button
                key={target}
                type="button"
                className="copper-text-button"
                onClick={() => onOpenLink(target)}
              >
                {target}
              </button>
            ))}
          </div>
        ) : null}
        {pickFile ? (
          <div className="copper-file-name-field">
            <label htmlFor={`${id}-calendar`}>Calendar</label>
            <SettingsSelect
              id={`${id}-calendar`}
              value={shownFile}
              onChange={({ target }) => setFile(target.value)}
            >
              {files.map((one) => (
                <option key={one} value={one}>
                  {fileStem(one)}
                </option>
              ))}
            </SettingsSelect>
          </div>
        ) : null}
        {event && series ? (
          <fieldset className="copper-event-scope">
            <legend>Change or delete</legend>
            {[true, false].map((one) => (
              <label key={String(one)}>
                <input
                  type="radio"
                  name={`${id}-scope`}
                  checked={only === one}
                  onChange={() => setOnly(one)}
                />
                {one ? "Only this event" : "All events of the series"}
              </label>
            ))}
          </fieldset>
        ) : null}
        {event?.unknownZone ? (
          <p className="copper-event-note">
            The file doesn’t explain the time zone “{event.unknownZone}”, so
            these times can be wrong on this computer.
          </p>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          {event ? (
            <>
              <button
                type="button"
                className="copper-text-button"
                disabled={busy}
                onClick={() => void run(() => onDelete(series && only))}
              >
                Delete
              </button>
              <button
                type="button"
                className="copper-text-button"
                onClick={onOpenNote}
              >
                {note ? "Open its note" : "New note for it"}
              </button>
              <span className="copper-header-spacer" />
            </>
          ) : null}
          <button
            type="button"
            className="copper-text-button"
            onClick={onClose}
          >
            Cancel
          </button>
          <SettingsButton type="submit" disabled={busy}>
            {event ? "Save" : "Add event"}
          </SettingsButton>
        </footer>
      </form>
    </SettingsDialog>
  );
}

/** Name and first text of a note for an event. */
export function eventNote(event: CalendarEvent, folder: string) {
  const name = event.title.replace(/[\\/:*?"<>|#^[\]]+/g, " ").trim();
  return {
    path: `${folder}/${dayOf(event.start)} ${name || "Event"}.md`,
    contents: `---\nevent: ${JSON.stringify(event.uid)}\ndate: ${dayOf(event.start)}\n---\n\n# ${event.title}\n\n`,
  };
}
/** The next full hour, where a new event starts. */
export function nextHour(now = new Date()) {
  const today = localDay(now);
  const hour = now.getHours() + 1;
  return hour > 23
    ? `${moveDay(today, 1)}T09:00`
    : `${today}T${String(hour).padStart(2, "0")}:00`;
}
