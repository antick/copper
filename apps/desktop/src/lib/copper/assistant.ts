import { copperInvoke } from "@/lib/copper/invoke";
import {
  ASSISTANT_EVENT_CHANNEL,
  type AssistantConfig,
  type AssistantEvent,
  type AssistantModel,
  type AssistantProviderId,
  type AssistantRequest,
  type AssistantResult,
  type AssistantState,
  type ClaudeCodeStatus,
} from "../../../shared/assistant";
import type {
  RequestPreview,
  VaultAssistant,
} from "../../../shared/vault-assistant";

export const state = () => copperInvoke<AssistantState>("assistant_state");

export const saveConfig = (config: AssistantConfig) =>
  copperInvoke<AssistantState>("assistant_save_config", { config });

/** Stores a key, or removes it when the key is empty. */
export const saveKey = (provider: AssistantProviderId, key: string) =>
  copperInvoke<AssistantState>("assistant_save_key", { provider, key });

/** Removes every stored key and sign-in, also ones that can't be read. */
export const resetSecrets = () =>
  copperInvoke<AssistantState>("assistant_reset_secrets");

export const models = (provider: AssistantProviderId) =>
  copperInvoke<AssistantModel[]>("assistant_models", { provider });

export const test = (provider: AssistantProviderId) =>
  copperInvoke<{ model: string }>("assistant_test", { provider });

export const claudeStatus = () =>
  copperInvoke<ClaudeCodeStatus>("assistant_claude_status");

export const chatGpt = (
  action: "sign_in" | "cancel" | "use" | "sign_out",
  clientId?: string,
) =>
  copperInvoke<{ first?: boolean; confirmed?: boolean; state: AssistantState }>(
    "assistant_chatgpt",
    { action, ...(clientId ? { clientId } : {}) },
  );

type Gate = (preview: RequestPreview) => Promise<boolean>;
let gate: Gate | undefined;

/** Asks the user before each request while the setting for it is on. */
export function askBeforeRequests(next: Gate | undefined) {
  gate = next;
}

/** Shows a request first when the user wants that. Throws when it must not go. */
async function passGate(command: string, args: Record<string, unknown>) {
  if (!gate) return;
  if (!(await gate(await copperInvoke<RequestPreview>(command, args)))) {
    // The text that was shown is not needed anymore.
    void cancel(String(args.requestId));
    throw Object.assign(new Error("Nothing was sent."), {
      code: "assistant_canceled",
    });
  }
}

export async function run(request: AssistantRequest): Promise<AssistantResult> {
  await passGate("assistant_preview", { ...request });
  return copperInvoke<AssistantResult>("assistant_run", { ...request });
}

export const vaultRules = (vaultId: string) =>
  copperInvoke<VaultAssistant>("load_vault_assistant", { vaultId });

export const saveVaultRules = (vaultId: string, rules: VaultAssistant) =>
  copperInvoke<VaultAssistant>("save_vault_assistant", { vaultId, rules });

/** Settings text that lets another AI app start Copper. */
export const mcpSetup = (vaultId?: string) =>
  copperInvoke<string>("mcp_setup", vaultId ? { vaultId } : {});

export async function summarizeLink(
  vaultId: string,
  path: string,
  requestId: string,
  url: string,
) {
  const request = { vaultId, path, requestId, url };
  await passGate("assistant_preview_link", request);
  return copperInvoke<AssistantResult & { title: string }>(
    "assistant_summarize_link",
    request,
  );
}

export const cancel = (requestId: string) =>
  copperInvoke<null>("assistant_cancel", { requestId });

export const runRoutine = (id: string) =>
  copperInvoke<{ path: string | null; state: AssistantState }>(
    "assistant_run_routine",
    { id },
  );

export function subscribe(handler: (event: AssistantEvent) => void) {
  return (
    window.copperDesktop?.on(ASSISTANT_EVENT_CHANNEL, (payload) =>
      handler(payload as AssistantEvent),
    ) ?? (() => undefined)
  );
}
