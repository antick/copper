import Anthropic from "@anthropic-ai/sdk";
import type {
  AssistantModel,
  AssistantProviderId,
} from "../../../shared/assistant";
import { CopperError } from "../errors";

export interface ChatRequest {
  model: string;
  system: string;
  prompt: string;
  signal: AbortSignal;
  onText: (delta: string) => void;
}

export interface Connection {
  provider: AssistantProviderId;
  baseUrl: string;
  /** API key, or the ChatGPT access token. */
  key?: string;
  fetch: typeof fetch;
}

const MAX_OUTPUT_TOKENS = 32_000;

export const assistantError = (code: string, message: string) =>
  new CopperError(`assistant_${code}`, message);

const REFUSED = "The model declined this request.";
const CUT_OFF = "The answer was cut off at the model’s length limit.";
const BROKEN = "The connection ended before the answer was complete.";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

/** The provider's own words for a failure, whatever shape they come in. */
export function errorMessage(body: string): string {
  try {
    const json = record(JSON.parse(body));
    const error = record(json.error);
    const text =
      error.message ??
      json.detail ??
      json.message ??
      (typeof json.error === "string" ? json.error : "");
    return typeof text === "string" ? text.slice(0, 500) : "";
  } catch {
    return "";
  }
}

export function httpError(status: number, body: string): CopperError {
  const detail = errorMessage(body);
  const suffix = detail ? `: ${detail}` : "";
  if (/usage_limit_exceeded/.test(body))
    return assistantError(
      "plan_limit",
      "You’ve reached a ChatGPT usage limit. It can be your plan’s limit or the one set for Copper.",
    );
  if (/subscription_sharing_user_not_eligible/.test(body))
    return assistantError(
      "plan",
      "ChatGPT plan use isn’t available for this account or workspace.",
    );
  if (status === 401 || status === 403)
    return assistantError("auth", `The provider refused access${suffix}`);
  if (status === 402)
    return assistantError("limit", `The account is out of credit${suffix}`);
  if (status === 429)
    return assistantError("limit", `The provider’s limit was reached${suffix}`);
  return assistantError(
    "provider",
    // Without a status, the error came after the answer had started.
    status
      ? `The provider answered with ${status}${suffix}`
      : `The provider stopped with an error${suffix}`,
  );
}

async function send(
  connection: Connection,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  let response: Response;
  try {
    response = await connection.fetch(`${connection.baseUrl}${path}`, {
      ...init,
      // A redirect could carry the key to another server.
      redirect: "error",
      credentials: "omit",
      headers: {
        "content-type": "application/json",
        ...(connection.key
          ? { authorization: `Bearer ${connection.key}` }
          : {}),
      },
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw assistantError(
      "network",
      `Couldn’t reach ${new URL(connection.baseUrl).host}. Check the connection and the address.`,
    );
  }
  if (!response.ok)
    throw httpError(response.status, await response.text().catch(() => ""));
  return response;
}

/** Complete lines of a streamed response, decoded as UTF-8. */
export async function* streamLines(
  body: ReadableStream<Uint8Array> | null,
): AsyncGenerator<string> {
  if (!body) return;
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split(
      /\r?\n/,
    );
    rest = lines.pop() ?? "";
    yield* lines;
  }
  rest += decoder.decode();
  if (rest) yield rest;
}

/** JSON payloads of a server-sent event stream. */
async function* serverEvents(
  response: Response,
): AsyncGenerator<Record<string, unknown>> {
  for await (const line of streamLines(response.body)) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    try {
      yield record(JSON.parse(data));
    } catch {
      // Ignore keep-alive text some servers send as data.
    }
  }
}

async function chatCompletions(
  connection: Connection,
  request: ChatRequest,
): Promise<string> {
  const response = await send(connection, "/chat/completions", {
    method: "POST",
    signal: request.signal,
    body: JSON.stringify({
      model: request.model,
      stream: true,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.prompt },
      ],
    }),
  });
  let text = "";
  let finish = "";
  for await (const event of serverEvents(response)) {
    if (event.error) throw httpError(0, JSON.stringify(event));
    const choice = record((event.choices as unknown[] | undefined)?.[0]);
    const delta = record(choice.delta).content;
    if (typeof delta === "string" && delta) {
      text += delta;
      request.onText(delta);
    }
    if (typeof choice.finish_reason === "string") finish = choice.finish_reason;
  }
  if (finish === "length") throw assistantError("truncated", CUT_OFF);
  if (finish === "content_filter") throw assistantError("refusal", REFUSED);
  if (!finish) throw assistantError("network", BROKEN);
  return text;
}

/** The Responses API, used with an OpenAI key or a ChatGPT plan token. */
async function responses(
  connection: Connection,
  request: ChatRequest,
): Promise<string> {
  const response = await send(connection, "/responses", {
    method: "POST",
    signal: request.signal,
    body: JSON.stringify({
      model: request.model,
      instructions: request.system,
      input: [{ role: "user", content: request.prompt }],
      store: false,
      stream: true,
    }),
  });
  let text = "";
  let completed = false;
  let refused = false;
  for await (const event of serverEvents(response)) {
    if (
      event.type === "response.output_text.delta" &&
      typeof event.delta === "string"
    ) {
      text += event.delta;
      request.onText(event.delta);
    } else if (event.type === "response.refusal.delta") refused = true;
    else if (event.type === "response.failed")
      throw httpError(0, JSON.stringify(record(event.response)));
    else if (event.type === "error")
      throw httpError(0, JSON.stringify({ error: event.error ?? event }));
    else if (event.type === "response.incomplete") {
      const reason = record(record(event.response).incomplete_details).reason;
      throw reason === "content_filter"
        ? assistantError("refusal", REFUSED)
        : assistantError("truncated", CUT_OFF);
    } else if (event.type === "response.completed") completed = true;
  }
  if (refused) throw assistantError("refusal", REFUSED);
  if (!completed) throw assistantError("network", BROKEN);
  return text;
}

