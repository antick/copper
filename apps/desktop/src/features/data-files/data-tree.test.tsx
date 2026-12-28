import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { DataTree } from "@/features/data-files/data-tree";

vi.mock("@/features/boards/use-drawing-file", () => ({
  useDrawingFile: () => ({
    contents: JSON.stringify({
      address: { city: "Rome", geo: { lat: 41 } },
      name: "Ada",
      places: { old: { city: "Oslo" }, now: "Bern" },
    }),
  }),
}));
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DataTree vaultId="v" path="a.json" />
    </QueryClientProvider>,
  );
const branch = (name: string) => screen.getByRole("button", { name });
const row = (name: string) =>
  screen.queryByRole("button", { name: `Copy address of ${name}` });

it("finds a group by its name and shows all of it", async () => {
  const user = userEvent.setup();
  show();
  const find = screen.getByRole("searchbox");
  await user.type(find, "address");
  expect(row("name")).toBeNull();
  expect(branch("address")).toHaveAttribute("aria-expanded", "false");
  await user.click(branch("address"));
  expect(screen.getByText("Rome")).toBeVisible();
  await user.click(branch("geo"));
  expect(screen.getByText("41")).toBeVisible();
  await user.click(branch("address"));
  expect(row("city")).toBeNull();
});

it("opens the way to a value and leaves out what is beside it", async () => {
  const user = userEvent.setup();
  show();
  const find = screen.getByRole("searchbox");
  await user.type(find, "oslo");
  expect(screen.getByText("Oslo")).toBeVisible();
  expect(row("now")).toBeNull();
  await user.click(branch("old"));
  expect(screen.queryByText("Oslo")).toBeNull();
  // Another search starts afresh, and none leaves the tree open.
  await user.type(find, "{Backspace}");
  expect(screen.getByText("Oslo")).toBeVisible();
  await user.clear(find);
  expect(branch("places")).toHaveAttribute("aria-expanded", "false");
});
