import { app, Notification, net, safeStorage, shell } from "electron";
import {
  ASSISTANT_EVENT_CHANNEL,
  type AssistantConfig,
  type AssistantEvent,
  type AssistantModel,
  type AssistantProviderId,
  type AssistantRequest,
  type AssistantResult,
  type AssistantRoutine,
  type AssistantState,
  assistantProvider,
  usesSecureStorage,
} from "../../shared/assistant";
import type { RequestPreview } from "../../shared/vault-assistant";
import { ChatGptSession } from "../native/assistant/chatgpt";
import { claudeChat, claudeStatus } from "../native/assistant/claude-code";
import {
  loadAssistantConfig,
  normalizeAssistantConfig,
  saveAssistantConfig,
} from "../native/assistant/config";
import {
  assertAllowed,
  readVaultAssistant,
  styleGuide,
} from "../native/assistant/exclusions";
import { fetchPageText } from "../native/assistant/page-text";
import { buildPrompt, type Prompt } from "../native/assistant/prompts";
import {
  assistantError,
  type Connection,
  chat,
  listModels,
} from "../native/assistant/providers";
import { RoutineRunner } from "../native/assistant/routines";
import { safeAssistantText } from "../native/assistant/safe-text";
import { LOCKED_SECRETS, SecretStore } from "../native/assistant/secrets";
import { shareableNames } from "../native/assistant/shareable-names";
import { CopperError } from "../native/errors";
import { indexPathFor } from "../native/index/db";
import { appState } from "./state";

const TICK_MS = 60_000;
const ROUTINE_TIMEOUT_MS = 10 * 60_000;
const TEXT_INTERVAL_MS = 60;

let store: SecretStore | null = null;
let chatgpt: ChatGptSession | null = null;
let emit: (event: AssistantEvent) => void = () => undefined;
const running = new Map<string, AbortController>();

// Electron's fetch uses the system's proxy and certificates.
const appFetch = ((input: RequestInfo, init?: RequestInit) =>
  net.fetch(input as string, init)) as typeof fetch;

function secrets(): SecretStore {
  store ??= new SecretStore(appState.configDir, {
    // "basic_text" on Linux means a fixed password, which protects nothing.
    available: () =>
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== "linux" ||
        safeStorage.getSelectedStorageBackend() !== "basic_text"),
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (data) => safeStorage.decryptString(data),
  });
  return store;
}

function session(): ChatGptSession {
  chatgpt ??= new ChatGptSession(secrets(), appFetch, (url) =>
    shell.openExternal(url),
  );
  return chatgpt;
}

const config = () => loadAssistantConfig(appState.configDir);

function modelFor(settings: AssistantConfig, id: AssistantProviderId): string {
  return settings.models[id] ?? assistantProvider(id)?.defaultModel ?? "";
}

function state(): AssistantState {
  const settings = config();
  const id = settings.provider;
  // Reading secure storage can open a keychain prompt, so a Vault opened with
  // the assistant off, or with a provider that has no key, never touches it.
  const secure = usesSecureStorage(id);
  const stored = secure ? secrets().load() : null;
  const keys = stored?.keys ?? {};
  const accounts = id === "chatgpt" ? session().accounts() : [];
  const access = assistantProvider(id)?.access;
  const connected =
    id === "chatgpt"
      ? accounts.some((item) => item.active && item.signedIn && item.planUse)
      : id === "custom"
        ? settings.customUrl !== ""
        : access === "key"
          ? Boolean(id && id in keys)
          : id !== null;
  return {
    config: settings,
    keys: id && id in keys ? [id] : [],
    chatgpt: accounts,
    secureStorage: !secure || secrets().available(),
    secretsLocked: secure && stored === null,
    // Claude Code picks its own model when none is chosen.
    ready: Boolean(
      id && connected && (id === "claude-code" || modelFor(settings, id)),
    ),
  };
}

async function connect(id: AssistantProviderId): Promise<Connection> {
  const settings = config();
  const provider = assistantProvider(id);
  const stored = usesSecureStorage(id) ? secrets().load() : undefined;
  if (stored === null) throw assistantError("auth", LOCKED_SECRETS);
  const key =
    id === "chatgpt" ? await session().accessToken() : stored?.keys[id];
  if (provider?.access === "key" && !key)
    throw assistantError("auth", `Add a ${provider.label} key in Settings.`);
  const baseUrl =
    id === "ollama"
      ? settings.ollamaUrl
      : id === "custom"
        ? settings.customUrl
        : (provider?.baseUrl ?? "");
  if (!baseUrl)
    throw assistantError("setup", "Enter the server address first.");
  return { provider: id, baseUrl, key, fetch: appFetch };
}

