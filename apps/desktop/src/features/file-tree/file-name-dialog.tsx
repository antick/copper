import { useEffect, useId, useRef, useState } from "react";
import { SuggestInput, type Suggestion } from "@/components/ui/suggest-input";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { copper } from "@/lib/copper";
import type { RenamePreview } from "@/lib/copper/files";
import { leftLocked } from "../../../shared/locks";
import "./file-name-dialog.css";

interface NameRequest {
  title: string;
  label: string;
  initialValue?: string;
  description?: string;
  submitLabel: string;
  /** Values to offer while typing. The field works without them. */
  suggestions?: () => Promise<Suggestion[]>;
  onSubmit: (name: string) => Promise<unknown>;
  onReturnFocus?: () => void;
}

export function useFileNameDialog() {
  const [request, setRequest] = useState<NameRequest | null>(null);
  const [impact, setImpact] = useState<{
    preview: RenamePreview;
    from: string;
    to: string;
    resolve: (ok: boolean) => void;
  } | null>(null);
  async function reviewRename(vaultId: string, from: string, to: string) {
    const preview = await copper.files.previewRename(vaultId, from, to);
    if (
      !preview.updated.length &&
      !preview.failed &&
      !preview.unchecked &&
      !preview.locked?.length
    )
      return preview.review;
    const accepted = await new Promise<boolean>((resolve) =>
      setImpact({ preview, from, to, resolve }),
    );
    return accepted ? preview.review : null;
  }
  function complete(ok: boolean) {
    setImpact(null);
    impact?.resolve(ok);
  }
  return {
    requestName: setRequest,
    reviewRename,
    nameDialog: (
      <>
        {request ? (
          <FileNameDialog request={request} onClose={() => setRequest(null)} />
        ) : null}
        {impact && (
          <SettingsDialog
            open
            title="Review link updates"
            description={`“${impact.from}” → “${impact.to}”. Files with link updates: ${impact.preview.updated.length}.`}
            onOpenChange={(open) => {
              if (!open) complete(false);
            }}
          >
            <div className="copper-file-name-form">
              <ul className="copper-file-review">
                {impact.preview.updated.map((path, index) => {
                  const example = impact.preview.examples?.[index];
                  return (
                    <li key={path}>
                      <strong>{path}</strong>
                      {example && (
                        <>
                          <del>{example.before}</del>
                          <ins>{example.after}</ins>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
              {impact.preview.locked?.length ? (
                <p>
                  {leftLocked(impact.preview.locked)} Links there keep the old
                  name.
                </p>
              ) : null}
              {impact.preview.failed || impact.preview.unchecked ? (
                <p role="alert">
                  Some notes could not be checked. Their links may break.
                </p>
              ) : null}
              <footer>
                <button
                  type="button"
                  className="copper-text-button"
                  onClick={() => complete(false)}
                >
                  Cancel
                </button>
                <SettingsButton onClick={() => complete(true)}>
                  Confirm changes
                </SettingsButton>
              </footer>
            </div>
          </SettingsDialog>
        )}
      </>
    ),
  };
}

function FileNameDialog({
  request,
  onClose,
}: {
  request: NameRequest;
  onClose: () => void;
}) {
  const [value, setValue] = useState(request.initialValue ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const fieldId = useId();
  const pending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const { suggestions: load } = request;
  useEffect(() => {
    let live = true;
    void load?.().then(
      (found) => live && setSuggestions(found),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [load]);
  async function submit() {
    if (pending.current || !value.trim()) return;
    pending.current = true;
    setSaving(true);
    setError(null);
    try {
      await request.onSubmit(value.trim());
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The file operation failed. Please try again.",
      );
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  return (
    <SettingsDialog
      title={request.title}
      description={request.description ?? "Choose a name in this Vault."}
      open
      initialFocusRef={input}
      onReturnFocus={request.onReturnFocus}
      onOpenChange={(open) => {
        if (!open && !pending.current) onClose();
      }}
    >
      <form
        className="copper-file-name-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="copper-file-name-field">
          <label htmlFor={fieldId}> {request.label}</label>
          {request.suggestions ? (
            <SuggestInput
              inputRef={input}
              id={fieldId}
              autoFocus
              value={value}
              disabled={saving}
              onValue={setValue}
              suggestions={suggestions}
            />
          ) : (
            <input
              ref={input}
              id={fieldId}
              autoFocus
              value={value}
              disabled={saving}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </div>
        {error ? <p role="alert">{error}</p> : null}
        <footer>
          <button
            type="button"
            className="copper-text-button"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </button>
          <SettingsButton type="submit" disabled={saving || !value.trim()}>
            {saving ? "Saving…" : request.submitLabel}
          </SettingsButton>
        </footer>
      </form>
    </SettingsDialog>
  );
}
