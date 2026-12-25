import { useRef, useState } from "react";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { templateName } from "@/features/templates/template";
import "@/features/file-tree/file-name-dialog.css";

export const SAMPLE_TEMPLATE = `---
type: meeting
date: {{date}}
---

# {{title}}

People:

## Agenda

-

## Next steps

- [ ]
`;

/** Picks a template and names the new note. */
export function NewFromTemplateDialog({
  templates,
  folder,
  onCreate,
  onCreateSample,
  onClose,
}: {
  templates: readonly string[];
  /** The templates folder. */
  folder: string;
  onCreate: (template: string, name: string) => Promise<void>;
  onCreateSample: () => Promise<void>;
  onClose: () => void;
}) {
  const [template, setTemplate] = useState(templates[0] ?? "");
  const [name, setName] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn’t create the note.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsDialog
      title="New note from template"
      description={
        templates.length
          ? `Templates are the notes in your ${folder} folder.`
          : `Notes in your ${folder} folder work as templates. You don’t have any yet.`
      }
      open
      initialFocusRef={field}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <form
        className="copper-file-name-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!templates.length) void run(onCreateSample);
          else if (name.trim()) void run(() => onCreate(template, name.trim()));
        }}
      >
        {templates.length ? (
          <div className="copper-file-name-field">
            <label htmlFor="copper-template">Template</label>
            <select
              id="copper-template"
              className="copper-settings-select"
              value={template}
              disabled={busy}
              onChange={(event) => setTemplate(event.target.value)}
            >
              {templates.map((path) => (
                <option key={path} value={path}>
                  {templateName(path, folder)}
                </option>
              ))}
            </select>
            <label htmlFor="copper-template-note">Note name</label>
            <input
              id="copper-template-note"
              ref={field}
              value={name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
        ) : (
          <p>
            A template can use <code>{"{{title}}"}</code>,{" "}
            <code>{"{{date}}"}</code> and <code>{"{{time}}"}</code>. Copper
            fills them in when you use it.
          </p>
        )}
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button
            type="button"
            className="copper-text-button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <SettingsButton
            type="submit"
            disabled={busy || (templates.length > 0 && !name.trim())}
          >
            {templates.length ? "Create note" : "Create a sample template"}
          </SettingsButton>
        </footer>
      </form>
    </SettingsDialog>
  );
}
