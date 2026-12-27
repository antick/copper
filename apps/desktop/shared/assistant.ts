/** Assistant types and rules shared by the main process and the renderer. */

import { fenceTracker, mapOutsideInlineCode } from "./markdown-code";

export const ASSISTANT_EVENT_CHANNEL = "assistant:event";
export const CHATGPT_USAGE_URL = "https://chatgpt.com/settings/usage";

export type AssistantProviderId =
  | "chatgpt"
  | "claude-code"
  | "anthropic"
  | "openai"
  | "openrouter"
  | "deepseek"
  | "gemini"
  | "mistral"
  | "groq"
  | "xai"
  | "ollama"
  | "custom";

export interface AssistantProviderInfo {
  id: AssistantProviderId;
  label: string;
  /** How the user pays for or reaches the provider. */
  access: "plan" | "key" | "local";
  /** Fixed API address. Local and custom servers use a saved address. */
  baseUrl?: string;
  defaultModel: string;
  keyUrl?: string;
}

export const ASSISTANT_PROVIDERS: readonly AssistantProviderInfo[] = [
  {
    id: "chatgpt",
    label: "ChatGPT plan",
    access: "plan",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "",
  },
  {
    id: "claude-code",
    label: "Claude plan, through Claude Code",
    access: "plan",
    defaultModel: "",
  },
  {
    id: "anthropic",
    label: "Anthropic API",
    access: "key",
    baseUrl: "https://api.anthropic.com",
    defaultModel: "claude-opus-5-6",
    keyUrl: "https://platform.claude.com/settings/keys",
  },
  {
    id: "openai",
    label: "OpenAI API",
    access: "key",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    access: "key",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "",
    keyUrl: "https://openrouter.ai/settings/keys",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    access: "key",
    baseUrl: "https://api.deepseek.com",
    defaultModel: "deepseek-flash",
    keyUrl: "https://platform.deepseek.com/api_keys",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    access: "key",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "",
    keyUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "mistral",
    label: "Mistral",
    access: "key",
    baseUrl: "https://api.mistral.ai/v1",
    defaultModel: "",
    keyUrl: "https://console.mistral.ai/api-keys",
  },
  {
    id: "groq",
    label: "Groq",
    access: "key",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "",
    keyUrl: "https://console.groq.com/keys",
  },
  {
    id: "xai",
    label: "xAI",
    access: "key",
    baseUrl: "https://api.x.ai/v1",
    defaultModel: "",
    keyUrl: "https://console.x.ai",
  },
  {
    id: "ollama",
    label: "Ollama (on this computer)",
    access: "local",
    defaultModel: "",
  },
  {
    id: "custom",
    label: "Other OpenAI-compatible server",
    access: "local",
    defaultModel: "",
  },
];

export const DEFAULT_OLLAMA_URL = "http://localhost:11434";

/** Whether a provider keeps a key or sign-in in the system's secure storage. */
export function usesSecureStorage(id: AssistantProviderId | null): boolean {
  return id !== null && id !== "claude-code" && id !== "ollama";
}

export function assistantProvider(
  id: unknown,
): AssistantProviderInfo | undefined {
  return ASSISTANT_PROVIDERS.find((provider) => provider.id === id);
}

export interface AssistantRoutine {
  id: string;
  vaultId: string;
  cadence: "daily" | "weekly";
  /** Local time, `HH:MM`. */
  time: string;
  /** Weekly routines only: 0 is Sunday. */
  weekday: number;
  folder: string;
  enabled: boolean;
  created: string;
  /** The last period that finished, failed or had nothing to recap. */
  lastPeriod?: string;
  /**
   * End of the last period that was written or had no entries. The next recap
   * starts here, so runs that failed or were missed leave no gap.
   */
  coveredTo?: string;
  /** A scheduled period that gave up. "Run now" writes it first. */
  failedPeriod?: string;
  lastStatus?: "done" | "empty" | "failed";
  lastMessage?: string;
}

export interface AssistantConfig {
  /** Null keeps the assistant off. */
  provider: AssistantProviderId | null;
  models: Partial<Record<AssistantProviderId, string>>;
  ollamaUrl: string;
  customUrl: string;
  routines: AssistantRoutine[];
}

export interface ChatGptAccount {
  clientId: string;
  email: string;
  active: boolean;
  signedIn: boolean;
  planUse: boolean;
}

export interface AssistantState {
  config: AssistantConfig;
  /**
   * The selected provider, when its key is stored. Keys never leave main, and
   * secure storage is read only for a provider that uses it.
   */
  keys: AssistantProviderId[];
  chatgpt: ChatGptAccount[];
  /** False when the selected provider needs secure storage and has none. */
  secureStorage: boolean;
  /** Keys or sign-ins are stored but can't be read, such as from a locked keychain. */
  secretsLocked: boolean;
  /** The selected provider has everything it needs. */
  ready: boolean;
}

