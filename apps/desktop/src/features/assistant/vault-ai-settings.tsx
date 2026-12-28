import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  SettingsButton,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsTextField,
} from "@/features/settings/settings-controls";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import {
  EMPTY_VAULT_ASSISTANT,
  type VaultAssistant,
} from "../../../shared/vault-assistant";

const linesOf = (text: string) =>
  text.split("\n").filter((line) => line.trim());

/** What AI may read in this Vault, and how it should write. */
export function VaultAiSettings({ vaultId }: { vaultId: string }) {
  const client = useQueryClient();
  const key = ["assistant", "vault", vaultId];
  const rules = useQuery({
    queryKey: key,
    queryFn: () => copper.assistant.vaultRules(vaultId),
  });
  const [folders, setFolders] = useState("");
  const [readOnly, setReadOnly] = useState("");
  const [tags, setTags] = useState("");
  const [style, setStyle] = useState("");
  const [status, setStatus] = useState("");
  const saved = rules.data ?? EMPTY_VAULT_ASSISTANT;
  useEffect(() => {
    if (!rules.data) return;
    setFolders(rules.data.folders.join("\n"));
    setReadOnly(rules.data.readOnly.join("\n"));
    setTags(rules.data.tags.join("\n"));
    setStyle(rules.data.styleNote);
  }, [rules.data]);
  async function save(change: Partial<VaultAssistant>) {
    try {
      client.setQueryData(
        key,
        await copper.assistant.saveVaultRules(vaultId, { ...saved, ...change }),
      );
      setStatus("Saved.");
    } catch (cause) {
      setStatus(`Couldn’t save: ${messageOf(cause)}`);
    }
  }
  return (
    <SettingsSection title="This Vault">
      {rules.isError ? <p role="alert">{messageOf(rules.error)}</p> : null}
      <SettingsRow
        label="Keep from AI: folders"
        description="Nothing from these folders is sent to a model, also when you ask for it. Write one folder on each line."
        control={
          <textarea
            className="copper-assistant-lines"
            aria-label="Folders to keep from AI"
            rows={3}
            placeholder="Private"
            value={folders}
            disabled={!rules.isSuccess}
            onChange={(event) => setFolders(event.target.value)}
            onBlur={() => {
              if (folders !== saved.folders.join("\n"))
                void save({ folders: linesOf(folders) });
            }}
          />
        }
      />
      <SettingsRow
        label="Only for reading"
        description="Other AI apps may read these folders but not change them. Write one folder on each line."
        control={
          <textarea
            className="copper-assistant-lines"
            aria-label="Folders that other apps may only read"
            rows={2}
            placeholder="Archive"
            value={readOnly}
            disabled={!rules.isSuccess}
            onChange={(event) => setReadOnly(event.target.value)}
            onBlur={() => {
              if (readOnly !== saved.readOnly.join("\n"))
                void save({ readOnly: linesOf(readOnly) });
            }}
          />
        }
      />
      <SettingsRow
        label="Keep from AI: tags"
        description="Notes with one of these tags are not sent. A tag also stands for the tags inside it."
        control={
          <textarea
            className="copper-assistant-lines"
            aria-label="Tags to keep from AI"
            rows={3}
            placeholder="health"
            value={tags}
            disabled={!rules.isSuccess}
            onChange={(event) => setTags(event.target.value)}
            onBlur={() => {
              if (tags !== saved.tags.join("\n"))
                void save({ tags: linesOf(tags) });
            }}
          />
        }
      />
      <SettingsRow
        label="Writing style note"
        description="A note that says how you write. Rewrites and drafts follow it, so its text goes to the model with them."
        control={
          <SettingsTextField
            aria-label="Writing style note"
            placeholder="Style.md"
            spellCheck={false}
            value={style}
            disabled={!rules.isSuccess}
            onChange={(event) => setStyle(event.target.value)}
            onBlur={() => {
              if (style.trim() !== saved.styleNote)
                void save({ styleNote: style });
            }}
          />
        }
      />
      <p className="copper-settings-footnote" role="status">
        {status}
      </p>
    </SettingsSection>
  );
}

/** Other AI apps that read notes through Copper. */
export function OtherAppsSettings({ vaultId }: { vaultId?: string }) {
  const settings = useSettings();
  const save = useSaveSettings();
  const [copied, setCopied] = useState("");
  const on = settings.mcpAccess !== "off";
  const setup = useQuery({
    queryKey: ["mcp-setup", vaultId ?? ""],
    queryFn: () => copper.assistant.mcpSetup(vaultId),
    enabled: on,
  });
  return (
    <SettingsSection title="Other AI apps">
      <SettingsRow
        label="Let other apps use your notes and issues"
        description="An app on this computer that supports MCP can then search and read notes and issues, except the ones you keep from AI. With changes it can also work on issues and ask you. What such an app sends to its model is up to that app."
        control={
          <SettingsSelect
            aria-label="Let other apps use your notes and issues"
            value={settings.mcpAccess}
            disabled={save.isPending}
            onChange={(event) =>
              save.mutate({ ...settings, mcpAccess: event.target.value })
            }
          >
            <option value="off">Off</option>
            <option value="read">Read</option>
            <option value="write">Read and change</option>
          </SettingsSelect>
        }
      />
      {on && setup.data ? (
        <SettingsRow
          label="Setup for the other app"
          description="Put this in the MCP settings of the app. Copper keeps the version from before each change in the history of the note."
          control={
            <div className="copper-assistant-setup">
              <pre>{setup.data}</pre>
              <SettingsButton
                onClick={() =>
                  void navigator.clipboard.writeText(setup.data).then(
                    () => setCopied("Copied."),
                    (cause: unknown) => setCopied(messageOf(cause)),
                  )
                }
              >
                Copy
              </SettingsButton>
              <span role="status">{copied}</span>
            </div>
          }
        />
      ) : null}
    </SettingsSection>
  );
}
