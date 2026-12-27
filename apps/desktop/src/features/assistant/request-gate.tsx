import { useEffect, useState } from "react";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { useSettings } from "@/features/settings/settings-provider";
import { askBeforeRequests } from "@/lib/copper/assistant";
import type { RequestPreview } from "../../../shared/vault-assistant";
import "./assistant.css";

interface Asked {
  id: number;
  preview: RequestPreview;
  answer: (send: boolean) => void;
}

/** Shows each request to a model and waits for the user to send it. */
export function RequestGate() {
  const { previewRequests } = useSettings();
  /** Requests can come while another one is on screen. They wait in order. */
  const [asked, setAsked] = useState<readonly Asked[]>([]);
  useEffect(() => {
    if (!previewRequests) return;
    let count = 0;
    const waiting = new Map<number, Asked>();
    askBeforeRequests(
      (preview) =>
        new Promise<boolean>((resolve) => {
          count += 1;
          const id = count;
          const answer = (send: boolean) => {
            waiting.delete(id);
            setAsked([...waiting.values()]);
            resolve(send);
          };
          waiting.set(id, { id, preview, answer });
          setAsked([...waiting.values()]);
        }),
    );
    return () => {
      askBeforeRequests(undefined);
      // Nobody can answer them anymore, and nothing goes out unseen.
      for (const { answer } of [...waiting.values()]) answer(false);
    };
  }, [previewRequests]);
  const [first] = asked;
  if (!first) return null;
  const { id, preview, answer: finish } = first;
  const size = preview.system.length + preview.prompt.length;
  return (
    <SettingsDialog
      key={id}
      title="Send this to AI?"
      description={`${preview.provider}${preview.model ? `, ${preview.model}` : ""}. ${size.toLocaleString()} characters.`}
      open
      wide
      onOpenChange={(open) => {
        if (!open) finish(false);
      }}
    >
      <div className="copper-request-preview">
        <h3>Rules for the model</h3>
        <pre>{preview.system}</pre>
        <h3>Your text and the task</h3>
        <pre>{preview.prompt}</pre>
      </div>
      <footer className="copper-settings-actions">
        <SettingsButton onClick={() => finish(false)}>
          Don’t send
        </SettingsButton>
        <SettingsButton
          onClick={({ detail }) => {
            // The second half of a double click would send the next request.
            if (detail < 2) finish(true);
          }}
        >
          Send
        </SettingsButton>
      </footer>
    </SettingsDialog>
  );
}
