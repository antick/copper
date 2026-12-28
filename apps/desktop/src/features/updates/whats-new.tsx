import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import {
  SettingsRow,
  SettingsSection,
} from "@/features/settings/settings-controls";
import { copper } from "@/lib/copper";
import "./whats-new.css";

/** The main changes of a version. The changelog has all of them. */
export const WHATS_NEW = {
  version: "0.5.0",
  changes: [
    {
      title: "Plan your days",
      text: "Calendar shows events, due work, time blocks and Journal entries together. Drag to change a date, or start with the Today page.",
      short: true,
    },
    {
      title: "Find and connect notes",
      text: "Search needs every word, takes filters and looks inside PDFs. Put live lists in notes, show a note in another one with ![[Note]], and see all links on a map.",
      short: true,
    },
    {
      title: "Write long texts",
      text: "Edit several notes as one page, then export them to PDF, Word, ePub or a website.",
      short: true,
    },
    {
      title: "Work on issues step by step",
      text: "Issues and to-dos can repeat. Split an issue into sub-issues, say what blocks it, and see which ones you can start now.",
      short: false,
    },
    {
      title: "Remember what you read",
      text: "Review notes at growing intervals, keep habits, and go on in your PDFs and clipped pages from the reading list.",
      short: false,
    },
    {
      title: "Listen and speak",
      text: "Copper reads notes aloud and turns recordings into text on your computer.",
      short: false,
    },
    {
      title: "Keep files as they are",
      text: "Lock a note or folder so that Copper and connected AI tools can’t change, move or delete it.",
      short: false,
    },
    {
      title: "Formulas, tables and sums in place",
      text: "Formulas and diagrams are drawn while you type, table cells are edited where they are, and calculations show an answer beside each line.",
      short: false,
    },
    {
      title: "All your files",
      text: "The tree lists every file. Edit CSV files as tables, play sound and video, and keep earlier versions of notes without Git.",
      short: false,
    },
    {
      title: "Revise with care",
      text: "Keep versions of a phrase, set text aside, comment in the margin, and choose what AI may never see.",
      short: false,
    },
    {
      title: "Your windows and keys",
      text: "Open notes in their own windows, float one over other apps, save sets of tabs, change every shortcut and make your own theme.",
      short: false,
    },
    {
      title: "Focus, boards and PDFs",
      text: "Make plans of focus and break steps, copy cards between boards, and keep a part of a PDF page as a picture.",
      short: false,
    },
  ],
};

const SEEN = "copper:seen-version";

/** A new installation has nothing to catch up on. */
export function markNewInstallation(version: string) {
  localStorage.setItem(SEEN, localStorage.getItem(SEEN) ?? version);
}

/** Says once what an update brought. It does not take the focus. */
export function WhatsNewCard({ onShowAll }: { onShowAll: () => void }) {
  const version = useQuery({
    queryKey: ["app-info"],
    queryFn: () => copper.system.appInfo(),
  }).data?.version;
  const [closed, setClosed] = useState(false);
  if (
    closed ||
    version !== WHATS_NEW.version ||
    localStorage.getItem(SEEN) === version
  )
    return null;
  const close = () => {
    localStorage.setItem(SEEN, version);
    setClosed(true);
  };
  return (
    <section className="copper-whats-new" aria-labelledby="copper-whats-new">
      <header>
        <h2 id="copper-whats-new">New in Copper {version}</h2>
        <IconButton label="Close what is new" onClick={close}>
          <X size={15} strokeWidth={1.75} />
        </IconButton>
      </header>
      <ul>
        {WHATS_NEW.changes
          .filter(({ short }) => short)
          .map(({ title, text }) => (
            <li key={title}>
              <strong>{title}</strong>
              <span>{text}</span>
            </li>
          ))}
      </ul>
      <button
        type="button"
        className="copper-text-button"
        onClick={() => {
          close();
          onShowAll();
        }}
      >
        See everything new
      </button>
    </section>
  );
}

export function WhatsNewSection() {
  return (
    <SettingsSection title={`New in Copper ${WHATS_NEW.version}`}>
      {WHATS_NEW.changes.map(({ title, text }) => (
        <SettingsRow
          key={title}
          label={title}
          description={text}
          control={null}
        />
      ))}
    </SettingsSection>
  );
}
