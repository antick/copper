import type { EditorView } from "@codemirror/view";
import { X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import {
  type Cut,
  cutsOf,
  onCuts,
  saveCuts,
} from "@/features/editor/note-marks";
import { currentBlock } from "@/features/editor/text-commands";
import { formatRelativeTime } from "@/lib/format-time";
import "./note-check.css";

const SHOW = "copper:cuts";
const CUT = "copper:cut-aside";
export const requestCuts = () => window.dispatchEvent(new Event(SHOW));
export const requestCutAside = () => window.dispatchEvent(new Event(CUT));

const NONE: Cut[] = [];

/** Text that the user took out of a note but wants to keep. */
export function CutsPanel({
  view,
  vaultId,
  path,
}: {
  view: EditorView;
  vaultId: string;
  path: string;
}) {
  const [open, setOpen] = useState(false);
  const cuts = useSyncExternalStore(
    onCuts,
    () => cutsOf(vaultId, path),
    () => NONE,
  );
  useEffect(() => {
    const show = () => setOpen(true);
    const cut = () => {
      const { state } = view;
      if (state.readOnly) return;
      const { main } = state.selection;
      const { from, to } = main.empty ? currentBlock(state) : main;
      const text = state.sliceDoc(from, to);
      if (!text.trim()) return;
      const now = cutsOf(vaultId, path);
      try {
        saveCuts(vaultId, path, [
          { id: crypto.randomUUID(), text, when: Date.now() },
          ...now,
        ]);
      } catch {
        // Text that can't be kept stays in the note.
        showNotice({ text: "Couldn’t keep this text, so it stays here." });
        return;
      }
      view.dispatch({
        changes: { from, to },
        selection: { anchor: from },
        scrollIntoView: true,
        userEvent: "delete.cut",
      });
      showNotice({
        text: "Moved to the cuts of this note.",
        action: { label: "Show cuts", run: () => setOpen(true) },
      });
    };
    window.addEventListener(SHOW, show);
    window.addEventListener(CUT, cut);
    return () => {
      window.removeEventListener(SHOW, show);
      window.removeEventListener(CUT, cut);
    };
  }, [view, vaultId, path]);
  if (!open) return null;
  const without = (id: string) =>
    saveCuts(
      vaultId,
      path,
      cuts.filter((cut) => cut.id !== id),
    );
  return (
    <aside className="copper-note-check copper-cuts" aria-label="Cuts">
      <header>
        <strong>Cuts of this note</strong>
        <IconButton
          label="Close the cuts"
          onClick={() => {
            setOpen(false);
            view.focus();
          }}
        >
          <X size={14} />
        </IconButton>
      </header>
      {cuts.length ? null : (
        <p>
          Text you move here with “Move to cuts” is kept beside the note and
          left out of it.
        </p>
      )}
      <ul>
        {cuts.map(({ id, text, when }) => (
          <li key={id}>
            <div>
              <small>{formatRelativeTime(when * 1_000_000)}</small>
              <p>{text}</p>
              <button
                type="button"
                className="copper-text-button"
                disabled={view.state.readOnly}
                onClick={() => {
                  const { from, to } = view.state.selection.main;
                  view.dispatch({
                    changes: { from, to, insert: text },
                    selection: { anchor: from + text.length },
                    scrollIntoView: true,
                    userEvent: "input.paste",
                  });
                  without(id);
                  view.focus();
                }}
              >
                Put at the cursor
              </button>
              <button
                type="button"
                className="copper-text-button"
                onClick={() => void navigator.clipboard.writeText(text)}
              >
                Copy
              </button>
              <button
                type="button"
                className="copper-text-button"
                onClick={() => without(id)}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
