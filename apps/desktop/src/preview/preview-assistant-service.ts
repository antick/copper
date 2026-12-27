import {
  ASSISTANT_EVENT_CHANNEL,
  type AssistantConfig,
  type AssistantProviderId,
  type AssistantRequest,
  type AssistantState,
  assistantProvider,
} from "../../shared/assistant";

/** A stand-in assistant for the browser preview. It never calls a model. */
export const PREVIEW_ASSISTANT_UNHANDLED = Symbol("preview-assistant");

const listeners = new Set<(payload: unknown) => void>();
const canceled = new Set<string>();
let keys: AssistantProviderId[] = [];
let config: AssistantConfig = {
  provider: null,
  models: {},
  ollamaUrl: "http://localhost:11434",
  customUrl: "",
  routines: [],
};

export function onPreviewAssistant(
  channel: string,
  handler: (payload: unknown) => void,
) {
  if (channel !== ASSISTANT_EVENT_CHANNEL) return () => undefined;
  listeners.add(handler);
  return () => {
    listeners.delete(handler);
  };
}

function state(): AssistantState {
  const provider = assistantProvider(config.provider);
  return {
    config,
    keys,
    chatgpt: [],
    secureStorage: true,
    secretsLocked: false,
    ready: Boolean(
      provider && (provider.access !== "key" || keys.includes(provider.id)),
    ),
  };
}

const ANSWERS: Record<AssistantRequest["task"], string> = {
  summary:
    "This is a **sample summary** of the text [1].\n\n### Main points\n- The first point [1]\n- A second point [2]",
  explain:
    "In plain words, this passage says that **notes stay on your computer**.",
  diagram:
    '{"nodes":[{"id":"a","text":"Idea","shape":"ellipse"},{"id":"b","text":"Ready?","shape":"diamond"},{"id":"c","text":"Release"}],"edges":[{"from":"a","to":"b"},{"from":"b","to":"c","label":"yes"}]}',
  formula: "total / 4",
  ask: "The release moves to **Friday** [1]. Sam still needs the notes [2].",
  ideas:
    "### Questions\n- Who reads this first? [1]\n\n### Gaps\n- The cost is missing. [1]\n\n### Next steps\n- Ask Sam for the dates.",
  draft:
    "Dear Sam,\n\nthe release moves to Friday. The notes are ready [to check].",
  question: "How would you use this idea in your next plan?",
  rewrite: "Morning: Alfama. Afternoon: free time. Evening: the river.",
  organize:
    '{"tags":["planning","copper"],"folder":"Projects","steps":["Write the release notes"]}',
};

async function answer(requestId: string, text: string) {
  for (let end = 12; end < text.length; end += 12) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    if (canceled.has(requestId)) throw new Error("Canceled.");
    for (const listener of listeners)
      listener({ type: "text", requestId, text: text.slice(0, end) });
  }
  return { text, model: "preview-model", provider: config.provider };
}

export async function dispatchPreviewAssistant(
  command: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  switch (command) {
    case "assistant_state":
      return state();
    case "assistant_save_config":
      config = args.config as AssistantConfig;
      return state();
    case "assistant_save_key": {
      const id = args.provider as AssistantProviderId;
      keys = keys.filter((key) => key !== id);
      if (args.key) keys.push(id);
      return state();
    }
    case "assistant_reset_secrets":
      keys = [];
      return state();
    case "assistant_models":
      return [
        { id: "preview-model", label: "Preview model" },
        { id: "preview-large", label: "Preview large" },
      ];
    case "assistant_test":
      return { model: "preview-model" };
    case "assistant_claude_status":
      return {
        installed: true,
        signedIn: true,
        method: "claude.ai",
        plan: "max",
      };
    case "assistant_chatgpt":
      return { state: state() };
    case "assistant_preview": {
      const request = args as unknown as AssistantRequest;
      return {
        provider: "Preview",
        model: "preview-model",
        system: "You help with notes in a personal Markdown vault.",
        prompt: request.sources.map(({ text }) => text).join("\n\n"),
      };
    }
    case "assistant_preview_link":
      return {
        provider: "Preview",
        model: "preview-model",
        system: "You help with notes in a personal Markdown vault.",
        prompt: `The text of ${String(args.url)}`,
      };
    case "assistant_run": {
      const request = args as unknown as AssistantRequest;
      return answer(request.requestId, ANSWERS[request.task]);
    }
    case "assistant_summarize_link":
      return {
        ...(await answer(
          String(args.requestId),
          "A sample summary of the linked page.",
        )),
        title: "Sample page",
      };
    case "assistant_cancel":
      canceled.add(String(args.requestId));
      return null;
    case "assistant_run_routine":
      return { path: null, state: state() };
    default:
      return PREVIEW_ASSISTANT_UNHANDLED;
  }
}
