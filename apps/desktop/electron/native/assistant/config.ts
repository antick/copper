import fs from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import {
  type AssistantConfig,
  type AssistantRoutine,
  assistantProvider,
  DEFAULT_OLLAMA_URL,
} from "../../../shared/assistant";
import {
  folderAfterRename,
  validateNoteFolder,
} from "../../../src/lib/copper/attachment-folder";
import { atomicWrite, PRIVATE_FILE } from "../atomic-write";
import { CopperError } from "../errors";
import { isPrivateAddress } from "../web-fetch";

const MAX_ROUTINES = 50;

export function defaultAssistantConfig(): AssistantConfig {
  return {
    provider: null,
    models: {},
    ollamaUrl: DEFAULT_OLLAMA_URL,
    customUrl: "",
    routines: [],
  };
}

/**
 * Checks a user-entered server address. Plain HTTP is allowed only on this
 * computer or a private network, so a key never crosses the internet in clear.
 */
export function serverUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw CopperError.invalid("Enter a full server address with http or https");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const local =
    host === "localhost" ||
    host.endsWith(".local") ||
    (isIP(host) !== 0 && isPrivateAddress(host));
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local))
    throw CopperError.invalid(
      "Use https, or http for a server on your own network",
    );
  if (url.username || url.password || url.search || url.hash)
    throw CopperError.invalid(
      "The server address cannot contain a login, query or fragment",
    );
  return url.href.replace(/\/+$/, "");
}

function routine(value: unknown): AssistantRoutine | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const text = (key: string) =>
    typeof raw[key] === "string" ? (raw[key] as string) : "";
  const folder = validateNoteFolder(text("folder"));
  if (
    !text("id") ||
    !/^[a-f0-9]{64}$/.test(text("vaultId")) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(text("time")) ||
    Number.isNaN(Date.parse(text("created"))) ||
    !folder.valid
  )
    return null;
  const weekday = Number(raw.weekday);
  const status = text("lastStatus");
  return {
    id: text("id"),
    vaultId: text("vaultId"),
    cadence: raw.cadence === "weekly" ? "weekly" : "daily",
    time: text("time"),
    weekday:
      Number.isInteger(weekday) && weekday >= 0 && weekday < 7 ? weekday : 0,
    folder: folder.folder,
    enabled: raw.enabled !== false,
    created: text("created"),
    ...(text("lastPeriod") ? { lastPeriod: text("lastPeriod") } : {}),
    ...(Number.isNaN(Date.parse(text("coveredTo")))
      ? {}
      : { coveredTo: text("coveredTo") }),
    ...(text("failedPeriod") ? { failedPeriod: text("failedPeriod") } : {}),
    ...(status === "done" || status === "empty" || status === "failed"
      ? { lastStatus: status }
      : {}),
    ...(text("lastMessage")
      ? { lastMessage: text("lastMessage").slice(0, 500) }
      : {}),
  };
}

export function normalizeAssistantConfig(value: unknown): AssistantConfig {
  const raw = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  const models: AssistantConfig["models"] = {};
  for (const [id, model] of Object.entries(
    (raw.models as Record<string, unknown>) ?? {},
  )) {
    const provider = assistantProvider(id);
    if (provider && typeof model === "string" && model.trim())
      models[provider.id] = model.trim().slice(0, 200);
  }
  return {
    provider: assistantProvider(raw.provider)?.id ?? null,
    models,
    ollamaUrl: serverUrl(raw.ollamaUrl) || DEFAULT_OLLAMA_URL,
    customUrl: serverUrl(raw.customUrl),
    routines: (Array.isArray(raw.routines) ? raw.routines : [])
      .flatMap((item) => routine(item) ?? [])
      .slice(0, MAX_ROUTINES),
  };
}

const configPath = (dir: string) => path.join(dir, "assistant.json");

export function loadAssistantConfig(dir: string): AssistantConfig {
  try {
    return normalizeAssistantConfig(
      JSON.parse(fs.readFileSync(configPath(dir), "utf8")),
    );
  } catch {
    // A missing or damaged file leaves the assistant off.
    return defaultAssistantConfig();
  }
}

export function saveAssistantConfig(
  dir: string,
  value: unknown,
): AssistantConfig {
  const config = normalizeAssistantConfig(value);
  atomicWrite(
    configPath(dir),
    `${JSON.stringify(config, null, 2)}\n`,
    undefined,
    PRIVATE_FILE,
  );
  return config;
}

/** Keeps a Vault's recaps in their folder after it was renamed. */
export function followRecapFolders(
  dir: string,
  vaultId: string,
  from: string,
  to: string,
): void {
  const config = loadAssistantConfig(dir);
  let changed = false;
  const routines = config.routines.map((item) => {
    if (item.vaultId !== vaultId) return item;
    const folder = folderAfterRename(item.folder, from, to);
    // A recap can't be written to Archive, so it keeps its old folder then.
    if (folder === item.folder || !validateNoteFolder(folder).valid)
      return item;
    changed = true;
    return { ...item, folder };
  });
  if (changed) saveAssistantConfig(dir, { ...config, routines });
}
