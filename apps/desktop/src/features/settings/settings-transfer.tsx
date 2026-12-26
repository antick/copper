import { useQueryClient } from "@tanstack/react-query";
import { showNotice } from "@/components/shell/notice";
import {
  SettingsButton,
  SettingsRow,
  SettingsSection,
} from "@/features/settings/settings-controls";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";

/** All settings in one file, for another computer. */
export function SettingsTransfer() {
  const queryClient = useQueryClient();
  const run = (work: () => Promise<string | null>) =>
    void work().then(
      (text) => text && showNotice({ text }),
      (cause: unknown) => showNotice({ text: messageOf(cause) }),
    );
  return (
    <SettingsSection title="Another computer">
      <SettingsRow
        label="Settings in one file"
        description="Holds your settings, shortcuts and themes. It has no notes and no passwords."
        control={
          <div className="copper-capture-setting">
            <SettingsButton
              onClick={() =>
                run(async () =>
                  (await copper.settings.exportFile())
                    ? "The settings are saved."
                    : null,
                )
              }
            >
              Export…
            </SettingsButton>
            <SettingsButton
              onClick={() =>
                run(async () => {
                  if (
                    !window.confirm(
                      "Replace the settings of this computer with those in a file?",
                    ) ||
                    !(await copper.settings.importFile())
                  )
                    return null;
                  await queryClient.invalidateQueries({
                    queryKey: ["settings"],
                  });
                  return "The settings are replaced.";
                })
              }
            >
              Import…
            </SettingsButton>
          </div>
        }
      />
    </SettingsSection>
  );
}
