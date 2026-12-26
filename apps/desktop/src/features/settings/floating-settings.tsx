import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PreferenceSwitch } from "@/features/settings/preference-switch";
import {
  SettingsButton,
  SettingsNumberField,
  SettingsRow,
  SettingsSection,
  SettingsStatus,
  SettingsTextField,
} from "@/features/settings/settings-controls";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import { formatTemplateDate } from "@/features/templates/template";
import { copper } from "@/lib/copper";
import { guessPlatform } from "@/lib/copper/platform";
import { isMacPlatform } from "@/lib/platform";
import {
  acceleratorFromEvent,
  acceleratorLabel,
} from "../../../shared/accelerator";
import { dailyNotePath } from "../../../shared/daily-note";

const KEY = ["floating-shortcut"];

/** The note over other apps, and what Copper does with the system. */
export function FloatingSettings() {
  const settings = useSettings();
  const save = useSaveSettings();
  const client = useQueryClient();
  const [recording, setRecording] = useState(false);
  const [hint, setHint] = useState("");
  const platform = guessPlatform();
  const mac = isMacPlatform(platform);
  const works = useQuery({
    queryKey: KEY,
    queryFn: () => copper.system.floatingShortcut(),
  });
  const { floatingShortcut } = settings;
  function store(next: string) {
    setRecording(false);
    setHint("");
    save.mutate(
      { ...settings, floatingShortcut: next },
      { onSettled: () => client.invalidateQueries({ queryKey: KEY }) },
    );
  }
  return (
    <SettingsSection title="Floating note">
      <SettingsRow
        label="Floating note shortcut"
        description="Shows a note over any app and hides it again. Choose the note in its menu with “Float over other apps”."
        control={
          <div className="copper-capture-setting">
            <SettingsButton
              aria-label={
                recording
                  ? "Press the new shortcut, or Escape to cancel"
                  : floatingShortcut
                    ? `Change shortcut, now ${acceleratorLabel(floatingShortcut, mac)}`
                    : "Set the floating note shortcut"
              }
              onClick={() => {
                setHint("");
                setRecording(true);
              }}
              onBlur={() => setRecording(false)}
              onKeyDown={(event) => {
                if (!recording || event.key === "Tab") return;
                event.preventDefault();
                event.stopPropagation();
                if (event.key === "Escape") return setRecording(false);
                if (["Control", "Shift", "Alt", "Meta"].includes(event.key))
                  return;
                const next = acceleratorFromEvent(event.nativeEvent, mac);
                if (next && next === settings.captureShortcut)
                  setHint("Quick capture uses this shortcut.");
                else if (next) store(next);
                else
                  setHint(
                    `Use a letter or number with ${mac ? "⌘, ⌃ or ⌥" : "Ctrl, Alt or Super"}.`,
                  );
              }}
            >
              {recording
                ? "Press keys…"
                : floatingShortcut
                  ? acceleratorLabel(floatingShortcut, mac)
                  : "Set shortcut"}
            </SettingsButton>
            {floatingShortcut && !recording ? (
              <SettingsButton
                aria-label="Turn off the floating note shortcut"
                onClick={() => store("")}
              >
                Turn off
              </SettingsButton>
            ) : null}
            {hint ||
            (floatingShortcut &&
              !save.isPending &&
              !works.isFetching &&
              works.data === false) ? (
              <SettingsStatus tone="error">
                {hint ||
                  "This shortcut isn’t available. Another app may use it, or your desktop doesn’t allow it."}
              </SettingsStatus>
            ) : null}
          </div>
        }
      />
      <PreferenceSwitch
        setting="startWithComputer"
        label="Start with the computer"
        description="Copper starts without a window, so that the shortcuts work at once. Its icon in the system tray opens and quits it."
      />
      <PreferenceSwitch
        setting="hideFromCapture"
        label="Hide from screen sharing"
        description={
          platform === "linux"
            ? "Linux desktops don’t offer this to apps, so it has no effect here."
            : "Copper’s windows stay out of screen sharing and screenshots."
        }
      />
    </SettingsSection>
  );
}

/** Where the note of each day goes. */
export function DailyNoteSettings() {
  const settings = useSettings();
  return (
    <SettingsSection title="Daily note">
      <TextRow
        setting="dailyFolder"
        label="Folder for daily notes"
        description="“Open today’s note” makes one note for each day in this folder."
      />
      <TextRow
        setting="dailyName"
        label="Name of a daily note"
        description={`YYYY, MM, MMMM, DD, D and dddd stand for parts of the date, and / makes folders. Today: ${dailyNotePath(settings.dailyFolder, settings.dailyName, new Date(), formatTemplateDate)}`}
      />
      <TextRow
        setting="dailyTemplate"
        label="Template for daily notes"
        description="Vault path of a note, such as Templates/Day.md. Leave it empty for an empty note."
      />
    </SettingsSection>
  );
}

/** Where events are kept, and what Copper reminds of. */
export function CalendarSettings() {
  const settings = useSettings();
  const save = useSaveSettings();
  return (
    <SettingsSection title="Calendar">
      <TextRow
        setting="calendarFolder"
        label="Folder for calendars"
        description="Copper shows every calendar file (.ics) in this folder and saves new events there."
      />
      <PreferenceSwitch
        setting="remindEvents"
        label="Remind me of events"
        description="Shows a notification at the time that is set in the event. Copper must be running."
      />
      <SettingsRow
        label="Tell me about due work at"
        description="One notification each day for issues and to-dos that are due or overdue. Leave it empty for none."
        control={
          <input
            type="time"
            className="copper-settings-text copper-settings-time"
            aria-label="Tell me about due work at"
            defaultValue={settings.remindWorkAt}
            onBlur={({ target }) => {
              if (target.value !== settings.remindWorkAt)
                save.mutate({ ...settings, remindWorkAt: target.value });
            }}
          />
        }
      />
    </SettingsSection>
  );
}

function TextRow({
  setting,
  label,
  description,
}: {
  setting: "dailyFolder" | "dailyName" | "dailyTemplate" | "calendarFolder";
  label: string;
  description: string;
}) {
  const settings = useSettings();
  const save = useSaveSettings();
  const [draft, setDraft] = useState<string>();
  return (
    <SettingsRow
      label={label}
      description={description}
      control={
        <SettingsTextField
          aria-label={label}
          spellCheck={false}
          value={draft ?? settings[setting]}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          onBlur={() => {
            if (draft === undefined) return;
            const value = draft.trim().replace(/^\/+|\/+$/g, "");
            setDraft(undefined);
            if (value !== settings[setting])
              save.mutate({ ...settings, [setting]: value });
          }}
        />
      }
    />
  );
}

/** How many words to write each day. */
export function WordGoalSetting() {
  const settings = useSettings();
  const save = useSaveSettings();
  const [draft, setDraft] = useState<string>();
  return (
    <SettingsRow
      label="Daily word goal"
      description="The status bar shows the words you added today and the days in a row with the goal reached. 0 turns it off."
      control={
        <SettingsNumberField
          aria-label="Daily word goal"
          min={0}
          step={50}
          value={draft ?? String(settings.wordGoal)}
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, ""))}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          onBlur={() => {
            if (draft === undefined) return;
            const wordGoal = Math.min(100_000, Number(draft) || 0);
            setDraft(undefined);
            if (wordGoal !== settings.wordGoal)
              save.mutate({ ...settings, wordGoal });
          }}
        />
      }
    />
  );
}
