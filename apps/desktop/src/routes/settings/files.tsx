import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import {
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
      description="Control where attachments and library PDFs are written inside a Vault."
    >
      <SettingsSection title="Attachments">
        <FolderSettingRow
          setting="attachmentFolder"
          label="Attachment folder"
          description="Relative Vault folder used when files are dropped into the editor."
          noun="attachment folder"
        />
      </SettingsSection>
      <SettingsSection title="Library">
        <FolderSettingRow
          setting="libraryFolder"
          label="Library folder"
          description="Relative Vault folder where Add PDF to Library copies PDFs and their notes. Existing items stay where they are."
          noun="library folder"
        />
      </SettingsSection>
      <p className="copper-settings-footnote">
        Tasks and projects are Markdown files kept in Copper’s hidden workspace
        area inside the Vault.
      </p>
    </SettingsPage>
  );
}

function FolderSettingRow({
  setting,
  label,
  description,
  noun,
}: {
  setting: "attachmentFolder" | "libraryFolder";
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
      setting === "libraryFolder"
        ? validateNoteFolder
        : validateAttachmentFolder;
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
