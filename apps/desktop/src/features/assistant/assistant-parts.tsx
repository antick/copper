/** Pieces that every view of the assistant uses. */
import type { QueryClient } from "@tanstack/react-query";
import { Check, LoaderCircle } from "lucide-react";
import { useCallback, useState } from "react";
import { withoutFrontmatter } from "@/features/assistant/note-insertions";
import { companionNote } from "@/features/library/companion-note";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { fileName } from "@/lib/paths";
import {
  type AssistantSource,
  CHATGPT_USAGE_URL,
} from "../../../shared/assistant";

export const isPdf = (path: string) => /\.pdf$/i.test(path);

export interface PanelProps {
  vaultId: string;
  /** Opens any Vault file, or a Journal entry in Journal. */
  onOpenPath: (path: string) => void;
  onMoveNote: (from: string, to: string) => Promise<void>;
  onOpenSettings: () => void;
}

export function RunError({
  message,
  code,
  onRetry,
  onOpenSettings,
}: {
  message: string;
  code?: string;
  onRetry: () => void;
  onOpenSettings: () => void;
}) {
  const settings = ["auth", "setup", "signed_out", "plan"].some(
    (item) => code === `assistant_${item}`,
  );
  return (
    <div className="copper-assistant-error" role="alert">
      <p>{message}</p>
      <div className="copper-assistant-actions">
        {code === "assistant_plan_limit" ? (
          <a className="copper-settings-action" href={CHATGPT_USAGE_URL}>
            Manage usage
          </a>
        ) : null}
        <button
          type="button"
          className="copper-settings-action"
          onClick={onRetry}
        >
          Try again
        </button>
        {settings ? (
          <button
            type="button"
            className="copper-settings-action"
            onClick={onOpenSettings}
          >
            Open settings
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function Running({
  label,
  onCancel,
}: {
  label: string;
  onCancel: () => void;
}) {
  return (
    <div className="copper-assistant-actions" role="status">
      <LoaderCircle
        className="copper-assistant-spinner"
        size={14}
        aria-hidden
      />
      <span>{label}</span>
      <button
        type="button"
        className="copper-settings-action"
        onClick={onCancel}
      >
        Cancel
      </button>
    </div>
  );
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** A write the user asked for, with its outcome. */
export function useWrite() {
  const [state, setState] = useState<{
    busy?: boolean;
    error?: string;
    path?: string;
  }>({});
  const run = useCallback(async (write: () => Promise<string>) => {
    setState({ busy: true });
    try {
      setState({ path: await write() });
    } catch (error) {
      setState({ error: errorText(error) });
    }
  }, []);
  const reset = useCallback(() => setState({}), []);
  return { ...state, run, reset };
}

export function WriteButton({
  write,
  label,
  done = "Added to",
  onWrite,
  onOpenPath,
}: {
  write: ReturnType<typeof useWrite>;
  label: string;
  /** What the note says before the name of the file. */
  done?: string;
  onWrite: () => Promise<string>;
  onOpenPath: (path: string) => void;
}) {
  const { path } = write;
  return (
    <>
      {path ? (
        <div className="copper-assistant-actions" role="status">
          <Check size={14} aria-hidden />
          <span>
            {done} {fileName(path)}
          </span>
          <button
            type="button"
            className="copper-settings-action"
            onClick={() => onOpenPath(path)}
          >
            Open
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="copper-settings-action copper-assistant-primary"
          disabled={write.busy}
          onClick={() => void write.run(onWrite)}
        >
          {label}
        </button>
      )}
      {write.error ? (
        <p className="copper-assistant-error" role="alert">
          Couldn’t save: {write.error}
        </p>
      ) : null}
    </>
  );
}

/** The note an answer about a file belongs in: the note, or a PDF's note. */
export async function noteFor(
  queryClient: QueryClient,
  vaultId: string,
  path: string,
): Promise<string> {
  if (!isPdf(path)) return path;
  return companionNote(queryClient, vaultId, path);
}

export async function readNote(vaultId: string, path: string): Promise<string> {
  await flushOpenDocuments(vaultId);
  const [contents] = await copper.files.read(vaultId, path);
  return contents;
}

export async function readSources(
  vaultId: string,
  path: string,
): Promise<AssistantSource[]> {
  if (isPdf(path)) {
    const { pdfSources } = await import("@/features/assistant/pdf-text");
    return pdfSources(vaultId, path);
  }
  return [
    {
      title: fileName(path),
      path,
      text: withoutFrontmatter(await readNote(vaultId, path)),
    },
  ];
}
