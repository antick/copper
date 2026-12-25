import { useLayoutEffect, useRef } from "react";
import {
  createCopperEditor,
  syncCopperEditorDocument,
} from "@/features/editor/create-editor";
export default function Editor({
  tab,
  changed,
}: {
  tab: { draft: string; name: string };
  changed: (text: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef({ tab, changed });
  current.current = { tab, changed };
  const view = useRef<ReturnType<typeof createCopperEditor> | null>(null);
  useLayoutEffect(() => {
    if (!host.current) return;
    const { draft, name } = current.current.tab;
    const editor = createCopperEditor({
      parent: host.current,
      doc: draft,
      path: name,
      // This window has no settings to turn it off.
      calculate: false,
      onDocChanged: (text) =>
        current.current.changed(
          current.current.tab.draft.includes("\r\n")
            ? text.replaceAll("\n", "\r\n")
            : text,
        ),
    });
    view.current = editor;
    editor.focus();
    return () => editor.destroy();
  }, []);
  useLayoutEffect(() => {
    const editor = view.current;
    if (
      editor &&
      editor.state.doc.toString() !== tab.draft.replace(/\r\n?/g, "\n")
    )
      syncCopperEditorDocument(editor, tab.draft);
  }, [tab.draft]);
  return <div className="copper-editor-host" ref={host} />;
}
