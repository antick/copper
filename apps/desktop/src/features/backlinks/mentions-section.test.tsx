import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NoticeBar } from "@/components/shell/notice";
import { MentionsSection } from "@/features/backlinks/mentions-section";

const mocks = vi.hoisted(() => ({ mentions: vi.fn(), linkMentions: vi.fn() }));
vi.mock("@/lib/copper", () => ({ copper: { backlinks: mocks } }));

const mention = (path: string) => ({
  path,
  title: path.replace(".md", ""),
  count: 1,
  snippet: { before: "See the ", match: "plan", after: " today" },
});
beforeEach(() => {
  mocks.mentions
    .mockReset()
    .mockResolvedValue([mention("a.md"), mention("b.md")]);
  mocks.linkMentions.mockReset();
});
afterEach(() => vi.restoreAllMocks());
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MentionsSection vaultId="v" path="plan.md" />
      <NoticeBar />
    </QueryClientProvider>,
  );

it("links one note without asking", async () => {
  const user = userEvent.setup();
  mocks.linkMentions.mockResolvedValue({ linked: ["a.md"], failed: 0 });
  show();
  await user.click(await screen.findByRole("button", { name: "Link in a" }));
  expect(mocks.linkMentions).toHaveBeenCalledWith("v", "plan.md", ["a.md"]);
  expect(await screen.findByText("Linked in 1 note.")).toBeVisible();
});

it("asks before it changes several notes and reports failures", async () => {
  const user = userEvent.setup();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  mocks.linkMentions.mockResolvedValue({ linked: ["a.md"], failed: 1 });
  show();
  const all = await screen.findByRole("button", { name: "Link all" });
  await user.click(all);
  expect(mocks.linkMentions).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  await user.click(all);
  await waitFor(() =>
    expect(
      screen.getByText("Linked in 1 note. Couldn’t change 1 note."),
    ).toBeVisible(),
  );
});

it("stays out of the way without mentions", async () => {
  mocks.mentions.mockResolvedValue([]);
  show();
  await waitFor(() => expect(mocks.mentions).toHaveBeenCalled());
  expect(screen.queryByText("Unlinked mentions")).toBeNull();
});
