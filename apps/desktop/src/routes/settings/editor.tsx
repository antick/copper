import { createFileRoute } from "@tanstack/react-router";
import { loadRates } from "@/features/calculations/rates";
import { EditorTypographyControls } from "@/features/settings/editor-typography-controls";
import { WordGoalSetting } from "@/features/settings/floating-settings";
import { PreferenceSwitch } from "@/features/settings/preference-switch";
import {
  SettingsNumberField,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
} from "@/features/settings/settings-controls";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";

export const Route = createFileRoute("/settings/editor")({
  component: EditorSettings,
});

export function EditorSettings() {
  const settings = useSettings();
  const save = useSaveSettings();
  return (
    <SettingsPage
      title="Editor"
      description="Tune Markdown editing for comfortable reading and writing."
    >
      <EditorTypographyControls />
      <SettingsSection title="Editing">
        <SettingsRow
          label="Tab size"
          description="Number of spaces represented by a tab."
          control={
            <SettingsNumberField
              aria-label="Tab size"
              min={2}
              max={8}
              value={settings.tabSize}
              onChange={(event) =>
                save.mutate({
                  ...settings,
                  tabSize: Number(event.target.value),
                })
              }
            />
          }
        />
        <SettingsRow
          label="Wrap long lines"
          description="Keep long Markdown lines inside the editor viewport."
          control={
            <SettingsSwitch
              label="Wrap long lines"
              checked={settings.wrapping}
              onCheckedChange={(wrapping) =>
                save.mutate({ ...settings, wrapping })
              }
            />
          }
        />
        <SettingsRow
          label="Format bar"
          description="Show formatting controls at the bottom of a note."
          control={
            <SettingsSwitch
              label="Format bar"
              checked={settings.formatBar}
              onCheckedChange={(formatBar) =>
                save.mutate({ ...settings, formatBar })
              }
            />
          }
        />
        <PreferenceSwitch
          setting="selectionBar"
          label="Bar over selected text"
          description="Show formatting controls beside text that you select."
        />
        <WordGoalSetting />
        <PreferenceSwitch
          setting="vimKeys"
          label="Vim keys"
          description="Move and edit with the keys of the Vim editor. :w saves and :q closes the tab."
        />
        <SettingsRow
          label="Check spelling"
          description="Mark misspelled words in the languages of your system. Your text stays on this device. On Linux and Windows the dictionary is downloaded once."
          control={
            <SettingsSwitch
              label="Check spelling"
              checked={settings.spellCheck}
              onCheckedChange={(spellCheck) =>
                save.mutate({ ...settings, spellCheck })
              }
            />
          }
        />
        <SettingsRow
          label="Calculations"
          description="End a sum with = to get its answer. Answers change when their numbers do."
          control={
            <SettingsSwitch
              label="Calculations"
              checked={settings.calculations}
              onCheckedChange={(calculations) =>
                save.mutate({ ...settings, calculations })
              }
            />
          }
        />
        <SettingsRow
          label="Currency rates"
          description="Convert money in calculations, such as €100 in USD. Copper downloads the daily rates of the European Central Bank. It sends nothing from your notes."
          control={
            <SettingsSwitch
              label="Currency rates"
              checked={settings.currencyRates}
              onCheckedChange={(currencyRates) =>
                save.mutate(
                  { ...settings, currencyRates },
                  // The download starts once the setting is saved.
                  { onSuccess: () => void loadRates(currencyRates) },
                )
              }
            />
          }
        />
      </SettingsSection>
    </SettingsPage>
  );
}
