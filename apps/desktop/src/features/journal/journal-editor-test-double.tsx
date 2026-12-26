import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type {
  JournalEditorHandle,
  JournalEditorProps,
} from "@/features/journal/journal-editor";

/**
 * Stands in for the Journal editor in tests of saving, drafts and conflicts.
 * jsdom can't type into the real one, which has tests of its own.
 */
export const JournalEditor = forwardRef<
  JournalEditorHandle,
  JournalEditorProps
>(function JournalEditor(props, forwarded) {
  const { value, onChange, onSubmit, onCancel } = props;
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(forwarded, () => ({
    focus: () => ref.current?.focus(),
    selectAll: () => ref.current?.select(),
    insert: (before, after = "", linePrefix = false) => {
      const element = ref.current;
      if (!element) return;
      const { selectionStart: start, selectionEnd: end } = element;
      const lead =
        linePrefix && start > 0 && value[start - 1] !== "\n" ? "\n" : "";
      const selected = value.slice(start, end);
      onChange(
        `${value.slice(0, start)}${lead}${before}${selected}${after}${value.slice(end)}`,
      );
    },
  }));
  useEffect(() => {
    if (props.autoFocus) ref.current?.focus();
  }, [props.autoFocus]);
  return (
    <textarea
      ref={ref}
      aria-label={props.label}
      placeholder={props.placeholder}
      value={value}
      readOnly={props.readOnly}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          onSubmit();
        } else if (event.key === "Escape" && onCancel) {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }}
    />
  );
});