async function generate(
  id: AssistantProviderId,
  prompt: Prompt,
  signal: AbortSignal,
  onText: (text: string) => void,
  /** The text that the answer takes the place of. */
  own = "",
): Promise<AssistantResult> {
  const model = modelFor(config(), id);
  if (!model && id !== "claude-code")
    throw assistantError("setup", "Choose a model in Settings first.");
  let streamed = "";
  let last = 0;
  const request = {
    ...prompt,
    model,
    signal,
    onText: (delta: string) => {
      streamed += delta;
      if (Date.now() - last < TEXT_INTERVAL_MS) return;
      last = Date.now();
      onText(safeAssistantText(streamed, own));
    },
  };
  let text: string;
  try {
    text =
      id === "claude-code"
        ? await claudeChat(request)
        : await chat(await connect(id), request);
  } catch (error) {
    if (!signal.aborted) throw error;
    throw signal.reason?.name === "TimeoutError"
      ? assistantError("network", "The model took too long to answer.")
      : assistantError("canceled", "Canceled.");
  }
  if (!text.trim())
    throw assistantError("provider", "The model returned an empty answer.");
  return {
    text: safeAssistantText(text.trim(), own),
    model: model || "Claude Code",
    provider: id,
  };
}

function selected(): AssistantProviderId {
  const { provider } = config();
  if (!provider || !state().ready)
    throw assistantError("setup", "Set up the assistant in Settings first.");
  return provider;
}

async function withRequest<T>(
  requestId: string,
  run: (signal: AbortSignal, onText: (text: string) => void) => Promise<T>,
): Promise<T> {
  if (running.has(requestId))
    throw CopperError.invalid("This request is already running");
  const controller = new AbortController();
  running.set(requestId, controller);
  try {
    return await run(controller.signal, (text) =>
      emit({ type: "text", requestId, text }),
    );
  } finally {
    running.delete(requestId);
  }
}

function vaultRoot(vaultId: string): string {
  if (!appState.vaults) throw CopperError.notFound("Vault is not open");
  return appState.vaults.get(vaultId).path;
}

interface LinkPage {
  title: string;
  prompt: Prompt;
}
/** The page that the user saw last, so that exactly its text goes out. */
let previewed: { requestId: string; url: string; page: LinkPage } | undefined;

async function linkPage(url: string, signal: AbortSignal): Promise<LinkPage> {
  const { title, text } = await fetchPageText(url, { signal });
  return {
    // The page chose this text, and it can end up in a note.
    title: safeAssistantText(title),
    prompt: buildPrompt("link", [{ title, path: "", text }]),
  };
}

const previewOf = (
  id: AssistantProviderId,
  prompt: Prompt,
): RequestPreview => ({
  provider: assistantProvider(id)?.label ?? id,
  model: modelFor(config(), id),
  ...prompt,
});

function updateRoutine(id: string, change: Partial<AssistantRoutine>): void {
  const settings = config();
  saveAssistantConfig(appState.configDir, {
    ...settings,
    routines: settings.routines.map((item) =>
      item.id === id ? { ...item, ...change } : item,
    ),
  });
}

/** The prompt of a request, once the Vault allows all files in it. */
function allowedPrompt(request: AssistantRequest): Prompt {
  const root = vaultRoot(request.vaultId);
  const rules = readVaultAssistant(root);
  assertAllowed(
    root,
    [...request.origin, ...request.sources.map(({ path }) => path)],
    rules,
  );
  return buildPrompt(request.task, request.sources, {
    ...request,
    ...shareableNames(
      root,
      indexPathFor(appState.dataDir, request.vaultId),
      rules,
      request,
    ),
    style: styleGuide(root, rules),
  });
}

const routines = new RoutineRunner({
  now: () => new Date(),
  routines: () => config().routines,
  update: updateRoutine,
  vault: (vaultId) => {
    // Vaults used earlier stay open for late saves, but get no recaps.
    if (!appState.vaults?.isShown(vaultId))
      throw CopperError.notFound("Vault is not open");
    return {
      root: vaultRoot(vaultId),
      db: indexPathFor(appState.dataDir, vaultId),
    };
  },
  generate: async (prompt) =>
    generate(
      selected(),
      prompt,
      AbortSignal.timeout(ROUTINE_TIMEOUT_MS),
      () => undefined,
    ),
  finished: (routine, path, scheduled) => {
    emit({ type: "routine", vaultId: routine.vaultId, path });
    if (path && scheduled && Notification.isSupported())
      new Notification({ title: "Recap ready", body: path }).show();
  },
});

export function startAssistant(send: (event: AssistantEvent) => void): void {
  emit = send;
  const timer = setInterval(() => void routines.tick(), TICK_MS);
  app.once("before-quit", () => {
    clearInterval(timer);
    for (const controller of running.values()) controller.abort();
  });
}

