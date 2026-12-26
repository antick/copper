import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  SettingsButton,
  SettingsRow,
  SettingsStatus,
  SettingsSwitch,
} from "@/features/settings/settings-controls";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import { copper } from "@/lib/copper";
import { isMacPlatform } from "@/lib/platform";
import {
  acceleratorFromEvent,
  acceleratorLabel,
} from "../../../shared/accelerator";

const KEY = ["capture-shortcut"];

/** Records the keys that open the capture window from any app. */
export function CaptureSetting() {
  const settings = useSettings();
  const save = useSaveSettings();
  const queryClient = useQueryClient();
  const [recording, setRecording] = useState(false);
  const [hint, setHint] = useState("");
  const [copied, setCopied] = useState(false);
  const appInfo = useQuery({
    queryKey: ["app-info"],
    queryFn: () => copper.system.appInfo(),
  });
  const mac = isMacPlatform(appInfo.data?.platform);
  const { captureShortcut } = settings;
  const state = useQuery({
    queryKey: KEY,
    queryFn: () => copper.capture.shortcut(),
  });

  function store(next: string) {
    setRecording(false);
    setHint("");
    save.mutate(
      { ...settings, captureShortcut: next },
      {
        onError: () => setHint("Couldn’t save the shortcut. Try again."),
        onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
      },
    );
  }

  const unavailable =
    captureShortcut &&
    !save.isPending &&
    !state.isFetching &&
    state.data?.registered === false;
  return (
    <>
      <SettingsRow
        label="Shortcut"
        description="Opens a small window over any app. What you write there is saved as a Journal entry, a note or an issue in the Vault you used last."
        control={
          <div className="copper-capture-setting">
            <SettingsButton
              aria-label={
                recording
                  ? "Press the new shortcut, or Escape to cancel"
                  : captureShortcut
                    ? `Change shortcut, now ${acceleratorLabel(captureShortcut, mac)}`
                    : "Set shortcut"
              }
              onClick={() => {
                setHint("");
                setRecording(true);
              }}
              onBlur={() => setRecording(false)}
              onKeyDown={(event) => {
                if (!recording) return;
                if (event.key === "Tab") return;
                event.preventDefault();
                event.stopPropagation();
                if (event.key === "Escape") {
                  setRecording(false);
                  return;
                }
                if (["Control", "Shift", "Alt", "Meta"].includes(event.key))
                  return;
                const next = acceleratorFromEvent(event.nativeEvent, mac);
                if (next) store(next);
                else
                  setHint(
                    `Use a letter or number with ${mac ? "⌘, ⌃ or ⌥" : "Ctrl, Alt or Super"}.`,
                  );
              }}
            >
              {recording
                ? "Press keys…"
                : captureShortcut
                  ? acceleratorLabel(captureShortcut, mac)
                  : "Set shortcut"}
            </SettingsButton>
            {captureShortcut && !recording ? (
              <SettingsButton
                aria-label="Turn off the shortcut"
                onClick={() => store("")}
              >
                Turn off
              </SettingsButton>
            ) : null}
            {hint || unavailable ? (
              <SettingsStatus tone="error">
                {hint ||
                  "This shortcut isn’t available. Another app may use it, or your desktop doesn’t allow it."}
              </SettingsStatus>
            ) : null}
          </div>
        }
      />
      <SettingsRow
        label="Start with copied text"
        description="Fills in the text you copied last. Text from password managers that mark it as private is left out."
        control={
          <SettingsSwitch
            label="Start with copied text"
            checked={settings.captureCopiedText}
            onCheckedChange={(captureCopiedText) =>
              save.mutate({ ...settings, captureCopiedText })
            }
          />
        }
      />
      {state.data?.command ? (
        <SettingsRow
          label="Command"
          description="For desktops where you bind keys to commands yourself, such as Hyprland or Sway. It works even when Copper is closed."
          control={
            <div className="copper-capture-setting">
              <code>{state.data.command}</code>
              <SettingsButton
                aria-label="Copy command"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(state.data?.command ?? "")
                    .then(
                      () => setCopied(true),
                      () => setHint("Couldn’t copy the command."),
                    )
                }
              >
                {copied ? "Copied" : "Copy"}
              </SettingsButton>
            </div>
          }
        />
      ) : null}
    </>
  );
}
