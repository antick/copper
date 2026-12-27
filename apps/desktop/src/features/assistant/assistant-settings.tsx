import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import {
  useAssistantState,
  useSetAssistantState,
} from "@/features/assistant/queries";
import { RecapSettings } from "@/features/assistant/recap-settings";
import {
  OtherAppsSettings,
  VaultAiSettings,
} from "@/features/assistant/vault-ai-settings";
import { PreferenceSwitch } from "@/features/settings/preference-switch";
import {
  SettingsButton,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsStatus,
  SettingsTextField,
} from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { useSettings } from "@/features/settings/settings-provider";
import { copper } from "@/lib/copper";
import {
  ASSISTANT_PROVIDERS,
  type AssistantConfig,
  type AssistantProviderId,
  type AssistantProviderInfo,
  type AssistantState,
  assistantProvider,
  CHATGPT_USAGE_URL,
} from "../../../shared/assistant";
import "./assistant-settings.css";

const GROUPS = [
  { access: "plan", label: "Your subscription" },
  { access: "key", label: "API key" },
  { access: "local", label: "Your own server" },
] as const;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Runs a settings command and shows its progress and outcome. */
function useAction() {
  const setState = useSetAssistantState();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    tone: "default" | "error";
  } | null>(null);
  async function run(
    action: () => Promise<{ state?: AssistantState; text?: string }>,
  ): Promise<boolean> {
    setBusy(true);
    setMessage(null);
    try {
      const { state, text } = await action();
      if (state) setState(state);
      if (text) setMessage({ text, tone: "default" });
      return true;
    } catch (error) {
      setMessage({ text: errorText(error), tone: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, message, run };
}

function Message({ of }: { of: ReturnType<typeof useAction> }) {
  return of.message ? (
    <SettingsStatus tone={of.message.tone}>{of.message.text}</SettingsStatus>
  ) : null;
}

export function AssistantSettings() {
  const vaultId = sessionStorage.getItem("copper:active-vault-id") ?? undefined;
  const query = useAssistantState();
  const settings = useSettings();
  const state = query.data;
  const action = useAction();
  const provider = assistantProvider(state?.config.provider);

  const save = (change: Partial<AssistantConfig>) =>
    action.run(async () => {
      if (!state) return {};
      return {
        state: await copper.assistant.saveConfig({
          ...state.config,
          ...change,
        }),
      };
    });

  return (
    <SettingsPage
      title="Assistant"
      description="Optional AI help with your notes, PDFs and Journal. It stays off until you choose a provider."
    >
      {query.error ? (
        <SettingsStatus tone="error">{errorText(query.error)}</SettingsStatus>
      ) : null}
      <SettingsSection title="Provider">
        <SettingsRow
          label="Use AI from"
          description="Copper sends text only when you ask for something, or for recaps and review questions that you turned on."
          control={
            <SettingsSelect
              aria-label="Assistant provider"
              value={provider?.id ?? ""}
              disabled={!state || action.busy}
              onChange={(event) =>
                void save({
                  provider: assistantProvider(event.target.value)?.id ?? null,
                })
              }
            >
              <option value="">Off</option>
              {GROUPS.map((group) => (
                <optgroup key={group.access} label={group.label}>
                  {ASSISTANT_PROVIDERS.filter(
                    (item) => item.access === group.access,
                  ).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </SettingsSelect>
          }
        />
        <Message of={action} />
      </SettingsSection>
      {state && provider ? (
        // Drafts and messages belong to one provider.
        <div key={provider.id}>
          <SettingsSection title={provider.label}>
            <ConnectionRows provider={provider} state={state} save={save} />
            <ModelRow provider={provider} state={state} save={save} />
            <TestRow provider={provider} state={state} />
          </SettingsSection>
          <p className="copper-settings-footnote copper-assistant-privacy">
            {privacy(provider, state)}
          </p>
        </div>
      ) : null}
      {provider ? (
        <SettingsSection title="Before it is sent">
          <PreferenceSwitch
            setting="previewRequests"
            label="Show each request first"
            description="You see the exact text and send it yourself. Recaps that run on a schedule are not shown."
          />
        </SettingsSection>
      ) : null}
      {provider ? (
        <SettingsSection title="Note review">
          <PreferenceSwitch
            setting="reviewQuestions"
            label="Ask a question about each note"
            description="Copper sends the text of a note that is due, and shows a question before you read it again. Notes kept from AI are left out."
          />
        </SettingsSection>
      ) : null}
      {vaultId && (provider || settings.mcpAccess !== "off") ? (
        <VaultAiSettings vaultId={vaultId} />
      ) : null}
      <OtherAppsSettings vaultId={vaultId} />
      {state?.ready ? <RecapSettings state={state} save={save} /> : null}
    </SettingsPage>
  );
}

function privacy(provider: AssistantProviderInfo, state: AssistantState) {
  if (provider.id === "ollama")
    return `Text goes only to ${state.config.ollamaUrl}.`;
  if (provider.id === "custom")
    return "Text goes only to the server address you enter.";
  if (provider.id === "claude-code")
    return "Copper runs the Claude Code app you installed, with its tools turned off, and Claude Code sends the text to Anthropic. You sign in inside Claude Code. Copper never sees your login. Your Claude plan’s limits and terms apply.";
  if (provider.id === "chatgpt")
    return "Text goes to OpenAI, and requests count toward your ChatGPT plan’s usage limits.";
  if (provider.id === "anthropic")
    return "Text goes to Anthropic, which bills your API account. Claude Opus 5.6 needs 30-day data retention. With zero data retention, use claude-opus-5-5.";
  return `Text goes to ${provider.label}, which bills your account. Its privacy terms apply.`;
}

interface RowProps {
  provider: AssistantProviderInfo;
  state: AssistantState;
  save: (change: Partial<AssistantConfig>) => Promise<boolean>;
}

function ConnectionRows(props: RowProps) {
  const { provider } = props;
  if (provider.id === "chatgpt") return <ChatGptRows state={props.state} />;
  if (provider.id === "claude-code") return <ClaudeCodeRow />;
  if (provider.id === "ollama") return <AddressRow {...props} />;
  return (
    <>
      {provider.id === "custom" ? <AddressRow {...props} /> : null}
      <KeyRow provider={provider} state={props.state} />
    </>
  );
}

function AddressRow({ provider, state, save }: RowProps) {
  const field = provider.id === "ollama" ? "ollamaUrl" : "customUrl";
  const saved = state.config[field];
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const commit = () => {
    if (draft.trim() !== saved) void save({ [field]: draft.trim() });
  };
  return (
    <SettingsRow
      label="Server address"
      description={
        provider.id === "ollama"
          ? "Where Ollama is running."
          : "The part before /chat/completions, such as https://example.com/v1. Changing it removes the saved key."
      }
      control={
        <SettingsTextField
          aria-label="Server address"
          spellCheck={false}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
        />
      }
    />
  );
}

function KeyRow({ provider, state }: Pick<RowProps, "provider" | "state">) {
  const action = useAction();
  const [draft, setDraft] = useState("");
  const stored = state.keys.includes(provider.id);
  async function store(key: string) {
    const saved = await action.run(async () => ({
      state: await copper.assistant.saveKey(provider.id, key),
      text: key ? "Key saved." : "Key removed.",
    }));
    if (saved) setDraft("");
  }
  return (
    <>
      <SettingsRow
        label={provider.id === "custom" ? "API key (optional)" : "API key"}
        description="Encrypted with your system’s secure storage and kept outside your Vaults. Copper never shows it again."
        control={
          <form
            className="copper-assistant-inline"
            onSubmit={(event) => {
              event.preventDefault();
              if (draft.trim()) void store(draft.trim());
            }}
          >
            <SettingsTextField
              type="password"
              autoComplete="off"
              spellCheck={false}
              aria-label={`${provider.label} API key`}
              placeholder={stored ? "A key is stored" : "Paste your key"}
              disabled={!state.secureStorage}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <SettingsButton
              type="submit"
              disabled={!draft.trim() || action.busy}
            >
              {stored ? "Replace" : "Save"}
            </SettingsButton>
            {stored ? (
              <SettingsButton
                disabled={action.busy}
                onClick={() => void store("")}
              >
                Remove
              </SettingsButton>
            ) : null}
          </form>
        }
      />
      {provider.keyUrl && !stored ? (
        <p className="copper-settings-status">
          <a href={provider.keyUrl}>Get a {provider.label} key</a>
        </p>
      ) : null}
      <StorageProblem state={state} action={action} />
      <Message of={action} />
    </>
  );
}

function StorageProblem({
  state,
  action,
}: {
  state: AssistantState;
  action: ReturnType<typeof useAction>;
}) {
  return (
    <>
      {state.secureStorage ? null : <NoSecureStorage />}
      {state.secretsLocked ? (
        <SettingsRow
          label="Saved keys can’t be read"
          description="Unlock your system’s keychain, then check again. If it was reset, remove the saved keys and sign-ins and add them again."
          control={
            <div className="copper-assistant-inline">
              <SettingsButton
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => ({
                    state: await copper.assistant.state(),
                  }))
                }
              >
                Check again
              </SettingsButton>
              <SettingsButton
                disabled={action.busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Remove every saved key and ChatGPT sign-in from this computer?",
                    )
                  )
                    void action.run(async () => ({
                      state: await copper.assistant.resetSecrets(),
                      text: "Saved keys and sign-ins removed.",
                    }));
                }}
              >
                Remove saved keys
              </SettingsButton>
            </div>
          }
        />
      ) : null}
    </>
  );
}

function NoSecureStorage() {
  return (
    <SettingsStatus tone="error">
      This computer has no secure storage available, so Copper won’t save keys
      or sign-ins. On Linux, install and unlock a keyring such as GNOME Keyring
      or KWallet, then restart Copper. Ollama and Claude Code work without it.
    </SettingsStatus>
  );
}

function ChatGptRows({ state }: { state: AssistantState }) {
  const action = useAction();
  const setState = useSetAssistantState();
  const [signingIn, setSigningIn] = useState(false);
  const [welcome, setWelcome] = useState(false);

  async function signIn(clientId?: string) {
    setSigningIn(true);
    await action.run(async () => {
      try {
        const result = await copper.assistant.chatGpt("sign_in", clientId);
        setWelcome(result.first === true);
        return { state: result.state };
      } catch (error) {
        // The account can be saved even when plan use was not allowed.
        if ((error as { code?: string }).code === "assistant_canceled")
          return {};
        const next = await copper.assistant.state().catch(() => null);
        if (next) setState(next);
        throw error;
      }
    });
    setSigningIn(false);
  }

  return (
    <>
      {state.chatgpt.map((account) => (
        <SettingsRow
          key={account.clientId}
          label={account.email || "ChatGPT account"}
          description={
            !account.signedIn
              ? "Signed out"
              : !account.planUse
                ? "Signed in, but ChatGPT plan use isn’t allowed"
                : account.active
                  ? "In use"
                  : "Signed in"
          }
          control={
            <div className="copper-assistant-inline">
              {account.signedIn && account.planUse && !account.active ? (
                <SettingsButton
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(() =>
                      copper.assistant.chatGpt("use", account.clientId),
                    )
                  }
                >
                  Use
                </SettingsButton>
              ) : null}
              {account.signedIn && account.planUse ? null : (
                <SettingsButton
                  disabled={action.busy}
                  onClick={() => void signIn(account.clientId)}
                >
                  Sign in again
                </SettingsButton>
              )}
              {account.signedIn ? (
                <SettingsButton
                  disabled={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      const { state: next, confirmed } =
                        await copper.assistant.chatGpt(
                          "sign_out",
                          account.clientId,
                        );
                      return {
                        state: next,
                        text: confirmed
                          ? "Signed out."
                          : "Signed out here, but OpenAI didn’t confirm it. You can disconnect Copper in ChatGPT settings.",
                      };
                    })
                  }
                >
                  Sign out
                </SettingsButton>
              ) : null}
            </div>
          }
        />
      ))}
      <SettingsRow
        label={
          state.chatgpt.length ? "Add an account" : "Use your ChatGPT plan"
        }
        description="Opens your browser. AI requests in Copper then use your ChatGPT plan or credits, and you set Copper’s limit in ChatGPT."
        control={
          signingIn ? (
            <SettingsButton
              onClick={() => void copper.assistant.chatGpt("cancel")}
            >
              Cancel sign-in
            </SettingsButton>
          ) : (
            <button
              type="button"
              className="copper-chatgpt-button"
              disabled={action.busy || !state.secureStorage}
              onClick={() => void signIn()}
            >
              Continue with ChatGPT
            </button>
          )
        }
      />
      {signingIn ? (
        <SettingsStatus>Finish signing in in your browser.</SettingsStatus>
      ) : null}
      {state.chatgpt.some((account) => account.signedIn) ? (
        <p className="copper-settings-status">
          <a href={CHATGPT_USAGE_URL}>Manage usage</a>
        </p>
      ) : null}
      <StorageProblem state={state} action={action} />
      <Message of={action} />
      <SettingsDialog
        title="You’re using your ChatGPT plan"
        description="AI requests in Copper use your ChatGPT plan. You can see and limit that use in ChatGPT settings."
        open={welcome}
        onOpenChange={setWelcome}
      >
        <div className="copper-assistant-inline">
          <a className="copper-settings-action" href={CHATGPT_USAGE_URL}>
            Manage usage
          </a>
          <SettingsButton onClick={() => setWelcome(false)}>
            Got it
          </SettingsButton>
        </div>
      </SettingsDialog>
    </>
  );
}