export const ASSISTANT_COMMANDS = new Set([
  "assistant_state",
  "assistant_save_config",
  "assistant_save_key",
  "assistant_reset_secrets",
  "assistant_models",
  "assistant_test",
  "assistant_claude_status",
  "assistant_chatgpt",
  "assistant_preview",
  "assistant_preview_link",
  "assistant_run",
  "assistant_summarize_link",
  "assistant_cancel",
  "assistant_run_routine",
]);

export async function handleAssistant(
  command: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const str = (key: string) => String(args[key] ?? "");
  const provider = () => {
    const id = assistantProvider(args.provider)?.id;
    if (!id) throw CopperError.invalid("Unknown assistant provider");
    return id;
  };
  switch (command) {
    case "assistant_state":
      return state();
    case "assistant_save_config": {
      const next = normalizeAssistantConfig(args.config);
      // A key belongs to the server it was entered for. Remove it first, so a
      // key that can't be reached never ends up at another address.
      if (config().customUrl !== next.customUrl) {
        const stored = secrets().load();
        if (!stored) throw CopperError.invalid(LOCKED_SECRETS);
        if (stored.keys.custom)
          secrets().update(({ keys }) => {
            delete keys.custom;
          });
      }
      saveAssistantConfig(appState.configDir, next);
      return state();
    }
    case "assistant_save_key": {
      const id = provider();
      const key = str("key").trim();
      if (/\s|[^\x20-\x7e]/.test(key) || key.length > 1_000)
        throw CopperError.invalid("That doesn’t look like an API key");
      secrets().update(({ keys }) => {
        if (key) keys[id] = key;
        else delete keys[id];
      });
      return state();
    }
    case "assistant_reset_secrets":
      secrets().reset();
      return state();
    case "assistant_models": {
      const id = provider();
      if (id === "claude-code")
        return ["opus", "sonnet", "haiku"].map(
          (model): AssistantModel => ({ id: model, label: `Latest ${model}` }),
        );
      return listModels(await connect(id));
    }
    case "assistant_test": {
      const answer = await generate(
        provider(),
        {
          system: "You are a connection test.",
          prompt: "Reply with the single word: ready",
        },
        AbortSignal.timeout(90_000),
        () => undefined,
      );
      return { model: answer.model };
    }
    case "assistant_claude_status":
      return claudeStatus();
    case "assistant_chatgpt": {
      const id = str("clientId") || undefined;
      let result: { first?: boolean; confirmed?: boolean } = {};
      if (args.action === "sign_in") result = await session().signIn(id);
      else if (args.action === "cancel") session().cancelSignIn();
      else if (args.action === "use" && id) session().use(id);
      else if (args.action === "sign_out" && id)
        result = { confirmed: await session().signOut(id) };
      else throw CopperError.invalid("Unknown ChatGPT action");
      return { ...result, state: state() };
    }
    case "assistant_preview": {
      const request = args as unknown as AssistantRequest;
      return previewOf(selected(), allowedPrompt(request));
    }
    case "assistant_preview_link": {
      const id = selected();
      const [requestId, url] = [str("requestId"), str("url")];
      assertAllowed(vaultRoot(str("vaultId")), [str("path")]);
      previewed = undefined;
      return withRequest(requestId, async (signal) => {
        const page = await linkPage(url, signal);
        signal.throwIfAborted();
        previewed = { requestId, url, page };
        return previewOf(id, page.prompt);
      });
    }
    case "assistant_run": {
      const request = args as unknown as AssistantRequest;
      const id = selected();
      const prompt = allowedPrompt(request);
      return withRequest(request.requestId, (signal, onText) =>
        generate(
          id,
          prompt,
          signal,
          onText,
          request.task === "rewrite"
            ? request.sources.map(({ text }) => text).join("\n\n")
            : "",
        ),
      );
    }
    case "assistant_summarize_link": {
      const id = selected();
      assertAllowed(vaultRoot(str("vaultId")), [str("path")]);
      const [requestId, url] = [str("requestId"), str("url")];
      const seen =
        previewed?.requestId === requestId && previewed.url === url
          ? previewed.page
          : undefined;
      previewed = undefined;
      return withRequest(requestId, async (signal, onText) => {
        const { title, prompt } = seen ?? (await linkPage(url, signal));
        return { ...(await generate(id, prompt, signal, onText)), title };
      });
    }
    case "assistant_cancel":
      running.get(str("requestId"))?.abort();
      if (previewed?.requestId === str("requestId")) previewed = undefined;
      return null;
    case "assistant_run_routine": {
      const routine = config().routines.find((item) => item.id === args.id);
      if (!routine) throw CopperError.notFound("The recap no longer exists");
      const path = await routines.runNow(routine);
      return { path, state: state() };
    }
    default:
      throw CopperError.invalid(`Unknown command: ${command}`);
  }
}

export { ASSISTANT_EVENT_CHANNEL };
