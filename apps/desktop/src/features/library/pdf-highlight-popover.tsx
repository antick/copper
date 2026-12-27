import { Highlighter, Sparkles } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { ColorChoice } from "./pdf-color-choice";
import type { PdfColor } from "./pdf-colors";
import type { PendingHighlight } from "./pdf-selection";

/** What to do with the text or the box that the user picked. */
export function HighlightPopover({
  pending,
  color,
  saving,
  composing,
  onColor,
  onCompose,
  onSave,
  onCancel,
  onExplain,
}: {
  pending: PendingHighlight;
  color: PdfColor;
  saving: boolean;
  composing: boolean;
  onColor: (color: PdfColor) => void;
  onCompose: () => void;
  onSave: (comment?: string) => void;
  onCancel: () => void;
  onExplain?: () => void;
}) {
  const commentId = useId();
  const [comment, setComment] = useState("");
  function save(event?: FormEvent) {
    event?.preventDefault();
    onSave(composing ? comment : undefined);
  }
  return (
    <div
      className="copper-pdf-popover"
      style={{ top: pending.top, left: pending.left }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {pending.error ? null : <ColorChoice color={color} onChange={onColor} />}
      {pending.error ? (
        <p role="alert">{pending.error}</p>
      ) : composing ? (
        <form onSubmit={(event) => save(event)}>
          <label htmlFor={commentId}>Comment (optional)</label>
          <textarea
            id={commentId}
            rows={3}
            autoFocus
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                save();
              }
              if (event.key === "Escape") {
                onCancel();
              }
            }}
          />
          <div className="copper-pdf-popover-actions">
            <button
              type="button"
              className="copper-text-button"
              onClick={onCancel}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="copper-text-button"
              disabled={saving}
            >
              Save highlight
            </button>
          </div>
        </form>
      ) : (
        <div className="copper-pdf-popover-actions">
          <button
            type="button"
            className="copper-text-button"
            disabled={saving}
            onClick={() => save()}
          >
            <Highlighter size={14} aria-hidden="true" />
            {pending.area ? "Save picture" : "Highlight"}
          </button>
          <button
            type="button"
            className="copper-text-button"
            onClick={() => onCompose()}
          >
            Add comment…
          </button>
          {onExplain && !pending.area ? (
            <button
              type="button"
              className="copper-text-button"
              onClick={onExplain}
            >
              <Sparkles size={14} aria-hidden="true" />
              Explain
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
