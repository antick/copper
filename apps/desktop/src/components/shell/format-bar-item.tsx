import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { PencilRuler } from "lucide-react";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";

/** Turns the format bar on or off for all notes. */
export function FormatBarItem() {
  const settings = useSettings();
  const save = useSaveSettings();
  return (
    <DropdownMenu.CheckboxItem
      className="copper-menu-item copper-menu-item-with-icon"
      checked={settings.formatBar}
      onCheckedChange={(formatBar) => save.mutate({ ...settings, formatBar })}
    >
      <PencilRuler size={14} strokeWidth={1.75} aria-hidden />
      Format bar
      <DropdownMenu.ItemIndicator className="copper-menu-hint">
        ✓
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.CheckboxItem>
  );
}
