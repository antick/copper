import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { BacklinksSection } from "@/features/backlinks/backlinks-section";

const note = { path: "Node.js.md", title: "Node.js", snippet: "", tags: [] };
vi.mock("@/lib/copper", () => ({
  copper: {
    files: { tree: async () => ({ name: "", path: "", children: [] }) },
    properties: {
      read: async () => ({
        raw: "",
        body: "[[Node.js]] [[Vue.js]]",
        values: {},
      }),
    },
    backlinks: { list: async () => [], mentions: async () => [] },
    search: { notes: async () => [note] },
  },
}));

it("leads to a note with a name like that of another file", async () => {
  const onOpen = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BacklinksSection vaultId="v" path="Guide.md" onOpen={onOpen} />
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Node.js" }));
  expect(onOpen).toHaveBeenCalledWith("Node.js.md");
  expect(screen.getByText("Vue.js is not in this Vault.")).toBeVisible();
});
