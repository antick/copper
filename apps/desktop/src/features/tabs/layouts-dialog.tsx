import { Trash2 } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import type { SessionState } from "@/features/tabs/session-reducer";
import { useAppRequest } from "@/lib/app-requests";
import { fileStem } from "@/lib/paths";
import "./layouts-dialog.css";

/** Saves the open tabs under a name and brings them back. */
export function LayoutsDialog({
  session,
  onSave,
  onRemove,
  onOpen,
}: {
  session: SessionState;
  onSave: (name: string) => void;
  onRemove: (name: string) => void;
  onOpen: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  useAppRequest("show-layouts", () => setOpen(true));
  if (!open) return null;
  const layouts = session.layouts ?? [];
  const known = layouts.some((layout) => layout.name === name.trim());
  const count =
    session.tabs.length +
    (session.split?.panes.reduce((sum, pane) => sum + pane.tabs.length, 0) ??
      0);
  return (
    <SettingsDialog
      open
      title="Tab layouts"
      description="Save the open tabs and panes under a name, and open them again later."
      onOpenChange={setOpen}
    >
      {layouts.length ? (
        <ul className="copper-layouts">
          {layouts.map((layout) => {
            const paths = layout.panes.flatMap(({ paths }) => paths);
            return (
              <li key={layout.name}>
                <button
                  type="button"
                  onClick={() => {
                    onOpen(layout.name);
                    setOpen(false);
                  }}
                >
                  <strong>{layout.name}</strong>
                  <small>{paths.map(fileStem).join(", ")}</small>
                </button>
                <IconButton
                  label={`Delete the layout ${layout.name}`}
                  onClick={() => onRemove(layout.name)}
                >
                  <Trash2 size={14} strokeWidth={1.75} />
                </IconButton>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="copper-layouts-empty">There are no layouts yet.</p>
      )}
      <form
        className="copper-file-name-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || !count) return;
          onSave(name.trim());
          setName("");
        }}
      >
        <label className="copper-file-name-field">
          Name for the {count} open {count === 1 ? "tab" : "tabs"}
          <input
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <footer>
          <SettingsButton type="submit" disabled={!name.trim() || !count}>
            {known ? "Replace layout" : "Save layout"}
          </SettingsButton>
        </footer>
      </form>
    </SettingsDialog>
  );
}