async function ollama(
  connection: Connection,
  request: ChatRequest,
): Promise<string> {
  // Ollama silently drops text past its context window, so ask for a window
  // that fits: about 3 characters per token, plus room for the answer.
  const needed = Math.ceil(
    (request.system.length + request.prompt.length) / 3 + 4_096,
  );
  const response = await send(connection, "/api/chat", {
    method: "POST",
    signal: request.signal,
    body: JSON.stringify({
      model: request.model,
      stream: true,
      options: { num_ctx: Math.max(8_192, Math.ceil(needed / 4_096) * 4_096) },
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.prompt },
      ],
    }),
  });
  let text = "";
  let done = "";
  for await (const line of streamLines(response.body)) {
    if (!line.trim()) continue;
    const event = record(JSON.parse(line));
    if (typeof event.error === "string")
      throw assistantError("provider", event.error);
    const delta = record(event.message).content;
    if (typeof delta === "string" && delta) {
      text += delta;
      request.onText(delta);
    }
    if (event.done) done = String(event.done_reason ?? "stop");
  }
  if (done === "length") throw assistantError("truncated", CUT_OFF);
  if (!done) throw assistantError("network", BROKEN);
  return text;
}

function anthropicClient(connection: Connection): Anthropic {
  return new Anthropic({
    // Set both so nothing is picked up from the environment.
    apiKey: connection.key ?? "",
    authToken: null,
    baseURL: connection.baseUrl,
    fetch: (input, init) =>
      connection.fetch(input as RequestInfo, {
        ...init,
        redirect: "error",
        credentials: "omit",
      }),
  });
}

function anthropicError(error: unknown, signal?: AbortSignal): unknown {
  if (signal?.aborted || error instanceof CopperError) return error;
  if (error instanceof Anthropic.APIConnectionError)
    return assistantError(
      "network",
      "Couldn’t reach api.anthropic.com. Check the connection.",
    );
  if (error instanceof Anthropic.APIError)
    return httpError(error.status ?? 0, JSON.stringify(error.error ?? {}));
  return error;
}

async function anthropic(
  connection: Connection,
  request: ChatRequest,
): Promise<string> {
  try {
    const stream = anthropicClient(connection).messages.stream(
      {
        model: request.model,
        max_tokens: MAX_OUTPUT_TOKENS,
        // Claude 5 models think adaptively; older ones reject effort.
        ...(/^claude-[a-z]+-5/.test(request.model)
          ? { output_config: { effort: "medium" as const } }
          : {}),
        system: request.system,
        messages: [{ role: "user", content: request.prompt }],
      },
      { signal: request.signal },
    );
    stream.on("text", request.onText);
    const message = await stream.finalMessage();
    if (message.stop_reason === "refusal")
      throw assistantError("refusal", REFUSED);
    if (message.stop_reason === "max_tokens")
      throw assistantError("truncated", CUT_OFF);
    return message.content
      .flatMap((block) => (block.type === "text" ? block.text : []))
      .join("");
  } catch (error) {
    throw anthropicError(error, request.signal);
  }
}

export function chat(
  connection: Connection,
  request: ChatRequest,
): Promise<string> {
  switch (connection.provider) {
    case "anthropic":
      return anthropic(connection, request);
    case "openai":
    case "chatgpt":
      return responses(connection, request);
    case "ollama":
      return ollama(connection, request);
    default:
      return chatCompletions(connection, request);
  }
}

/** Models the account can use, in the provider's order. */
export async function listModels(
  connection: Connection,
): Promise<AssistantModel[]> {
  if (connection.provider === "anthropic") {
    try {
      const models: AssistantModel[] = [];
      for await (const model of anthropicClient(connection).models.list())
        models.push({ id: model.id, label: model.display_name });
      return models;
    } catch (error) {
      throw anthropicError(error);
    }
  }
  const signal = AbortSignal.timeout(20_000);
  const list = (value: unknown) =>
    (Array.isArray(value) ? value : []).map(record);
  if (connection.provider === "ollama") {
    const body = record(
      await (await send(connection, "/api/tags", { signal })).json(),
    );
    return list(body.models).map((model) => ({
      id: String(model.name),
      label: String(model.name),
    }));
  }
  const body = record(
    await (await send(connection, "/models", { signal })).json(),
  );
  if (connection.provider === "chatgpt")
    return list(body.models)
      .filter((model) => model.visibility === "list")
      .map((model) => ({
        id: String(model.slug),
        label: String(model.display_name ?? model.slug),
      }));
  return list(body.data ?? body.models)
    .filter((model) => typeof model.id === "string")
    .map((model) => {
      const id = String(model.id).replace(/^models\//, "");
      return { id, label: typeof model.name === "string" ? model.name : id };
    });
}
