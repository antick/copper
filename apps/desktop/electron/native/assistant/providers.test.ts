import { describe, expect, it, vi } from "vitest";
import type { AssistantProviderId } from "../../../shared/assistant";
import { type Connection, chat, listModels } from "./providers";

/** A response body that splits lines and characters across chunks. */
function stream(text: string, status = 200): Response {
  const bytes = new TextEncoder().encode(text);
  return new Response(
    new ReadableStream({
      start(controller) {
        for (let at = 0; at < bytes.length; at += 7)
          controller.enqueue(bytes.slice(at, at + 7));
        controller.close();
      },
    }),
    { status, headers: { "content-type": "text/event-stream" } },
  );
}
const events = (...items: unknown[]) =>
  items.map((item) => `data: ${JSON.stringify(item)}\n\n`).join("");

function setup(provider: AssistantProviderId, response: () => Response) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => response());
  const connection: Connection = {
    provider,
    baseUrl: "https://ai.test/v1",
    key: "secret-key",
    fetch: fetch as unknown as typeof globalThis.fetch,
  };
  const text: string[] = [];
  const run = (signal = new AbortController().signal) =>
    chat(connection, {
      model: "claude-opus-5-6",
      system: "Rules",
      prompt: "Question",
      signal,
      onText: (delta) => text.push(delta),
    });
  const body = () => JSON.parse(String(fetch.mock.calls[0]?.[1]?.body));
  return { fetch, connection, run, text, body };
}

describe("OpenAI-compatible servers", () => {
  it("streams text split across chunks and sends the key only as a header", async () => {
    const { run, text, fetch, body } = setup("deepseek", () =>
      stream(
        `${events(
          { choices: [{ delta: { content: "Héllo " } }] },
          { choices: [{ delta: { content: "🙂" }, finish_reason: "stop" }] },
        )}: keep-alive\n\ndata: [DONE]\n\n`,
      ),
    );
    await expect(run()).resolves.toBe("Héllo 🙂");
    expect(text).toEqual(["Héllo ", "🙂"]);
    expect(fetch.mock.calls[0]?.[0]).toBe(
      "https://ai.test/v1/chat/completions",
    );
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      redirect: "error",
      headers: { authorization: "Bearer secret-key" },
    });
    expect(JSON.stringify(body())).not.toContain("secret-key");
  });

  it.each([
    ["length", "assistant_truncated"],
    ["content_filter", "assistant_refusal"],
    [null, "assistant_network"],
  ])("rejects an answer that ended with %s", async (reason, code) => {
    const { run } = setup("openrouter", () =>
      stream(
        events({
          choices: [{ delta: { content: "Half" }, finish_reason: reason }],
        }),
      ),
    );
    await expect(run()).rejects.toMatchObject({ code });
  });

  it.each([
    [401, "assistant_auth"],
    [402, "assistant_limit"],
    [429, "assistant_limit"],
    [500, "assistant_provider"],
  ])("explains status %i with the provider's words", async (status, code) => {
    const { run } = setup("groq", () =>
      stream(JSON.stringify({ error: { message: "Details here" } }), status),
    );
    await expect(run()).rejects.toMatchObject({
      code,
      message: expect.stringContaining("Details here"),
    });
  });
});

describe("Responses API", () => {
  it("follows the ChatGPT plan request rules", async () => {
    const { run, body, fetch } = setup("chatgpt", () =>
      stream(
        events(
          { type: "response.output_text.delta", delta: "Done" },
          { type: "response.completed", response: {} },
        ),
      ),
    );
    await expect(run()).resolves.toBe("Done");
    expect(fetch.mock.calls[0]?.[0]).toBe("https://ai.test/v1/responses");
    // Any other field is rejected for plan use.
    expect(body()).toEqual({
      model: "claude-opus-5-6",
      instructions: "Rules",
      input: [{ role: "user", content: "Question" }],
      store: false,
      stream: true,
    });
  });

  it("reports a usage limit that arrives after streaming began", async () => {
    const { run } = setup("chatgpt", () =>
      stream(
        events(
          { type: "response.output_text.delta", delta: "Do" },
          {
            type: "response.failed",
            response: {
              error: { code: "subscription_sharing_usage_limit_exceeded" },
            },
          },
        ),
      ),
    );
    await expect(run()).rejects.toMatchObject({ code: "assistant_plan_limit" });
  });

  it("explains an error that arrives partway without a made-up status", async () => {
    const { run } = setup("openai", () =>
      stream(events({ type: "error", error: { message: "Overloaded" } })),
    );
    await expect(run()).rejects.toThrow(
      "The provider stopped with an error: Overloaded",
    );
  });

  it("rejects a stream that stops before it completes", async () => {
    const { run } = setup("openai", () =>
      stream(events({ type: "response.output_text.delta", delta: "Do" })),
    );
    await expect(run()).rejects.toMatchObject({ code: "assistant_network" });
  });
});

describe("Anthropic", () => {
  const message = (stop: string) =>
    [
      {
        type: "message_start",
        message: {
          id: "m",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-6",
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      },
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "text", text: "" },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text: "Hi" },
      },
      { type: "content_block_stop", index: 0 },
      {
        type: "message_delta",
        delta: { stop_reason: stop, stop_sequence: null },
        usage: { output_tokens: 1 },
      },
      { type: "message_stop" },
    ]
      .map((item) => `event: ${item.type}\ndata: ${JSON.stringify(item)}\n\n`)
      .join("");

  it("streams through the SDK with the given key", async () => {
    const { run, text, fetch, body } = setup("anthropic", () =>
      stream(message("end_turn")),
    );
    await expect(run()).resolves.toBe("Hi");
    expect(text).toEqual(["Hi"]);
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers);
    expect(headers.get("authorization")).toBe("Bearer secret-key");
    expect(body()).toMatchObject({ output_config: { effort: "medium" } });
    expect(body()).not.toHaveProperty("thinking");
  });

  it("treats a refusal as an error", async () => {
    const { run } = setup("anthropic", () => stream(message("refusal")));
    await expect(run()).rejects.toMatchObject({ code: "assistant_refusal" });
  });
});

describe("Ollama", () => {
  it("asks for a context window that fits the whole input", async () => {
    const { connection, body } = setup("ollama", () =>
      stream(
        `${JSON.stringify({ message: { content: "Ok" } })}\n${JSON.stringify({ done: true, done_reason: "stop" })}\n`,
      ),
    );
    await expect(
      chat(connection, {
        model: "llama",
        system: "",
        prompt: "x".repeat(90_000),
        signal: new AbortController().signal,
        onText: () => undefined,
      }),
    ).resolves.toBe("Ok");
    expect(body().options.num_ctx).toBeGreaterThanOrEqual(34_000);
  });
});

describe("model lists", () => {
  it("reads each provider's shape", async () => {
    const list = (id: AssistantProviderId, body: unknown) =>
      listModels(setup(id, () => stream(JSON.stringify(body))).connection);
    await expect(
      list("chatgpt", {
        models: [
          { slug: "a", display_name: "A", visibility: "list" },
          { slug: "b", visibility: "hide" },
        ],
      }),
    ).resolves.toEqual([{ id: "a", label: "A" }]);
    await expect(
      list("gemini", { data: [{ id: "models/g" }] }),
    ).resolves.toEqual([{ id: "g", label: "g" }]);
    await expect(
      list("ollama", { models: [{ name: "llama:8b" }] }),
    ).resolves.toEqual([{ id: "llama:8b", label: "llama:8b" }]);
  });
});
