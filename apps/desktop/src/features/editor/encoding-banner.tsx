import { useState } from "react";
import { messageOf } from "@/lib/message-of";
import {
  TEXT_ENCODINGS,
  type TextEncodingId,
} from "../../../shared/text-encoding";

/** Shown above a file that is not UTF-8. It can be read, and converted. */
export function EncodingBanner({
  encoding,
  onPick,
  onConvert,
}: {
  encoding: TextEncodingId;
  onPick: (encoding: TextEncodingId) => Promise<void>;
  onConvert: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="copper-conflict-banner" role="status">
      This file is not UTF-8, so it is read-only. If the letters look right,
      convert it to edit it.
      <button type="button" disabled={busy} onClick={() => void run(onConvert)}>
        Convert to UTF-8
      </button>
      <select
        aria-label="Text encoding"
        value={encoding}
        disabled={busy}
        onChange={(event) =>
          void run(() => onPick(event.target.value as TextEncodingId))
        }
      >
        {TEXT_ENCODINGS.map(({ id, name }) => (
          <option key={id} value={id}>
            {name} ({id})
          </option>
        ))}
      </select>
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}
