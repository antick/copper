import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NoticeBar } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import {
  JournalTextArea,
  type JournalTextAreaHandle,
} from "@/features/journal/journal-composer";
import { SettingsButton } from "@/features/settings/settings-controls";
import { copper } from "@/lib/copper";
import { isMacPlatform } from "@/lib/platform";
import { CAPTURE_SHOW_CHANNEL, type CaptureState } from "../../shared/capture";

/** Unsaved text is kept for each Vault, also after Copper closes. */
const draftKey = (vaultId: string) => `copper:capture-draft:${vaultId}`;

/** The small window that writes a Journal entry from any app. */
export function CaptureWindow() {
  const queryClient = useQueryClient();
  const appInfo = useQuery({
    queryKey: ["app-info"],
    queryFn: () => copper.system.appInfo(),
  });
  const [state, setState] = useState<CaptureState>();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const editor = useRef<JournalTextAreaHandle>(null);
  const vault = state?.vault;
  const vaultId = vault?.id;

  useEffect(() => {
    const failed = (cause: unknown) => {
      setState({ vault: null });
      setError(cause instanceof Error ? cause.message : String(cause));
    };
    copper.capture.state().then(setState, failed);
    return window.copperDesktop?.on(CAPTURE_SHOW_CHANNEL, (next) => {
      setState(next as CaptureState);
      // Settings, such as the theme, can have changed while it was hidden.
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
      editor.current?.focus();
    });
  }, [queryClient]);

  useEffect(() => {
    setError("");
    setText(vaultId ? (localStorage.getItem(draftKey(vaultId)) ?? "") : "");
  }, [vaultId]);

  function change(next: string) {
    setText(next);
    if (!vaultId) return;
    if (next) localStorage.setItem(draftKey(vaultId), next);
    else localStorage.removeItem(draftKey(vaultId));
  }

  async function save() {
    if (!vaultId || saving || !text.trim()) return;
    setSaving(true);
    setError("");
    try {
      await copper.journal.createEntry(vaultId, text);
      change("");
      await copper.capture.close();
    } catch (cause) {
      setError(
        `Couldn’t save the entry: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    } finally {
      setSaving(false);
    }
  }

  const close = () => void copper.capture.close();
  if (!state) return null;
  return (
    <main
      className="copper-capture"
      aria-label="Quick capture"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) close();
      }}
    >
      <header>
        <strong>Quick capture</strong>
        <span>{vault ? `Journal in ${vault.name}` : null}</span>
        <IconButton label="Close and keep the text" onClick={close}>
          <X size={14} strokeWidth={1.75} />
        </IconButton>
      </header>
      {vault ? (
        <form
          className="copper-journal-composer"
          aria-label="New journal entry"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <JournalTextArea
            key={vault.id}
            ref={editor}
            vaultId={vault.id}
            label="Journal entry"
            placeholder="Capture a thought…"
            value={text}
            onChange={change}
            onSubmit={() => void save()}
            onCancel={close}
            disabled={saving}
            autoFocus
          >
            <span className="copper-journal-hint" aria-hidden>
              {isMacPlatform(appInfo.data?.platform) ? "⌘↩" : "Ctrl+Enter"} to
              save
            </span>
            <button
              type="submit"
              className="copper-task-primary"
              disabled={saving || !text.trim()}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </JournalTextArea>
          {error ? <p role="alert">{error}</p> : null}
        </form>
      ) : (
        <div className="copper-capture-empty">
          <p>{error || "Open a Vault in Copper first."}</p>
          <SettingsButton onClick={() => void copper.capture.openMain()}>
            Open Copper
          </SettingsButton>
        </div>
      )}
      <NoticeBar />
    </main>
  );
}
