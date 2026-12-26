import { useState } from "react";
import { showNotice } from "@/components/shell/notice";
import {
  exportFolder,
  type NoteExportFormat,
} from "@/features/export/note-export";
import type { FileTreeNode } from "@/features/file-tree/types";
import { collectMarkdownNotes } from "@/features/search/notes-from-tree";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";

export function FolderExportDialog({
  vaultId,
  folder,
  onReturnFocus,
  onClose,
}: {
  vaultId: string;
  folder: FileTreeNode;
  onReturnFocus: () => void;
  onClose: () => void;
}) {
  const [paths] = useState(() =>
    collectMarkdownNotes(folder).map((note) => note.path),
  );
  const [selected, setSelected] = useState(() => new Set(paths));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(format: NoteExportFormat) {
    setBusy(true);
    setError("");
    try {
      const result = await exportFolder(
        vaultId,
        folder.path,
        paths.filter((path) => selected.has(path)),
        format,
      );
      if (result === "saved") {
        showNotice({ text: `${format.toUpperCase()} export saved.` });
        onClose();
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn’t export the notes.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <SettingsDialog
      open
      title="Export notes"
      description={`Combine notes from “${folder.name}” into one document with a linked table of contents.`}
      onReturnFocus={onReturnFocus}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      {paths.length ? (
        <div>
          <button
            className="copper-text-button"
            type="button"
            disabled={busy}
            onClick={() =>
              setSelected(new Set(selected.size === paths.length ? [] : paths))
            }
          >
            {selected.size === paths.length ? "Clear selection" : "Select all"}
          </button>
          <div className="copper-file-review">
            {paths.map((path) => (
              <div key={path}>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.has(path)}
                    disabled={busy}
                    onChange={(event) => {
                      const next = new Set(selected);
                      if (event.target.checked) next.add(path);
                      else next.delete(path);
                      setSelected(next);
                    }}
                  />{" "}
                  {path.slice(folder.path.length + 1)}
                </label>
              </div>
            ))}
          </div>
          <div className="copper-file-name-form">
            {error && <p role="alert">{error}</p>}
            <footer>
              <span role="status">
                {busy ? "Exporting…" : `${selected.size} selected`}
              </span>
              <SettingsButton
                disabled={busy || !selected.size}
                onClick={() => void run("html")}
              >
                Export HTML
              </SettingsButton>
              <SettingsButton
                disabled={busy || !selected.size}
                onClick={() => void run("pdf")}
              >
                Export PDF
              </SettingsButton>
            </footer>
          </div>
        </div>
      ) : (
        <p>This folder has no Markdown notes.</p>
      )}
    </SettingsDialog>
  );
}
