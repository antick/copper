import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { dateOfDay, weekOf } from "@/features/calendar/items";
import { crossSections, LazyEditor } from "@/features/combined/lazy-editor";
import { dailyPathOf } from "@/features/daily-week/daily-note";
import { NewDay } from "@/features/daily-week/new-day";
import { UnsavedDays } from "@/features/daily-week/unsaved-days";
import {
  hasDocumentDraft,
  onDraftChange,
} from "@/features/editor/document-drafts";
import { useLocalDay } from "@/features/journal/use-local-day";
import { useSettings } from "@/features/settings/settings-provider";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import { moveDay } from "../../../shared/calendar";
import { DOCUMENT_NOT_FOUND_CODE } from "../../../shared/document-save";
import { localDay } from "../../../shared/local-day";
import "../combined/combined.css";
import "./week.css";

function rangeLabel(days: readonly string[], today: string) {
  const [first = today, last = today] = [days[0], days.at(-1)];
  const label = (day: string) =>
    dateOfDay(day).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}),
    });
  return `${label(first)} – ${label(last)}`;
}

/** The daily notes of a week on one page. Looking at it adds no file. */
export function WeekPane({
  vaultId,
  livePreview,
  onOpen,
}: {
  vaultId: string;
  livePreview: boolean;
  onOpen: (path: string) => void;
}) {
  const today = localDay(useLocalDay());
  const settings = useSettings();
  const [day, setDay] = useState(today);
  const [active, setActive] = useState("");
  const page = useRef<HTMLDivElement>(null);
  const days = weekOf(day);
  const paths = days.map((one) => dailyPathOf(settings, dateOfDay(one)));
  return (
    <section
      className="copper-pane-editor copper-week"
      aria-label="Daily notes"
    >
      <header>
        <h2 aria-live="polite">{rangeLabel(days, today)}</h2>
        <Tooltip content="Previous week">
          <IconButton
            label="Previous week"
            onClick={() => setDay(moveDay(day, -7))}
          >
            <ChevronLeft size={16} />
          </IconButton>
        </Tooltip>
        <button
          type="button"
          className="copper-text-button"
          disabled={days.includes(today)}
          onClick={() => setDay(today)}
        >
          This week
        </button>
        <Tooltip content="Next week">
          <IconButton label="Next week" onClick={() => setDay(moveDay(day, 7))}>
            <ChevronRight size={16} />
          </IconButton>
        </Tooltip>
      </header>
      <UnsavedDays vaultId={vaultId} />
      <div className="copper-combined copper-week-days" ref={page}>
        {days.map((one, at) => {
          const path = paths[at] ?? "";
          const date = dateOfDay(one);
          const label = date.toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
          });
          return (
            <section
              key={path + one}
              aria-label={label}
              aria-current={one === today ? "date" : undefined}
              onFocusCapture={() => setActive(path)}
              onKeyDown={(event) => crossSections(event, page.current)}
            >
              <h3>
                <span>
                  {date.toLocaleDateString(undefined, { weekday: "short" })}
                </span>
                <strong>{date.getDate()}</strong>
              </h3>
              {paths.indexOf(path) < at ? (
                // The name of the notes has no day in it.
                <p className="copper-week-problem">
                  This day has the same note as the day before.
                </p>
              ) : (
                <Day
                  vaultId={vaultId}
                  path={path}
                  day={date}
                  label={label}
                  focused={active === path}
                  livePreview={livePreview}
                  onOpen={onOpen}
                />
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}

function Day({
  vaultId,
  path,
  day,
  label,
  focused,
  livePreview,
  onOpen,
}: {
  vaultId: string;
  path: string;
  day: Date;
  label: string;
  focused: boolean;
  livePreview: boolean;
  onOpen: (path: string) => void;
}) {
  const [writing, setWriting] = useState(false);
  const exists = useQuery({
    // The colon keeps the key apart from a folder with this name.
    queryKey: [...vaultKeys.notes(vaultId, ":daily"), path],
    queryFn: () =>
      copper.files.read(vaultId, path).then(
        () => true,
        (cause: unknown) => {
          if ((cause as { code?: string }).code === DOCUMENT_NOT_FOUND_CODE)
            return false;
          throw cause;
        },
      ),
    // A note can go away or come back while the page is closed.
    staleTime: 0,
  });
  /** An editor can still have text of a note that is gone. */
  const draft = useSyncExternalStore(onDraftChange, () =>
    hasDocumentDraft(vaultId, path),
  );
  /** Counts how often the day began again with an empty field. */
  const [round, setRound] = useState(0);
  const beginAgain = useCallback(() => {
    setWriting(false);
    setRound((count) => count + 1);
  }, []);
  const there = useRef(false);
  useEffect(() => {
    if (exists.data) there.current = true;
    else if (exists.data === false && there.current && !draft) {
      there.current = false;
      beginAgain();
    }
  }, [exists.data, draft, beginAgain]);
  return (
    <div className="copper-week-note">
      {exists.isError && !writing ? (
        <p role="alert" className="copper-week-problem">
          Couldn’t read the note: {messageOf(exists.error)}
        </p>
      ) : !writing && exists.data === undefined ? null : !writing &&
        (exists.data || draft) ? (
        <LazyEditor
          vaultId={vaultId}
          path={path}
          livePreview={livePreview}
          focused={focused}
          onOpen={onOpen}
        />
      ) : (
        <NewDay
          key={round}
          vaultId={vaultId}
          path={path}
          day={day}
          label={label}
          focused={focused}
          livePreview={livePreview}
          onStart={() => setWriting(true)}
          onFail={beginAgain}
          onOpen={onOpen}
        />
      )}
      {exists.data ? (
        <Tooltip content="Open on its own">
          <IconButton
            label={`Open the note of ${label}`}
            className="copper-week-open"
            onClick={() => onOpen(path)}
          >
            <FileText size={14} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
      ) : null}
    </div>
  );
}
