import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, NotebookPen, SquareKanban, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NoticeBar } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import {
  JournalTextArea,
  type JournalTextAreaHandle,
} from "@/features/journal/journal-composer";
import { SettingsButton } from "@/features/settings/settings-controls";
import { QuickValues } from "@/features/tasks/quick-values";
import { copper } from "@/lib/copper";
import { isMacPlatform } from "@/lib/platform";
import { CAPTURE_SHOW_CHANNEL, type CaptureState } from "../../shared/capture";
import { parseQuickIssue } from "../../shared/quick-issue";

/** Unsaved text is kept for each Vault, also after Copper closes. */
const draftKey = (vaultId: string) => `copper:capture-draft:${vaultId}`;

const TARGET_KEY = "copper:capture-target";
const TARGETS = [
  {
    id: "journal",
    label: "Journal",
    icon: NotebookPen,
    field: "Journal entry",
  },
  { id: "note", label: "Note", icon: FileText, field: "Note" },
  { id: "issue", label: "Issue", icon: SquareKanban, field: "Issue" },
] as const;
type Target = (typeof TARGETS)[number]["id"];

const lastTarget = (): Target =>
  TARGETS.find(({ id }) => id === localStorage.getItem(TARGET_KEY))?.id ??
  "journal";

/** The first line is the title of an issue, the rest its description. */
function issueOf(text: string, kept: readonly string[]) {
  const [line = "", ...rest] = text.trim().split("\n");
  return {
    quick: parseQuickIssue(line, new Date(), kept),
    body: rest.join("\n").trim(),
  };
}

/** The small window that saves a thought from any app. */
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
  const [target, setTarget] = useState(lastTarget);
  /** Words of an issue's title that stay words. */
  const [kept, setKept] = useState<string[]>([]);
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
    if (!next) setKept([]);
    if (!vaultId) return;
    if (next) localStorage.setItem(draftKey(vaultId), next);
    else localStorage.removeItem(draftKey(vaultId));
  }

  async function save() {
    if (!vaultId || saving || !text.trim()) return;
    setSaving(true);
    setError("");
    try {
      if (target === "note") await copper.capture.note(vaultId, text);
      else if (target === "issue") {
        const { quick, body } = issueOf(text, kept);
        await copper.tasks.createIssue(vaultId, {
          title: quick.title,
          due: quick.due,
          labels: quick.labels,
          ...(quick.priority ? { priority: quick.priority } : {}),
          ...(body ? { body } : {}),
        });
      } else await copper.journal.createEntry(vaultId, text);
      change("");
      await copper.capture.close();
    } catch (cause) {
      setError(
        `Couldn’t save the text: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    } finally {
      setSaving(false);
    }
  }

  function pick(next: Target) {
    setTarget(next);
    localStorage.setItem(TARGET_KEY, next);
    editor.current?.focus();
  }

  const chosen = TARGETS.find(({ id }) => id === target) ?? TARGETS[0];
  const close = () => void copper.capture.close();
  if (!state) return null;
  return (
    <main
      className="copper-capture"
      aria-label="Quick capture"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) close();
        const digit = event.metaKey || event.ctrlKey ? Number(event.key) : 0;
        const next = TARGETS[digit - 1];
        if (next) {
          event.preventDefault();
          pick(next.id);
        }
      }}
    >
      <header>
        <strong>Quick capture</strong>
        <span>{vault ? vault.name : null}</span>
        {vault ? (
          <fieldset className="copper-view-switch" aria-label="Save as">
            {TARGETS.map(({ id, label, icon: Icon }, index) => (
              <button
                key={id}
                type="button"
                aria-pressed={id === target}
                title={`${label} (${isMacPlatform(appInfo.data?.platform) ? "⌘" : "Ctrl+"}${index + 1})`}
                onClick={() => pick(id)}
              >
                <Icon size={13} strokeWidth={1.75} aria-hidden />
                {label}
              </button>
            ))}
          </fieldset>
        ) : null}
        <IconButton label="Close and keep the text" onClick={close}>
          <X size={14} strokeWidth={1.75} />
        </IconButton>
      </header>
      {vault ? (
        <form
          className="copper-journal-composer"
          aria-label={`New ${chosen.field.toLowerCase()}`}
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <JournalTextArea
            key={vault.id}
            ref={editor}
            vaultId={vault.id}
            label={chosen.field}
            placeholder={
              target === "issue"
                ? "Call Sam tomorrow !! #work"
                : "Capture a thought…"
            }
            value={text}
            onChange={change}
            onSubmit={() => void save()}
            onCancel={close}
            disabled={saving}
            autoFocus
          >
            {target === "issue" ? (
              <QuickValues
                found={issueOf(text, kept).quick.found}
                onKeep={(words) => setKept((current) => [...current, words])}
              />
            ) : null}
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
