import { useState } from "react";
import { useSetAssistantState } from "@/features/assistant/queries";
import {
  SettingsButton,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsStatus,
  SettingsSwitch,
  SettingsTextField,
} from "@/features/settings/settings-controls";
import { copper } from "@/lib/copper";
import { validateAttachmentFolder } from "@/lib/copper/attachment-folder";
import type {
  AssistantConfig,
  AssistantRoutine,
  AssistantState,
} from "../../../shared/assistant";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function RecapSettings({
  state,
  save,
}: {
  state: AssistantState;
  save: (change: Partial<AssistantConfig>) => Promise<boolean>;
}) {
  const vaultId = sessionStorage.getItem("copper:active-vault-id");
  const setState = useSetAssistantState();
  const [cadence, setCadence] = useState<"daily" | "weekly">("daily");
  const [weekday, setWeekday] = useState(5);
  const [time, setTime] = useState("18:00");
  const [folder, setFolder] = useState("Recaps");
  const [running, setRunning] = useState<string>();
  const [message, setMessage] = useState<{
    text: string;
    error?: boolean;
  }>();
  const routines = state.config.routines.filter(
    (routine) => routine.vaultId === vaultId,
  );
  const replace = (next: AssistantRoutine) =>
    save({
      routines: state.config.routines.map((routine) =>
        routine.id === next.id ? next : routine,
      ),
    });

  async function add() {
    const checked = validateAttachmentFolder(folder);
    if (!checked.valid) {
      setMessage({ text: checked.message, error: true });
      return;
    }
    setMessage(undefined);
    await save({
      routines: [
        ...state.config.routines,
        {
          id: crypto.randomUUID(),
          vaultId: vaultId ?? "",
          cadence,
          weekday,
          time,
          folder: checked.folder,
          enabled: true,
          created: new Date().toISOString(),
        },
      ],
    });
  }

  async function runNow(routine: AssistantRoutine) {
    setRunning(routine.id);
    setMessage(undefined);
    try {
      const { path, state: next } = await copper.assistant.runRoutine(
        routine.id,
      );
      setState(next);
      setMessage({
        text: path
          ? `Recap is in ${path}.`
          : "There are no Journal entries to recap.",
      });
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : String(error),
        error: true,
      });
      const next = await copper.assistant.state().catch(() => null);
      if (next) setState(next);
    } finally {
      setRunning(undefined);
    }
  }

  return (
    <SettingsSection
      title="Journal recaps"
      description="Writes a note that sums up your Journal entries since the previous recap, with links to each one. Recaps run while Copper and this Vault are open. A missed one runs the next time you open the Vault."
    >
      {!vaultId ? (
        <SettingsStatus>Open a Vault to set up its recaps.</SettingsStatus>
      ) : null}
      {routines.map((routine) => {
        const name =
          routine.cadence === "weekly"
            ? `Every ${WEEKDAYS[routine.weekday]} at ${routine.time}`
            : `Every day at ${routine.time}`;
        return (
          <SettingsRow
            key={routine.id}
            label={name}
            description={
              routine.lastStatus === "failed"
                ? `Failed: ${routine.lastMessage}`
                : (routine.lastMessage ?? `Writes to ${routine.folder}`)
            }
            control={
              <div className="copper-assistant-inline">
                <SettingsSwitch
                  label={name}
                  checked={routine.enabled}
                  onCheckedChange={(enabled) =>
                    void replace({ ...routine, enabled })
                  }
                />
                <SettingsButton
                  disabled={running !== undefined}
                  onClick={() => void runNow(routine)}
                >
                  {running === routine.id ? "Writing…" : "Run now"}
                </SettingsButton>
                <SettingsButton
                  aria-label={`Remove recap: ${name}`}
                  onClick={() =>
                    void save({
                      routines: state.config.routines.filter(
                        (item) => item.id !== routine.id,
                      ),
                    })
                  }
                >
                  Remove
                </SettingsButton>
              </div>
            }
          />
        );
      })}
      {vaultId ? (
        <form
          className="copper-recap-form"
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <label htmlFor="recap-repeat">
            Repeat
            <SettingsSelect
              id="recap-repeat"
              value={cadence}
              onChange={(event) =>
                setCadence(event.target.value === "weekly" ? "weekly" : "daily")
              }
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </SettingsSelect>
          </label>
          {cadence === "weekly" ? (
            <label htmlFor="recap-day">
              Day
              <SettingsSelect
                id="recap-day"
                value={weekday}
                onChange={(event) => setWeekday(Number(event.target.value))}
              >
                {WEEKDAYS.map((day, index) => (
                  <option key={day} value={index}>
                    {day}
                  </option>
                ))}
              </SettingsSelect>
            </label>
          ) : null}
          <label htmlFor="recap-time">
            Time
            <SettingsTextField
              id="recap-time"
              type="time"
              required
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
          <label htmlFor="recap-folder">
            Folder
            <SettingsTextField
              id="recap-folder"
              value={folder}
              spellCheck={false}
              onChange={(event) => setFolder(event.target.value)}
            />
          </label>
          <SettingsButton type="submit">Add recap</SettingsButton>
        </form>
      ) : null}
      {message ? (
        <SettingsStatus tone={message.error ? "error" : "default"}>
          {message.text}
        </SettingsStatus>
      ) : null}
    </SettingsSection>
  );
}
