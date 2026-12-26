import {
  SettingsRow,
  SettingsSwitch,
} from "@/features/settings/settings-controls";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import type { Preferences } from "../../../shared/preferences";

type Switches = {
  [Name in keyof Preferences]: Preferences[Name] extends boolean ? Name : never;
}[keyof Preferences];

/** A setting that is on or off, as a row with a switch. */
export function PreferenceSwitch({
  setting,
  label,
  description,
}: {
  setting: Switches;
  label: string;
  description: string;
}) {
  const settings = useSettings();
  const save = useSaveSettings();
  return (
    <SettingsRow
      label={label}
      description={description}
      control={
        <SettingsSwitch
          label={label}
          checked={settings[setting]}
          disabled={save.isPending}
          onCheckedChange={(checked) =>
            save.mutate({ ...settings, [setting]: checked })
          }
        />
      }
    />
  );
}
