import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { PreferenceSwitch } from "@/features/settings/preference-switch";
import {
  SettingsButton,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsStatus,
  SettingsTextField,
} from "@/features/settings/settings-controls";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import {
  normalizeHiddenFolders,
  validateAttachmentFolder,
  validateNoteFolder,
} from "@/lib/copper/attachment-folder";

export const Route = createFileRoute("/settings/files")({
  component: FilesSettings,
});

export function FilesSettings() {
  return (
    <SettingsPage
      title="Files & Links"
      description="Control where files are written inside a Vault and which folders you see."
    >
      <SettingsSection title="Attachments">
        <FolderSettingRow
          setting="attachmentFolder"
          label="Attachment folder"
          description="Relative Vault folder for files that you drop or paste. {note} stands for the name of the note, and {folder} for its folder. A file that is already there is not saved twice."
          noun="attachment folder"
        />
        <PreferenceSwitch
          setting="smallerPictures"
          label="Make large pictures smaller"
          description="Pictures that you paste are saved as WebP, at most 2,400 pixels wide or high, when that makes the file smaller."
        />
      </SettingsSection>
      <SettingsSection title="Library">
        <FolderSettingRow
          setting="libraryFolder"
          label="Library folder"
          description="Relative Vault folder where Add PDF to Library and Clip web page save their files. Existing items stay where they are."
          noun="library folder"
        />
        <PreferenceSwitch
          setting="darkPdfPages"
          label="Dark PDF pages"
          description="Shows the pages of PDFs in dark colors. The files, saved pictures and exports stay as they are."
        />
      </SettingsSection>
      <SettingsSection title="Templates">
        <FolderSettingRow
          setting="templatesFolder"
          label="Templates folder"
          description="Notes in this folder show in the / menu and in New note from template. They can use {{title}}, {{date}}, {{time}} and {{date:FORMAT}}, such as {{date:D MMMM YYYY}}."
          noun="templates folder"
        />
      </SettingsSection>
      <SettingsSection title="File list">
        <PreferenceSwitch
          setting="showEveryFile"
          label="Show every file"
          description="Also lists files that only another app can open."
        />
        <PreferenceSwitch
          setting="showExtensions"
          label="Show file extensions"
          description="Shows full names, such as plan.md, in the file tree."
        />
        <PreferenceSwitch
          setting="useGitignore"
          label="Follow .gitignore"
          description="Leaves files and folders that a .gitignore file names out of the file tree. Search still finds notes in them."
        />
      </SettingsSection>
      <SettingsSection title="Hidden folders">
        <HiddenFoldersRow />
      </SettingsSection>
      <p className="copper-settings-footnote">
        Tasks and projects are Markdown files kept in Copper’s hidden workspace
        area inside the Vault.
      </p>
    </SettingsPage>
  );
}

/** Folders that stay in the Vault but out of sight. */
function HiddenFoldersRow() {
  const settings = useSettings();
  const save = useSaveSettings();
  const errorId = useId();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const folders = settings.hiddenFolders ?? [];

  function store(hiddenFolders: string[]) {
    save.mutate(
      { ...settings, hiddenFolders: normalizeHiddenFolders(hiddenFolders) },
      { onError: () => setError("Couldn’t save the change. Try again.") },
    );
  }

  function add() {
    const result = validateAttachmentFolder(draft);
    if (!result.valid) {
      setError(result.message);
      return;
    }
    setError(null);
    setDraft("");
    store([...folders, result.folder]);
  }

  return (
    <SettingsRow
      label="Hide these folders"
      description="Their notes are left out of the file tree, note lists, search and link suggestions in every Vault. The files stay where they are, and links to them still work."
      control={
        <div className="copper-hidden-folders">
          {folders.length ? (
            <ul aria-label="Hidden folders">
              {folders.map((folder) => (
                <li key={folder}>
                  {folder}
                  <SettingsButton
                    aria-label={`Show ${folder}`}
                    disabled={save.isPending}
                    onClick={() =>
                      store(folders.filter((item) => item !== folder))
                    }
                  >
                    Show
                  </SettingsButton>
                </li>
              ))}
            </ul>
          ) : null}
          <SettingsTextField
            aria-label="Folder to hide"
            aria-describedby={error ? errorId : undefined}
            aria-invalid={error ? true : undefined}
            placeholder="Folder path, then Enter"
            spellCheck={false}
            value={draft}
            disabled={save.isPending}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
            }}
          />
          {error ? (
            <SettingsStatus id={errorId} tone="error">
              {error}
            </SettingsStatus>
          ) : null}
        </div>
      }
    />
  );
}

function FolderSettingRow({
  setting,
  label,
  description,
  noun,
}: {
  setting: "attachmentFolder" | "libraryFolder" | "templatesFolder";
  label: string;
  description: string;
  noun: string;
}) {
  const settings = useSettings();
  const save = useSaveSettings();
  const errorId = useId();
  const saved = settings[setting];
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const message =
    error ??
    (saveFailed
      ? `Couldn’t save the ${noun}. The previous folder is still in use. Please try again.`
      : null);

  useEffect(() => setDraft(saved), [saved]);

  function commit() {
    if (save.isPending) return;
    const validate =
      setting === "attachmentFolder"
        ? validateAttachmentFolder
        : validateNoteFolder;
    const result = validate(draft);
    if (!result.valid) {
      setError(result.message);
      return;
    }

    setError(null);
    setDraft(result.folder);
    if (result.folder !== saved) {
      setSaveFailed(false);
      save.mutate(
        { ...settings, [setting]: result.folder },
        {
          onError: () => {
            setSaveFailed(true);
            setDraft(saved);
          },
        },
      );
    }
  }

  return (
    <SettingsRow
      label={label}
      description={description}
      control={
        <div className="copper-settings-inline-control">
          <SettingsTextField
            aria-label={label}
            aria-describedby={message ? errorId : undefined}
            aria-invalid={message ? true : undefined}
            disabled={save.isPending}
            spellCheck={false}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
            }}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
              }
            }}
          />
          {message ? (
            <SettingsStatus id={errorId} tone="error">
              {message}
            </SettingsStatus>
          ) : null}
        </div>
      }
    />
  );
}
