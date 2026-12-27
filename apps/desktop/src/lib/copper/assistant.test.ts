import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { askBeforeRequests, summarizeLink } from "@/lib/copper/assistant";

const sent = vi.hoisted(() => ({ commands: [] as string[] }));
vi.mock("@/lib/copper/invoke", () => ({
  copperInvoke: async (command: string) => {
    sent.commands.push(command);
    return command === "assistant_preview_link"
      ? { provider: "P", model: "M", system: "S", prompt: "The page" }
      : { text: "Short", title: "Page" };
  },
}));
beforeEach(() => {
  sent.commands = [];
});
afterEach(() => askBeforeRequests(undefined));
const summarize = () => summarizeLink("v", "a.md", "r1", "https://a.b");

it("shows the text of a linked page before it goes out", async () => {
  const seen: string[] = [];
  askBeforeRequests(async ({ prompt }) => {
    // Nothing went to the model yet.
    seen.push(prompt, ...sent.commands);
    return true;
  });
  expect(await summarize()).toMatchObject({ text: "Short" });
  expect(seen).toEqual(["The page", "assistant_preview_link"]);
  expect(sent.commands.at(-1)).toBe("assistant_summarize_link");
});

it("sends no page that the user turned down", async () => {
  askBeforeRequests(async () => false);
  await expect(summarize()).rejects.toThrow("Nothing was sent");
  expect(sent.commands).toEqual(["assistant_preview_link", "assistant_cancel"]);
});

it("asks nothing while the setting is off", async () => {
  await summarize();
  expect(sent.commands).toEqual(["assistant_summarize_link"]);
});
