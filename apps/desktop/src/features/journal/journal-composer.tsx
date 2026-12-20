import { Hash, Link2, ListChecks } from "lucide-react";
import {
  forwardRef,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useImperativeHandle,
  useRef,
  useSyncExternalStore,
} from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";

export interface JournalTextAreaHandle {
  focus: () => void;
}

/** Grows with its content up to the CSS max-height. */
function useAutoSize(
  ref: React.RefObject<HTMLTextAreaElement | null>,
  value: string,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: resize when the value changes
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [ref, value]);
}

/** Inserts text at the caret, wrapping any selection when `after` is given. */
export function insertAtSelection(
  element: HTMLTextAreaElement,
  value: string,
  before: string,
  after = "",
  linePrefix = false,
): { value: string; caret: number } {
  const start = element.selectionStart ?? value.length;
  const end = element.selectionEnd ?? value.length;
  const selected = value.slice(start, end);
  let prefix = before;
  if (linePrefix && start > 0 && value[start - 1] !== "\n")
    prefix = `\n${before}`;
  const next = `${value.slice(0, start)}${prefix}${selected}${after}${value.slice(end)}`;
  return {
    value: next,
    caret:
      start + prefix.length + selected.length + (selected ? after.length : 0),
  };
}

export const JournalTextArea = forwardRef<
  JournalTextAreaHandle,
  {
    value: string;
    onChange: (value: string) => void;
    onSubmit: () => void;
    onCancel?: () => void;
    label: string;
    placeholder?: string;
    disabled?: boolean;
    autoFocus?: boolean;
    children?: ReactNode;
  }
>(function JournalTextArea(
  {
    value,
    onChange,
    onSubmit,
    onCancel,
    label,
    placeholder,
    disabled,
    autoFocus,
    children,
  },
  forwarded,
) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(forwarded, () => ({
    focus: () => ref.current?.focus(),
  }));
  useAutoSize(ref, value);
  useEffect(() => {
    if (!autoFocus) return;
    const element = ref.current;
    element?.focus();
    element?.setSelectionRange(element.value.length, element.value.length);
  }, [autoFocus]);

  function insert(before: string, after = "", linePrefix = false) {
    const element = ref.current;
    if (!element) return;
    const result = insertAtSelection(element, value, before, after, linePrefix);
    onChange(result.value);
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(result.caret, result.caret);
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      onSubmit();
    } else if (event.key === "Escape" && onCancel) {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  }

  return (
    <>
      <textarea
        ref={ref}
        className="copper-journal-textarea"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        // Read-only rather than disabled while saving: a disabled field
        // loses keyboard focus, and the user should stay where they are.
        readOnly={disabled}
        aria-busy={disabled || undefined}
        rows={3}
        spellCheck
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="copper-journal-format-actions">
        <Tooltip content="Add tag">
          <IconButton
            label="Add tag"
            disabled={disabled}
            onClick={() => insert("#")}
          >
            <Hash size={15} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
        <Tooltip content="Add checklist item">
          <IconButton
            label="Add checklist item"
            disabled={disabled}
            onClick={() => insert("- [ ] ", "", true)}
          >
            <ListChecks size={15} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
        <Tooltip content="Link a note">
          <IconButton
            label="Link a note"
            disabled={disabled}
            onClick={() => insert("[[", "]]")}
          >
            <Link2 size={15} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
        <span className="copper-header-spacer" />
        {children}
      </div>
    </>
  );
});

export const JournalComposer = forwardRef<
  JournalTextAreaHandle,
  {
    value: string;
    onChange: (value: string) => void;
    onSubmit: () => void;
    saving: boolean;
    readOnly: boolean;
    shortcut: string;
    defaultTag?: string | null;
  }
>(function JournalComposer(
  { value, onChange, onSubmit, saving, readOnly, shortcut, defaultTag },
  ref,
) {
  const empty = !value.trim();
  return (
    <form
      className="copper-journal-composer"
      aria-label="New journal entry"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <JournalTextArea
        ref={ref}
        label="Journal entry"
        placeholder={
          defaultTag === null
            ? "Save to All entries or include a nested #tag…"
            : defaultTag
              ? `Capture a thought in #${defaultTag}…`
              : "Capture a thought… use #tags, - [ ] checklists and [[note links]]"
        }
        value={value}
        onChange={onChange}
        onSubmit={onSubmit}
        disabled={readOnly}
      >
        <span className="copper-journal-hint" aria-hidden>
          {shortcut} to save
        </span>
        <button
          type="submit"
          className="copper-task-primary"
          disabled={empty || saving}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </JournalTextArea>
    </form>
  );
});

/** Unsent composer text survives switching workspace modes in a session. */
const composerDrafts = new Map<string, { text: string; pending: boolean }>();
const draftListeners = new Set<() => void>();

function subscribeDraft(listener: () => void) {
  draftListeners.add(listener);
  return () => {
    draftListeners.delete(listener);
  };
}

function writeDraft(key: string, text: string, pending = false) {
  // Each edit gets a distinct revision, even if the same text is retyped.
  const revision = { text, pending };
  if (text) composerDrafts.set(key, revision);
  else composerDrafts.delete(key);
  for (const listener of draftListeners) listener();
  return revision;
}

/**
 * Owns the composer text so typing re-renders only the composer, not the
 * timeline. `onSubmit` resolves true when the entry was saved.
 */
export const JournalComposerPanel = forwardRef<
  JournalTextAreaHandle,
  {
    draftKey: string;
    onSubmit: (body: string) => Promise<boolean>;
    saving: boolean;
    shortcut: string;
    defaultTag?: string | null;
  }
>(function JournalComposerPanel(
  { draftKey, onSubmit, saving, shortcut, defaultTag },
  ref,
) {
  const revision = useSyncExternalStore(subscribeDraft, () =>
    composerDrafts.get(draftKey),
  );
  const draft = revision?.text ?? "";
  return (
    <JournalComposer
      ref={ref}
      value={draft}
      onChange={(text) => writeDraft(draftKey, text)}
      onSubmit={() => {
        if (
          !revision ||
          !draft.trim() ||
          saving ||
          revision.pending ||
          composerDrafts.get(draftKey) !== revision
        )
          return;
        // A remounted composer can edit the text, but the submitted revision
        // stays locked until its original save settles.
        const submitted = writeDraft(draftKey, draft, true);
        void onSubmit(draft).then((saved) => {
          if (composerDrafts.get(draftKey) === submitted)
            writeDraft(draftKey, saved ? "" : draft);
        });
      }}
      readOnly={saving}
      saving={saving || Boolean(revision?.pending)}
      shortcut={shortcut}
      defaultTag={defaultTag}
    />
  );
});

/** Adds text to a Vault's unsent composer draft, e.g. a recovered edit. */
export function appendJournalComposerDraft(draftKey: string, text: string) {
  const current = composerDrafts.get(draftKey)?.text ?? "";
  writeDraft(draftKey, current.trim() ? `${current}\n\n${text}` : text);
}
