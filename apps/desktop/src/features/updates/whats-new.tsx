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
  version: "0.4.0",
  changes: [
    {
      title: "Write formulas, tables and sums in place",
      text: "Formulas and diagrams are drawn while you type, table cells are edited where they are, and calculations show an answer beside each line.",
      short: true,
    },
    {
      title: "Connect your notes",
      text: "Show a note inside another one with ![[Note]], link to a single paragraph with ((, and see all links on a map.",
      short: true,
    },
    {
      title: "Find the exact line",
      text: "Vault search lists every matching line, also on boards, and can match case, whole words or a regular expression.",
      short: true,
    },
    {
      title: "Plan your focus",
      text: "Make plans of focus and break steps, and let the notification name the next one.",
      short: false,
    },
    {
      title: "Faster tabs",
      text: "Hold Ctrl and press Tab for recent tabs, and bring back the ones you closed.",
      short: false,
    },
    {
      title: "Better boards and PDFs",
      text: "Copy cards between boards, save a board as a picture, open the contents of a PDF and keep a part of a page as a picture.",
      short: false,
    },
    {
      title: "Reading and your own color",
      text: "Reading mode keeps your place when a file changes, and Settings has an accent color for all themes.",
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
