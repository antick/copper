import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpenText, FileText, Globe, MoreHorizontal } from "lucide-react";
import { useState } from "react";
import {
  byLastRead,
  changeReadingState,
  readingActions,
  readingFacts,
  readingProgress,
  useReadingItems,
} from "@/features/library/reading-list";
import { messageOf } from "@/lib/message-of";
import type { ReadingItem, ReadingState } from "../../../shared/reading-list";
import "./reading-page.css";

const TABS = [
  { id: "reading", label: "Reading" },
  { id: "unread", label: "Unread" },
  { id: "done", label: "Done" },
] as const;
const EMPTY: Record<ReadingState, string> = {
  reading: "You are reading nothing now. Open an item to start.",
  unread: "Nothing is unread.",
  done: "Nothing is done yet.",
};
/** Unread items that show below what the user reads now. */
const NEXT = 5;

/** PDFs and clipped pages to read, with how far the user got. */
export function ReadingPage({
  vaultId,
  onOpen,
}: {
  vaultId: string;
  onOpen: (path: string) => void;
}) {
  const query = useReadingItems(vaultId);
  const items = query.data ?? [];
  const of = (state: ReadingState) =>
    byLastRead(
      vaultId,
      items.filter((item) => item.state === state),
    );
  const [picked, setPicked] = useState<ReadingState>();
  // Someone with a new list sees what is on it.
  const tab =
    picked ??
    (of("reading").length || !of("unread").length ? "reading" : "unread");
  const shown = of(tab);
  const next = tab === "reading" ? of("unread").slice(0, NEXT) : [];
  const listed = items.some((item) => item.state);
  const list = (rows: ReadingItem[]) => (
    <ul>
      {rows.map((item) => (
        <ReadingRow
          key={item.note}
          vaultId={vaultId}
          item={item}
          onOpen={() => onOpen(item.path)}
          onOpenNote={() => onOpen(item.note)}
        />
      ))}
    </ul>
  );
  return (
    <section className="copper-reading" aria-label="Reading list">
      <header>
        <h2>Reading list</h2>
        <fieldset className="copper-view-switch" aria-label="Show">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setPicked(id)}
            >
              {label} <span>{of(id).length}</span>
            </button>
          ))}
        </fieldset>
      </header>
      <div className="copper-reading-scroll">
        {query.isPending ? (
          <p className="copper-empty" role="status">
            Loading the reading list…
          </p>
        ) : query.isError ? (
          <p className="copper-empty" role="alert">
            Couldn’t load the reading list: {messageOf(query.error)}
          </p>
        ) : !listed ? (
          <p className="copper-empty">
            PDFs and web pages that you add to the Library come here. For older
            ones, choose “Add to reading list” in the menu of the file.
          </p>
        ) : (
          <>
            <section aria-label={tab === "reading" ? "Continue reading" : tab}>
              {tab === "reading" ? <h3>Continue reading</h3> : null}
              {shown.length ? (
                list(shown)
              ) : (
                <p className="copper-empty">{EMPTY[tab]}</p>
              )}
            </section>
            {next.length ? (
              <section aria-label="Up next">
                <h3>Up next</h3>
                {list(next)}
              </section>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

function ReadingRow({
  vaultId,
  item,
  onOpen,
  onOpenNote,
}: {
  vaultId: string;
  item: ReadingItem;
  onOpen: () => void;
  onOpenNote: () => void;
}) {
  const client = useQueryClient();
  const Icon = item.kind === "pdf" ? BookOpenText : Globe;
  const percent = Math.round(readingProgress(vaultId, item).part * 100);
  const facts = readingFacts(vaultId, item);
  return (
    <li className="copper-reading-row">
      <button type="button" className="copper-reading-open" onClick={onOpen}>
        <span className="copper-reading-icon" aria-hidden>
          <Icon size={17} strokeWidth={1.6} />
        </span>
        <span className="copper-reading-title">
          <strong>{item.title}</strong>
          {facts ? <span>{facts}</span> : null}
        </span>
        {item.state === "reading" && (item.kind === "page" || item.pages) ? (
          <span className="copper-reading-part">
            <span aria-hidden>
              <span style={{ width: `${percent}%` }} />
            </span>
            {percent}%<span className="sr-only"> read</span>
          </span>
        ) : null}
      </button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="copper-reading-more"
            aria-label={`Actions for ${item.title}`}
          >
            <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="copper-menu" align="end">
            {item.kind === "pdf" ? (
              <DropdownMenu.Item
                className="copper-menu-item copper-menu-item-with-icon"
                onSelect={onOpenNote}
              >
                <FileText size={14} strokeWidth={1.75} /> Open its note
              </DropdownMenu.Item>
            ) : null}
            {readingActions(item.state).map(({ label, state }) => (
              <DropdownMenu.Item
                key={label}
                className="copper-menu-item"
                onSelect={() =>
                  void changeReadingState(client, vaultId, item, state)
                }
              >
                {label}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </li>
  );
}