function ClaudeCodeRow() {
  const status = useQuery({
    queryKey: ["assistant-claude"],
    queryFn: () => copper.assistant.claudeStatus(),
    staleTime: 0,
  });
  const data = status.data;
  let text: ReactNode = "Checking…";
  if (status.error) text = errorText(status.error);
  else if (data && !status.isFetching)
    text = !data.installed ? (
      <>
        Not found.{" "}
        <a href="https://claude.com/product/claude-code">Install it</a>, run{" "}
        <code>claude</code> in a terminal and sign in there.
      </>
    ) : !data.signedIn ? (
      <>
        Installed, but not signed in. Run <code>claude</code> in a terminal and
        sign in there.
      </>
    ) : data.method === "claude.ai" && data.plan ? (
      `Signed in with a Claude ${data.plan} plan.`
    ) : (
      `Signed in with ${data.method ?? "its own credentials"}, which may be billed separately from a Claude plan.`
    );
  return (
    <div className="copper-settings-row">
      <div className="copper-settings-row-copy">
        <div className="copper-settings-row-label">Claude Code</div>
        <p>{text}</p>
      </div>
      <div className="copper-settings-row-control">
        <SettingsButton
          disabled={status.isFetching}
          onClick={() => void status.refetch()}
        >
          Check again
        </SettingsButton>
      </div>
    </div>
  );
}

