import { FolderIcon } from "@/features/file-tree/folder-icon";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { ProjectIconPicker } from "@/features/tasks/project-icon-picker";
import { FOLDER_COLORS, type FolderStyle } from "@/lib/copper/folder-styles";

/** Chooses how a folder looks in the sidebar. Changes show right away. */
export function FolderStyleDialog({
  name,
  style,
  onChange,
  onReturnFocus,
  onClose,
}: {
  name: string;
  style: FolderStyle;
  onChange: (style: FolderStyle) => void;
  onReturnFocus: () => void;
  onClose: () => void;
}) {
  return (
    <SettingsDialog
      title={`Icon and color for ${name}`}
      description="This only changes how the folder looks on this device."
      open
      onReturnFocus={onReturnFocus}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <div className="copper-folder-style">
        <div
          className="copper-folder-colors"
          role="radiogroup"
          aria-label="Folder color"
        >
          {FOLDER_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              role="radio"
              aria-checked={(style.color ?? "default") === color.id}
              aria-label={color.label}
              title={color.label}
              onClick={() => onChange({ ...style, color: color.id })}
            >
              <FolderIcon style={{ ...style, color: color.id }} size={18} />
            </button>
          ))}
          <button
            type="button"
            className="copper-text-button"
            onClick={() => onChange({})}
          >
            Reset
          </button>
        </div>
        <ProjectIconPicker
          value={style.icon ?? "folder"}
          onChange={(icon) => onChange({ ...style, icon })}
        />
      </div>
    </SettingsDialog>
  );
}
