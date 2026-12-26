import type { EditorView } from "@codemirror/view";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { showNotice } from "@/components/shell/notice";
import { savePicture } from "@/features/editor/attachment-place";
import {
  createCopperEditor,
  setCopperEditorCalculations,
  setCopperEditorReadOnly,
  setCopperEditorSpellCheck,
  syncCopperEditorDocument,
} from "@/features/editor/create-editor";
import { loadVaultImage } from "@/features/editor/load-vault-image";
import { useSettings } from "@/features/settings/settings-provider";
import { copper } from "@/lib/copper";
import { linkTarget } from "../../../shared/vault-links";

export interface JournalEditorHandle {
  focus: () => void;
  selectAll: () => void;
  /** Adds text around the selection, or on a line of its own. */
  insert: (before: string, after?: string, linePrefix?: boolean) => void;
}

export interface JournalEditorProps {
  vaultId: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  label: string;
  placeholder?: string;
  readOnly?: boolean;
  autoFocus?: boolean;
}

/** The editor of notes, made small for writing Journal entries. */
export const JournalEditor = forwardRef<
  JournalEditorHandle,
  JournalEditorProps
>(function JournalEditor(props, forwarded) {
  const { vaultId, value, label, placeholder, readOnly } = props;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const { attachmentFolder, smallerPictures, calculations, spellCheck } =
    useSettings();
  const latest = useRef({
    ...props,
    attachmentFolder,
    smallerPictures,
    calculations,
  });
  latest.current = {
    ...props,
    attachmentFolder,
    smallerPictures,
    calculations,
  };

  useEffect(() => {
    if (!host.current) return;
    const editor = createCopperEditor({
      parent: host.current,
      doc: latest.current.value,
      ariaLabel: label,
      placeholder,
      compact: true,
      calculate: latest.current.calculations,
      onDocChanged: (text) => latest.current.onChange(text),
      completions: {
        suggestLinks: (text) => copper.search.suggestLinks(vaultId, text, ""),
        onError: () => undefined,
      },
      loadImage: async (path) =>
        (await loadVaultImage(vaultId, decodeURIComponent(path))).url,
      onPasteImages: (images) => {
        void (async () => {
          for (const image of images) {
            const saved = await savePicture(
              vaultId,
              latest.current,
              "Journal.md",
              image,
            );
            if (view.current !== editor || editor.state.readOnly) return;
            editor.dispatch(
              editor.state.replaceSelection(`![](${linkTarget(saved)})`),
              { userEvent: "input.paste", scrollIntoView: true },
            );
          }
        })().catch((cause: unknown) =>
          showNotice({
            text: `Couldn’t paste the image: ${cause instanceof Error ? cause.message : String(cause)}`,
          }),
        );
      },
    });
    view.current = editor;
    setCopperEditorReadOnly(editor, Boolean(latest.current.readOnly));
    if (latest.current.autoFocus) {
      editor.dispatch({ selection: { anchor: editor.state.doc.length } });
      editor.focus();
    }
    return () => {
      view.current = null;
      editor.destroy();
    };
  }, [vaultId, label, placeholder]);

  useEffect(() => {
    if (view.current) syncCopperEditorDocument(view.current, value);
  }, [value]);
  useEffect(() => {
    if (view.current) setCopperEditorCalculations(view.current, calculations);
  }, [calculations]);
  useEffect(() => {
    if (view.current) setCopperEditorSpellCheck(view.current, spellCheck);
  }, [spellCheck]);
  useEffect(() => {
    if (view.current) setCopperEditorReadOnly(view.current, Boolean(readOnly));
  }, [readOnly]);
  useImperativeHandle(forwarded, () => ({
    focus: () => view.current?.focus(),
    selectAll: () => {
      const editor = view.current;
      if (!editor) return;
      editor.dispatch({
        selection: { anchor: 0, head: editor.state.doc.length },
      });
      editor.focus();
    },
    insert: (before, after = "", linePrefix = false) => {
      const editor = view.current;
      if (!editor || editor.state.readOnly) return;
      const { doc, selection } = editor.state;
      const { from, to } = selection.main;
      const selected = doc.sliceString(from, to);
      const start =
        linePrefix && from > 0 && doc.sliceString(from - 1, from) !== "\n"
          ? `\n${before}`
          : before;
      const caret = from + start.length + selected.length;
      editor.dispatch({
        changes: { from, to, insert: `${start}${selected}${after}` },
        selection: { anchor: selected ? caret + after.length : caret },
        userEvent: "input",
      });
      editor.focus();
    },
  }));

  return (
    <div
      ref={host}
      className="copper-journal-text"
      aria-busy={readOnly || undefined}
      onKeyDownCapture={(event) => {
        // The editor would add a line first.
        if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
        event.preventDefault();
        event.stopPropagation();
        latest.current.onSubmit();
      }}
      onKeyDown={(event) => {
        // Suggestions close first.
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (!latest.current.onCancel) return;
        event.preventDefault();
        event.stopPropagation();
        latest.current.onCancel();
      }}
    />
  );
});
