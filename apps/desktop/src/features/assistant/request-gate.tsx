import { useEffect, useState } from "react";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { useSettings } from "@/features/settings/settings-provider";
import { askBeforeRequests } from "@/lib/copper/assistant";
import type { RequestPreview } from "../../../shared/vault-assistant";
import "./assistant.css";

/** Shows each request to a model and waits for the user to send it. */
export function RequestGate() {
  const { previewRequests } = useSettings();
  const [asked, setAsked] = useState<{
    preview: RequestPreview;
    answer: (send: boolean) => void;
  }>();
  useEffect(() => {
    if (!previewRequests) return;
    askBeforeRequests(
      (preview) =>
        new Promise<boolean>((answer) => setAsked({ preview, answer })),
    );
    return () => askBeforeRequests(undefined);
  }, [previewRequests]);
  if (!asked) return null;
  const { preview, answer } = asked;
  const finish = (send: boolean) => {
    setAsked(undefined);
    answer(send);
  };
  const size = preview.system.length + preview.prompt.length;
  return (
    <SettingsDialog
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
        <SettingsButton onClick={() => finish(true)}>Send</SettingsButton>
      </footer>
    </SettingsDialog>
  );
}