export interface ClaudeCodeStatus {
  installed: boolean;
  signedIn: boolean;
  /** What Claude Code itself reports, such as "max". */
  plan?: string;
  method?: string;
}

export interface AssistantModel {
  id: string;
  label: string;
}

/** One numbered piece of Vault content sent with a request. */
export interface AssistantSource {
  title: string;
  /** Vault path, or empty when there is nothing to link to. */
  path: string;
  page?: number;
  text: string;
}

export type AssistantTask =
  | "summary"
  | "explain"
  | "organize"
  | "diagram"
  | "rewrite"
  | "formula"
  | "ask"
  | "ideas"
  | "draft"
  | "question"
  | "link"
  | "recap";

export const SUMMARY_TEMPLATES = [
  { id: "overview", label: "Concise overview" },
  { id: "analysis", label: "Detailed analysis" },
  { id: "findings", label: "Key findings" },
  { id: "method", label: "Method summary" },
  { id: "critique", label: "Critical review" },
] as const;
export type SummaryTemplate = (typeof SUMMARY_TEMPLATES)[number]["id"];

export interface AssistantRequest {
  vaultId: string;
  requestId: string;
  /**
   * Vault files that the text comes from. The main process sends nothing when
   * AI must not read one of them.
   */
  origin: string[];
  task: Exclude<AssistantTask, "link" | "recap">;
  template?: SummaryTemplate;
  /** What the rewrite task should change. */
  instruction?: string;
  sources: AssistantSource[];
  /** Folders the organize task may choose from. */
  folders?: string[];
  /** Tags already used in the Vault. */
  tags?: string[];
}

export interface AssistantResult {
  text: string;
  model: string;
  provider: AssistantProviderId;
}

export interface AssistantEvent {
  type: "text" | "routine";
  requestId?: string;
  text?: string;
  vaultId?: string;
  path?: string;
}

const CITATION =
  /\s?(?<!\\)((?:\[\d{1,4}(?:\s*,\s*\d{1,4})*\])+)(?!\(|:\s*http)/g;

/**
 * Turns the `[1]` markers the model wrote into a Sources line per section.
 * Numbers that match no source are dropped, so a link is never invented.
 * Code stays as it is, and so do numbers too high to cite, such as `[2024]`.
 */
export function resolveCitations(
  markdown: string,
  links: readonly (string | null)[],
): string {
  const highest = Math.max(999, links.length);
  const sections: { lines: string[]; cited: Set<number> }[] = [];
  let current = { lines: [] as string[], cited: new Set<number>() };
  const inFence = fenceTracker();
  for (const line of markdown.trim().split("\n")) {
    if (inFence(line)) {
      current.lines.push(line);
      continue;
    }
    if (/^#{1,6}\s/.test(line) && current.lines.some((item) => item.trim())) {
      sections.push(current);
      current = { lines: [], cited: new Set() };
    }
    current.lines.push(
      mapOutsideInlineCode(line, (text) =>
        text.replace(CITATION, (whole, list: string) => {
          const numbers = (list.match(/\d+/g) ?? []).map(Number);
          if (numbers.some((number) => number > highest)) return whole;
          for (const number of numbers) current.cited.add(number);
          return "";
        }),
      ),
    );
  }
  sections.push(current);
  return sections
    .map(({ lines, cited }) => {
      const body = lines.join("\n").trim();
      const used = [
        ...new Set(
          [...cited]
            .sort((a, b) => a - b)
            .flatMap((number) => links[number - 1] ?? []),
        ),
      ];
      return used.length ? `${body}\n\nSources: ${used.join(", ")}` : body;
    })
    .filter(Boolean)
    .join("\n\n");
}

export interface OrganizeSuggestions {
  tags: string[];
  folder: string | null;
  steps: string[];
}

/** Reads the organize answer, keeping only values Copper can apply. */
export function parseSuggestions(
  text: string,
  folders: readonly string[],
): OrganizeSuggestions {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    throw new Error("The model’s answer could not be read. Try again.");
  }
  const strings = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  const tags = strings(raw.tags)
    .map((tag) => tag.trim().replace(/^#/, "").replace(/\s+/g, "-"))
    .map((tag) => tag.toLowerCase())
    .filter(
      (tag) =>
        /^[\p{L}\p{N}_][\p{L}\p{N}_/-]{0,63}$/u.test(tag) && !/^\d+$/.test(tag),
    );
  return {
    tags: [...new Set(tags)].slice(0, 6),
    folder:
      typeof raw.folder === "string" && folders.includes(raw.folder)
        ? raw.folder
        : null,
    steps: [
      ...new Set(
        strings(raw.steps).map((step) =>
          step.replace(/\s+/g, " ").trim().slice(0, 200),
        ),
      ),
    ]
      .filter(Boolean)
      .slice(0, 5),
  };
}
