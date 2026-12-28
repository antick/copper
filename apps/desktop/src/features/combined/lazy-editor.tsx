import { EditorView } from "@codemirror/view";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { CopperEditor } from "@/features/editor/copper-editor";

/** Up and down go on in the next note at the end of one. */
export function crossSections(event: KeyboardEvent, page: HTMLElement | null) {
  if (
    (event.key !== "ArrowDown" && event.key !== "ArrowUp") ||
    event.altKey ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey ||
    !page
  )
    return;
  const element = (event.target as HTMLElement).closest<HTMLElement>(
    ".cm-editor",
  );
  const view = element && EditorView.findFromDOM(element);
  if (!view?.hasFocus) return;
  const { main } = view.state.selection;
  const down = event.key === "ArrowDown";
  if (main.head !== (down ? view.state.doc.length : 0)) return;
  if (!element) return;
  const editors = [...page.querySelectorAll<HTMLElement>(".cm-editor")];
  const next = editors[editors.indexOf(element) + (down ? 1 : -1)];
  const other = next && EditorView.findFromDOM(next);
  if (!other) return;
  event.preventDefault();
  other.focus();
  other.dispatch({
    selection: { anchor: down ? 0 : other.state.doc.length },
    scrollIntoView: true,
  });
}

/** Many editors at once are slow, so each starts when it is almost visible. */
export function LazyEditor({
  vaultId,
  path,
  livePreview,
  focused,
  onOpen,
}: {
  vaultId: string;
  path: string;
  livePreview: boolean;
  focused: boolean;
  onOpen: (path: string) => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !place.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) setNear(true);
      },
      { rootMargin: "900px" },
    );
    observer.observe(place.current);
    return () => observer.disconnect();
  }, [near]);
  return near ? (
    <CopperEditor
      vaultId={vaultId}
      path={path}
      fileKind="markdown"
      livePreviewEnabled={livePreview}
      focused={focused}
      onLink={onOpen}
    />
  ) : (
    <div ref={place} className="copper-combined-waiting" />
  );
}
