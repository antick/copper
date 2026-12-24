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
  safeAssistantText,
} from "../../shared/assistant";
import { ChatGptSession } from "../native/assistant/chatgpt";
import { claudeChat, claudeStatus } from "../native/assistant/claude-code";
import {
  loadAssistantConfig,
  saveAssistantConfig,
} from "../native/assistant/config";
import { fetchPageText } from "../native/assistant/page-text";
import { buildPrompt, type Prompt } from "../native/assistant/prompts";
import {
  assistantError,
  type Connection,
  chat,
  listModels,
} from "../native/assistant/providers";
import {
  duePeriod,
  entriesIn,
  entrySources,
  findRecap,
  periodEnding,
  recapNote,
  recapPath,
  writeRecap,
} from "../native/assistant/recap";
import { SecretStore } from "../native/assistant/secrets";
import { CopperError } from "../native/errors";
import { indexPathFor } from "../native/index/db";
import { indexFilePath, indexVault } from "../native/index/indexer";
import { listJournalEntries } from "../native/journal/service";
import { appState } from "./state";

const TICK_MS = 60_000;
const ROUTINE_TIMEOUT_MS = 10 * 60_000;
const TEXT_INTERVAL_MS = 60;

let store: SecretStore | null = null;
let chatgpt: ChatGptSession | null = null;
let emit: (event: AssistantEvent) => void = () => undefined;
const running = new Map<string, AbortController>();
const activeRoutines = new Set<string>();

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
  const { keys } = secrets().read();
  const accounts = session().accounts();
  const id = settings.provider;
  const access = assistantProvider(id)?.access;
  const connected =
    id === "chatgpt"
      ? accounts.some((item) => item.active && item.signedIn && item.planUse)
      : id === "custom"
        ? settings.customUrl !== ""
        : access === "key"
          ? Boolean(id && keys[id])
          : id !== null;
  return {
    config: settings,
    keys: Object.keys(keys) as AssistantProviderId[],
    chatgpt: accounts,
    secureStorage: secrets().available(),
    // Claude Code picks its own model when none is chosen.
    ready: Boolean(
      id && connected && (id === "claude-code" || modelFor(settings, id)),
    ),
  };
}

async function connect(id: AssistantProviderId): Promise<Connection> {
  const settings = config();
  const provider = assistantProvider(id);
  const key =
    id === "chatgpt"
      ? await session().accessToken()
      : secrets().read().keys[id];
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
      onText(safeAssistantText(streamed));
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
    text: safeAssistantText(text.trim()),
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

function updateRoutine(id: string, change: Partial<AssistantRoutine>): void {
  const settings = config();
  saveAssistantConfig(appState.configDir, {
    ...settings,
    routines: settings.routines.map((item) =>
      item.id === id ? { ...item, ...change } : item,
    ),
  });
}

/**
 * Runs one routine. On schedule it covers the period that is due; on request
 * it covers the period ending today. Either way it never writes a second
 * recap for a period.
 */
async function runRoutine(
  routine: AssistantRoutine,
  manual: boolean,
): Promise<string | null> {
  if (activeRoutines.has(routine.id))
    throw CopperError.invalid("This recap is already running");
  const now = new Date();
  const period = manual
    ? periodEnding(routine.cadence, now)
    : duePeriod(routine, now);
  if (!period) return null;
  activeRoutines.add(routine.id);
  const finish = (
    lastStatus: AssistantRoutine["lastStatus"],
    lastMessage: string,
    path?: string,
  ) => {
    updateRoutine(routine.id, {
      // Running early must not use up the scheduled time.
      ...(manual ? {} : { lastPeriod: period.key }),
      lastStatus,
      lastMessage,
    });
    emit({ type: "routine", vaultId: routine.vaultId, path });
  };
  try {
    const root = vaultRoot(routine.vaultId);
    const db = indexPathFor(appState.dataDir, routine.vaultId);
    indexVault(db, root);
    const path = recapPath(routine, period);
    const existing = findRecap(root, db, path, period);
    if (existing) {
      finish("done", `Already written: ${existing}`);
      if (manual) return existing;
      return null;
    }
    const sources = entrySources(entriesIn(listJournalEntries(db), period));
    if (!sources.length) {
      finish("empty", `No Journal entries for ${period.label}`);
      return null;
    }
    const answer = await generate(
      selected(),
      buildPrompt("recap", sources, { period: period.label }),
      AbortSignal.timeout(ROUTINE_TIMEOUT_MS),
      () => undefined,
    );
    // The Vault can close, or another copy of the note appear, meanwhile.
    vaultRoot(routine.vaultId);
    const written = writeRecap(
      root,
      path,
      recapNote(path, period, sources, answer.text, answer.model),
    );
    indexFilePath(db, root, written);
    finish("done", `Wrote ${written}`, written);
    if (!manual && Notification.isSupported())
      new Notification({ title: "Recap ready", body: written }).show();
    return written;
  } catch (error) {
    finish("failed", error instanceof Error ? error.message : String(error));
    throw error;
  } finally {
    activeRoutines.delete(routine.id);
  }
}

/** Runs routines that are due in the open Vault. A failure waits for the user. */
async function tick(): Promise<void> {
  for (const routine of config().routines) {
    if (!routine.enabled || activeRoutines.has(routine.id)) continue;
    try {
      vaultRoot(routine.vaultId);
    } catch {
      continue;
    }
    const period = duePeriod(routine, new Date());
    if (!period || routine.lastPeriod === period.key) continue;
    await runRoutine(routine, false).catch(() => undefined);
  }
}

export function startAssistant(send: (event: AssistantEvent) => void): void {
  emit = send;
  const timer = setInterval(() => void tick(), TICK_MS);
  app.once("before-quit", () => {
    clearInterval(timer);
    for (const controller of running.values()) controller.abort();
  });
}

export const ASSISTANT_COMMANDS = new Set([
  "assistant_state",
  "assistant_save_config",
  "assistant_save_key",
  "assistant_models",
  "assistant_test",
  "assistant_claude_status",
  "assistant_chatgpt",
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
      const before = config();
      const next = saveAssistantConfig(appState.configDir, args.config);
      // A key belongs to the server it was entered for.
      if (before.customUrl !== next.customUrl && secrets().read().keys.custom)
        secrets().update(({ keys }) => {
          delete keys.custom;
        });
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
    case "assistant_run": {
      const request = args as unknown as AssistantRequest;
      const id = selected();
      const prompt = buildPrompt(request.task, request.sources, request);
      return withRequest(request.requestId, (signal, onText) =>
        generate(id, prompt, signal, onText),
      );
    }
    case "assistant_summarize_link": {
      const id = selected();
      return withRequest(str("requestId"), async (signal, onText) => {
        const page = await fetchPageText(str("url"), { signal });
        const prompt = buildPrompt("link", [
          { title: page.title, path: "", text: page.text },
        ]);
        return {
          ...(await generate(id, prompt, signal, onText)),
          title: page.title,
        };
      });
    }
    case "assistant_cancel":
      running.get(str("requestId"))?.abort();
      return null;
    case "assistant_run_routine": {
      const routine = config().routines.find((item) => item.id === args.id);
      if (!routine) throw CopperError.notFound("The recap no longer exists");
      const path = await runRoutine(routine, true);
      return { path, state: state() };
    }
    default:
      throw CopperError.invalid(`Unknown command: ${command}`);
  }
}

export { ASSISTANT_EVENT_CHANNEL };
