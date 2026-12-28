import type { EditorView } from "@codemirror/view";
import { useEffect, useRef } from "react";
import { showNotice } from "@/components/shell/notice";
import { OUTLINE_EVENT } from "@/features/editor/outline-event";
import { placeIn } from "@/features/library/reading-place";
import {
  changeSpokenText,
  listenForReadAloud,
  readAloudNow,
  startReading,
  stopReading,
  useReadAloud,
} from "@/features/read-aloud/player";
import {
  editorFollows,
  markInEditor,
  markInReader,
} from "@/features/read-aloud/sentence-mark";

const CHANGE_MS = 200;

/** Lets the note in an editor or in the reading view be read aloud. */
export function ReadAloudTarget({
  vaultId,
  path,
  view,
  reading,
  focused,
}: {
  vaultId: string;
  path: string;
  view: EditorView;
  reading: boolean;
  focused: boolean;
}) {
  const latest = useRef({ reading, focused });
  latest.current = { reading, focused };
  const player = useReadAloud();
  const own = player.vaultId === vaultId && player.path === path;
  const sentence =
    own && player.phase !== "off" && player.phase !== "no-voice"
      ? player.sentences[player.index]
      : undefined;
  const reader = () =>
    latest.current.reading
      ? (view.dom
          .closest(".copper-editor-document")
          ?.querySelector<HTMLElement>(".read-scroll") ?? null)
      : null;
  const readerRef = useRef(reader);
  readerRef.current = reader;

  useEffect(
    () =>
      listenForReadAloud(() => {
        // A page can cover the open tabs, which stay in the document.
        if (!latest.current.focused || view.dom.closest("[hidden]"))
          return false;
        const { doc, selection } = view.state;
        const { from, empty } = selection.main;
        const scroll = readerRef.current() ?? view.scrollDOM;
        // From the selection, or else from what is on screen.
        const at =
          !latest.current.reading && !empty
            ? from
            : scroll.scrollTop > 0
              ? doc.line(Math.min(doc.lines, placeIn(scroll).line)).from
              : 0;
        void startReading({ vaultId, path }, doc.toString(), at).then(
          (started) => {
            if (!started)
              showNotice({ text: "This note has no text to read aloud." });
          },
        );
        return true;
      }),
    [vaultId, path, view],
  );

  // The note closes, so its text is no longer there to follow.
  useEffect(
    () => () => {
      const now = readAloudNow();
      if (now.vaultId === vaultId && now.path === path) stopReading();
    },
    [vaultId, path],
  );

  useEffect(() => {
    if (!own) return;
    let timer: number | undefined;
    const changed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => changeSpokenText(view.state.doc.toString()),
        CHANGE_MS,
      );
    };
    view.dom.addEventListener(OUTLINE_EVENT, changed);
    return () => {
      window.clearTimeout(timer);
      view.dom.removeEventListener(OUTLINE_EVENT, changed);
    };
  }, [own, view]);

  const shown = useRef(false);
  useEffect(() => {
    if (!sentence && !shown.current) return;
    const first = !shown.current;
    shown.current = Boolean(sentence);
    if (view.dom.isConnected)
      markInEditor(
        view,
        reading ? undefined : sentence,
        first || editorFollows(view),
      );
    if (!reading) {
      markInReader(shown, null, undefined);
      return;
    }
    // The reading view draws itself a moment after it opens.
    let tries = 0;
    let frame = 0;
    const draw = () => {
      const scroll = readerRef.current();
      if (
        !scroll?.querySelector("[data-source-start]") &&
        sentence &&
        tries++ < 60
      )
        frame = requestAnimationFrame(draw);
      else markInReader(shown, scroll, sentence);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [view, sentence, reading]);
  useEffect(() => () => markInReader(shown, null, undefined), []);
  return null;
}
