import { useId } from "react";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import {
  setFolderTemplates,
  useFolderTemplates,
} from "@/features/templates/folder-template";
import { templateName } from "@/features/templates/template";
import { templateFolder } from "@/lib/copper/folder-templates";
import "@/features/file-tree/file-name-dialog.css";

/** Chooses the template that new notes of a folder start from. */
export function FolderTemplateDialog({
  folder,
  templates,
  templatesFolder,
  onReturnFocus,
  onClose,
}: {
  folder: string;
  /** Paths of the notes in the templates folder. */
  templates: readonly string[];
  templatesFolder: string;
  onReturnFocus: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const chosen = useFolderTemplates();
  const own = Object.hasOwn(chosen, folder) ? chosen[folder] : "";
  const nameOf = (path: string) =>
    path.startsWith(`${templatesFolder}/`)
      ? templateName(path, templatesFolder)
      : path;
  // Without a template of its own, a folder uses the one of a folder above.
  const above = templateFolder(
    chosen,
    folder.split("/").slice(0, -1).join("/"),
  );
  const missing = own && !templates.includes(own);
  return (
    <SettingsDialog
      title={`Template for new notes in ${folder.split("/").at(-1)}`}
      description="Folders inside use it too, unless they have their own."
      open
      onReturnFocus={onReturnFocus}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <form
        className="copper-file-name-form"
        onSubmit={(event) => {
          event.preventDefault();
          onClose();
        }}
      >
        <div className="copper-file-name-field">
          <label htmlFor={id}>Template</label>
          <select
            id={id}
            className="copper-settings-select"
            value={own}
            onChange={({ target }) =>
              setFolderTemplates(({ [folder]: _old, ...others }) =>
                target.value ? { ...others, [folder]: target.value } : others,
              )
            }
          >
            <option value="">
              {above === undefined
                ? "None"
                : `Same as ${above} (${nameOf(chosen[above])})`}
            </option>
            {missing ? (
              <option value={own}>{nameOf(own)} (missing)</option>
            ) : null}
            {templates.map((path) => (
              <option key={path} value={path}>
                {nameOf(path)}
              </option>
            ))}
          </select>
        </div>
        {templates.length ? null : (
          <p>
            Notes in your {templatesFolder} folder work as templates. You don’t
            have any yet.
          </p>
        )}
        <footer>
          <SettingsButton type="submit">Done</SettingsButton>
        </footer>
      </form>
    </SettingsDialog>
  );
}
