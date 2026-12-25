import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import { Baseline } from "lucide-react";
import { showNotice } from "@/components/shell/notice";
import { fileKeys } from "@/features/editor/file-keys";
import { updateNoteProperties } from "@/features/note-views/queries";
import { DROP_CAP, wantsDropCap } from "../../../shared/drop-cap";

/** Turns a note's large first letter on or off through its properties. */
export function DropCapItem({
  vaultId,
  path,
}: {
  vaultId: string;
  path: string;
}) {
  const client = useQueryClient();
  // The menu draws when it opens, so this is the note as it is now.
  const file = client.getQueryData<[string, unknown]>(
    fileKeys.detail(vaultId, path),
  );
  const on = wantsDropCap(file?.[0] ?? "");
  return (
    <DropdownMenu.CheckboxItem
      className="copper-menu-item copper-menu-item-with-icon"
      checked={on}
      onCheckedChange={() => {
        void updateNoteProperties(client, vaultId, path, {
          [DROP_CAP]: on ? undefined : true,
        }).catch((cause: unknown) =>
          showNotice({
            text: `Couldn’t change the note: ${cause instanceof Error ? cause.message : String(cause)}`,
          }),
        );
      }}
    >
      <Baseline size={14} strokeWidth={1.75} aria-hidden />
      Large first letter
      <DropdownMenu.ItemIndicator className="copper-menu-hint">
        ✓
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.CheckboxItem>
  );
}
