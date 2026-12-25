import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { CaptureSetting } from "@/features/settings/capture-setting";
import { SettingsProvider } from "@/features/settings/settings-provider";
import { defaultSettings } from "@/lib/copper/settings";

const mock = vi.hoisted(() => ({
  saved: {} as { captureShortcut?: string },
  registered: true,
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    settings: {
      load: async () => ({ ...defaultSettings, ...mock.saved }),
      save: async (next: object) => {
        mock.saved = next;
      },
    },
    capture: {
      shortcut: async () => ({
        registered: mock.registered,
        command: "copper --capture",
      }),
    },
    system: { appInfo: async () => ({ platform: "linux" }) },
  },
}));
beforeEach(() => {
  mock.saved = {};
  mock.registered = true;
});
const open = () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>
        <CaptureSetting />
      </SettingsProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
};

it("records a shortcut and turns it off again", async () => {
  const user = open();
  await user.click(await screen.findByRole("button", { name: "Set shortcut" }));
  await user.keyboard("j");
  expect(screen.getByRole("alert")).toHaveTextContent("Ctrl, Alt or Super");
  await user.keyboard("{Control>}{Alt>}j{/Alt}{/Control}");
  await screen.findByRole("button", { name: /now Ctrl\+Alt\+J/ });
  expect(mock.saved.captureShortcut).toBe("Control+Alt+J");
  await user.click(
    screen.getByRole("button", { name: "Turn off the shortcut" }),
  );
  await waitFor(() => expect(mock.saved.captureShortcut).toBe(""));
});

it("says when the desktop refuses the shortcut, and shows the command", async () => {
  mock.saved = { captureShortcut: "Control+Alt+J" };
  mock.registered = false;
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent("isn’t available");
  expect(screen.getByText("copper --capture")).toBeInTheDocument();
});
