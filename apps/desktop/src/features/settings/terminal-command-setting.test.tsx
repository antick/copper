import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { TerminalCommandSetting } from "@/features/settings/terminal-command-setting";

const mock = vi.hoisted(() => ({ terminalCommand: vi.fn() }));
vi.mock("@/lib/copper", () => ({ copper: { system: mock } }));
const state = (added: boolean, supported = true) => ({
  name: "copper",
  path: "/home/sam/.local/bin/copper",
  added,
  supported,
});
beforeEach(() => mock.terminalCommand.mockReset());
const open = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TerminalCommandSetting />
    </QueryClientProvider>,
  );

it("adds the command, says where it is and removes it", async () => {
  mock.terminalCommand.mockResolvedValueOnce(state(false));
  open();
  mock.terminalCommand.mockResolvedValueOnce(state(true));
  await userEvent.click(
    await screen.findByRole("button", { name: "Add the copper command" }),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "/home/sam/.local/bin/copper",
  );
  mock.terminalCommand.mockResolvedValueOnce(state(false));
  await userEvent.click(
    screen.getByRole("button", { name: "Remove the copper command" }),
  );
  await screen.findByRole("button", { name: "Add the copper command" });
  expect(mock.terminalCommand.mock.calls).toEqual([[], ["add"], ["remove"]]);
});

it("says why the command was not added", async () => {
  mock.terminalCommand.mockResolvedValueOnce(state(false));
  open();
  mock.terminalCommand.mockRejectedValueOnce(new Error("It is not Copper’s"));
  await userEvent.click(await screen.findByRole("button"));
  expect(await screen.findByRole("alert")).toHaveTextContent("not Copper’s");
});

it("is not there where the terminal can't show answers", async () => {
  mock.terminalCommand.mockResolvedValueOnce(state(false, false));
  const { container } = open();
  await vi.waitFor(() => expect(mock.terminalCommand).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});
