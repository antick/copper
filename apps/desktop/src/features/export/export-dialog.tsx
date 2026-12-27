import { useEffect, useMemo, useRef, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import {
  EXPORT_FORMATS,
  type ExportKind,
  type ExportPart,
  exportAs,
  previewParts,
} from "@/features/export/note-export";
import {
  SettingsButton,
  SettingsSelect,
} from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import { useAppRequest } from "@/lib/app-requests";
import { messageOf } from "@/lib/message-of";
import {
  EXPORT_LOOKS,
  type ExportLook,
  exportStyles,
} from "@/reader/export-document";
import "./export-dialog.css";

const LOOK_NAMES: Record<ExportLook, string> = {
  page: "Page",
  manuscript: "Manuscript",
  book: "Book",
};

/** Answers every request for an export with choices. */
export function ExportDialogHost({ vaultId }: { vaultId: string }) {
  const [asked, setAsked] = useState<{
    title: string;
    parts: readonly ExportPart[];
    collection?: boolean;
    onReturnFocus?: () => void;
  }>();
  useAppRequest("export-notes", setAsked);
  return asked ? (
    <ExportDialog
      vaultId={vaultId}
      {...asked}
      onClose={() => setAsked(undefined)}
    />
  ) : null;
}

export function ExportDialog({
  vaultId,
  title,
  parts,
  collection = false,
  onReturnFocus,
  onClose,
}: {
  vaultId: string;
  title: string;
  parts: readonly ExportPart[];
  /** These are the notes of a folder, even when there is only one. */
  collection?: boolean;
  onReturnFocus?: () => void;
  onClose: () => void;
}) {
  const settings = useSettings();
  const save = useSaveSettings();
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [format, setFormat] = useState<ExportKind>("pdf");
  const [contents, setContents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const look = settings.exportLook as ExportLook;
  const several = collection || parts.length > 1;
  const chosen = useMemo(
    () => parts.filter(({ path }) => !left.has(path)),
    [parts, left],
  );
  async function run() {
    setBusy(true);
    setError("");
    try {
      const text = await exportAs(vaultId, title, chosen, {
        format,
        look,
        contents,
        collection: several,
      });
      if (text) {
        showNotice({ text });
        onClose();
        return;
      }
    } catch (cause) {
      setError(messageOf(cause) || "Couldn’t export the notes.");
    }
    setBusy(false);
  }
  return (
    <SettingsDialog
      open
      wide
      title={several ? "Export notes" : `Export “${title}”`}
      description={
        several
          ? `Combine notes from “${title}” into one document, or make a website of them.`
          : "Pictures, diagrams and formulas go into the file."
      }
      onReturnFocus={onReturnFocus}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <div className="copper-export">
        <div className="copper-export-choices">
          <fieldset>
            <legend>Format</legend>
            {(Object.keys(EXPORT_FORMATS) as ExportKind[]).map((one) => (
              <label key={one}>
                <input
                  type="radio"
                  name="export-format"
                  checked={format === one}
                  onChange={() => setFormat(one)}
                />
                {EXPORT_FORMATS[one]}
              </label>
            ))}
          </fieldset>
          <div className="copper-export-look">
            <label htmlFor="copper-export-look">Style</label>
            <SettingsSelect
              id="copper-export-look"
              value={look}
              onChange={({ target }) =>
                save.mutate({ ...settings, exportLook: target.value })
              }
            >
              {EXPORT_LOOKS.map((one) => (
                <option key={one} value={one}>
                  {LOOK_NAMES[one]}
                </option>
              ))}
            </SettingsSelect>
          </div>
          {!several && (format === "pdf" || format === "html") ? (
            <label className="copper-export-contents">
              <input
                type="checkbox"
                checked={contents}
                onChange={({ target }) => setContents(target.checked)}
              />
              Start with a contents list
            </label>
          ) : null}
          {several ? (
            <div className="copper-export-notes">
              <button
                className="copper-text-button"
                type="button"
                disabled={busy}
                onClick={() =>
                  setLeft(
                    new Set(left.size ? [] : parts.map(({ path }) => path)),
                  )
                }
              >
                {left.size ? "Select all" : "Clear selection"}
              </button>
              <div className="copper-file-review">
                {parts.map(({ path, label }) => (
                  <label key={path}>
                    <input
                      type="checkbox"
                      checked={!left.has(path)}
                      disabled={busy}
                      onChange={({ target }) => {
                        const next = new Set(left);
                        if (target.checked) next.delete(path);
                        else next.add(path);
                        setLeft(next);
                      }}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <Preview vaultId={vaultId} parts={chosen} look={look} />
      </div>
      <div className="copper-file-name-form">
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <span role="status">
            {busy ? "Exporting…" : several ? `${chosen.length} selected` : ""}
          </span>
          <button
            type="button"
            className="copper-text-button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <SettingsButton
            disabled={busy || !chosen.length}
            onClick={() => void run()}
          >
            Export {EXPORT_FORMATS[format]}
          </SettingsButton>
        </footer>
      </div>
    </SettingsDialog>
  );
}

/** The start of the export. Its styles can't leave this place. */
function Preview({
  vaultId,
  parts,
  look,
}: {
  vaultId: string;
  parts: readonly ExportPart[];
  look: ExportLook;
}) {
  const place = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState<string>();
  const first = parts
    .slice(0, 2)
    .map(({ path }) => path)
    .join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the first notes are shown
  useEffect(() => {
    let live = true;
    previewParts(vaultId, parts).then(
      (next) => live && setHtml(next),
      () => live && setHtml(""),
    );
    return () => {
      live = false;
    };
  }, [vaultId, first]);
  useEffect(() => {
    const host = place.current;
    if (!host || html === undefined) return;
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `${exportStyles(look, ".sheet")}\n.sheet { margin: 0 auto; padding: 1.5rem; } article + article { margin-top: 3rem; } a { pointer-events: none; }`;
    const sheet = document.createElement("div");
    sheet.className = "sheet";
    // The same cleaned HTML that goes into the file. It has no scripts.
    sheet.innerHTML = html;
    root.replaceChildren(style, sheet);
  }, [html, look]);
  return (
    <section
      className="copper-export-preview"
      aria-label="Preview"
      aria-busy={html === undefined}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard scrolls it
      tabIndex={0}
    >
      <div ref={place} inert />
    </section>
  );
}