function connected(id: AssistantProviderId, state: AssistantState): boolean {
  if (id === "chatgpt")
    return state.chatgpt.some(
      (item) => item.active && item.signedIn && item.planUse,
    );
  if (id === "custom") return state.config.customUrl !== "";
  return assistantProvider(id)?.access !== "key" || state.keys.includes(id);
}

function ModelRow({ provider, state, save }: RowProps) {
  const saved = state.config.models[provider.id] ?? provider.defaultModel;
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const ready = connected(provider.id, state);
  const models = useQuery({
    // A different account or server has different models.
    queryKey: [
      "assistant-models",
      provider.id,
      state.config.ollamaUrl,
      state.config.customUrl,
      state.keys.includes(provider.id),
      state.chatgpt.find((item) => item.active)?.clientId,
    ],
    queryFn: () => copper.assistant.models(provider.id),
    enabled: ready,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const commit = (value: string) => {
    const next = value.trim();
    if (next !== saved)
      void save({
        models: { ...state.config.models, [provider.id]: next },
      });
  };
  const optional = provider.id === "claude-code";
  const listed = models.data ?? [];
  // Long lists are easier to search by typing than to scroll.
  const pick = listed.length > 0 && listed.length <= 40;
  return (
    <>
      <SettingsRow
        label="Model"
        description={
          optional
            ? "Claude Code’s own default is used unless you choose one."
            : "The model that reads your text and writes the answers."
        }
        control={
          pick ? (
            <SettingsSelect
              aria-label="Model"
              value={saved}
              onChange={(event) => commit(event.target.value)}
            >
              {optional || !saved ? (
                <option value="">{optional ? "Default" : "Choose…"}</option>
              ) : null}
              {saved && !listed.some((model) => model.id === saved) ? (
                <option value={saved}>{saved}</option>
              ) : null}
              {listed.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.label}
                </option>
              ))}
            </SettingsSelect>
          ) : (
            <>
              <SettingsTextField
                aria-label="Model"
                list="assistant-models"
                spellCheck={false}
                placeholder={
                  models.isFetching ? "Loading models…" : "Type a model name"
                }
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={() => commit(draft)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") commit(draft);
                }}
              />
              <datalist id="assistant-models">
                {listed.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.label}
                  </option>
                ))}
              </datalist>
            </>
          )
        }
      />
      {models.error ? (
        <SettingsStatus tone="error">
          Couldn’t load the model list. {errorText(models.error)}
        </SettingsStatus>
      ) : null}
    </>
  );
}

function TestRow({ provider, state }: Pick<RowProps, "provider" | "state">) {
  const action = useAction();
  return (
    <>
      <SettingsRow
        label="Test connection"
        description="Sends one short request."
        control={
          <SettingsButton
            disabled={action.busy || !connected(provider.id, state)}
            onClick={() =>
              void action.run(async () => {
                const { model } = await copper.assistant.test(provider.id);
                return { text: `It works. Answered by ${model}.` };
              })
            }
          >
            {action.busy ? "Testing…" : "Test"}
          </SettingsButton>
        }
      />
      <Message of={action} />
    </>
  );
}
