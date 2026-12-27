import { useState } from "react";
import { shortcutRows } from "@/features/settings/hotkeys";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { useShortcutChanges } from "@/features/shortcuts/shortcut-store";
import { requestApp, useAppRequest } from "@/lib/app-requests";
import { guessPlatform } from "@/lib/copper/platform";
import { isMacPlatform } from "@/lib/platform";
import { keyLabel } from "../../../shared/key-names";

/** All commands with keys on one page. */
export function ShortcutSheet() {
  const [open, setOpen] = useState(false);
  const changes = useShortcutChanges();
  const mac = isMacPlatform(guessPlatform());
  useAppRequest("show-shortcuts", () => setOpen(true));
  if (!open) return null;
  const rows = shortcutRows(mac).flatMap(({ id, label, shown, place }) => {
    const keys = id in changes ? keyLabel(changes[id], mac) : shown;
    return keys ? [{ id, label, keys, place }] : [];
  });
  return (
    <SettingsDialog
      title="Keyboard shortcuts"
      description="Keys that work now. Commands without keys are in the command palette."
      open
      wide
      onOpenChange={setOpen}
    >
      {(["app", "editor"] as const).map((place) => (
        <section key={place}>
          <h3>{place === "app" ? "Everywhere" : "While writing"}</h3>
          <dl className="copper-shortcut-sheet">
            {rows
              .filter((row) => row.place === place)
              .map(({ id, label, keys }) => (
                <div key={id}>
                  <dt>{label}</dt>
                  <dd>{keys}</dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
      <button
        type="button"
        className="copper-text-button"
        onClick={() => {
          setOpen(false);
          requestApp("open-settings", { page: "/settings/hotkeys" });
        }}
      >
        Change shortcuts
      </button>
    </SettingsDialog>
  );
}
