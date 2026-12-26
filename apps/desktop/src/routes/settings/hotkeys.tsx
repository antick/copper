import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { HotkeysSettings } from "@/features/settings/hotkeys";
import {
  SettingsPage,
  SettingsSection,
} from "@/features/settings/settings-controls";
import { copper } from "@/lib/copper";

export const Route = createFileRoute("/settings/hotkeys")({
  component: HotkeysPage,
});

export function HotkeysPage() {
  const appInfo = useQuery({
    queryKey: ["app-info"],
    queryFn: () => copper.system.appInfo(),
  });
  return (
    <SettingsPage
      title="Hotkeys"
      description="Click a shortcut, then press the keys you want."
    >
      <SettingsSection title="Keyboard shortcuts">
        <HotkeysSettings place="app" platform={appInfo.data?.platform} />
      </SettingsSection>
      <SettingsSection
        title="While writing"
        description="These work in the editor and win over other shortcuts with the same keys. Use one again to remove the format."
      >
        <HotkeysSettings place="editor" platform={appInfo.data?.platform} />
      </SettingsSection>
    </SettingsPage>
  );
}
