import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RequestGate } from "@/features/assistant/request-gate";
import { run } from "@/lib/copper/assistant";
import type { AssistantRequest } from "../../../shared/assistant";

const settings = vi.hoisted(() => ({ previewRequests: true }));
vi.mock("@/features/settings/settings-provider", () => ({
  useSettings: () => ({ ...settings }),
}));

const sent: string[] = [];
const ask = (requestId: string) =>
  run({ requestId } as AssistantRequest).then(
    ({ text }) => text,
    (cause: Error) => cause.message,
  );
const settle = () => act(() => new Promise((done) => setTimeout(done)));

afterEach(() => {
  settings.previewRequests = true;
  sent.length = 0;
});

function show() {
  window.copperDesktop = {
    invoke: async (command: string, { requestId }: { requestId: string }) => {
      if (command === "assistant_preview")
        return { provider: "P", model: "", system: "", prompt: requestId };
      if (command === "assistant_run") sent.push(requestId);
      return { text: `answer ${requestId}` };
    },
    on: () => () => undefined,
  } as unknown as typeof window.copperDesktop;
  return render(<RequestGate />);
}

it("shows requests one after the other and answers each of them", async () => {
  show();
  const answers = Promise.all([ask("one"), ask("two"), ask("three")]);
  await settle();
  // Another request does not take the place of the one on screen.
  expect(screen.getByText("one")).toBeVisible();
  expect(screen.queryByText("two")).toBeNull();
  const send = () => screen.getByRole("button", { name: "Send" });
  fireEvent.click(send(), { detail: 1 });
  await settle();
  expect(screen.getByText("two")).toBeVisible();
  // The second half of a double click does not send what nobody has read.
  fireEvent.click(send(), { detail: 2 });
  await settle();
  expect(sent).toEqual(["one"]);
  fireEvent.click(screen.getByRole("button", { name: "Don’t send" }));
  await settle();
  fireEvent.click(send());
  await settle();
  expect(await answers).toEqual([
    "answer one",
    "Nothing was sent.",
    "answer three",
  ]);
  expect(sent).toEqual(["one", "three"]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("sends nothing that waits when the preview is turned off", async () => {
  const { rerender } = show();
  const answers = Promise.all([ask("one"), ask("two")]);
  await settle();
  settings.previewRequests = false;
  rerender(<RequestGate />);
  await settle();
  expect(await answers).toEqual(["Nothing was sent.", "Nothing was sent."]);
  expect(sent).toEqual([]);
  expect(screen.queryByRole("dialog")).toBeNull();
});
