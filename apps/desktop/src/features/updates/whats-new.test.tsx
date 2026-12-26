import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import {
  markNewInstallation,
  WHATS_NEW,
  WhatsNewCard,
} from "@/features/updates/whats-new";
import { version } from "../../../package.json";

const appInfo = vi.hoisted(() => vi.fn());
vi.mock("@/lib/copper", () => ({ copper: { system: { appInfo } } }));

beforeEach(() => {
  localStorage.clear();
  appInfo.mockReset().mockResolvedValue({ version: WHATS_NEW.version });
});
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WhatsNewCard onShowAll={vi.fn()} />
    </QueryClientProvider>,
  );
const loaded = () => waitFor(() => expect(appInfo).toHaveBeenCalled());

it("describes the version that is being built", () => {
  expect(WHATS_NEW.version).toBe(version);
});

it("shows once after an update", async () => {
  localStorage.setItem("copper:seen-version", "0.3.0");
  const { unmount } = show();
  await userEvent
    .setup()
    .click(await screen.findByRole("button", { name: "Close what is new" }));
  expect(screen.queryByRole("region")).toBeNull();
  unmount();
  show();
  await loaded();
  expect(screen.queryByRole("region")).toBeNull();
});

it("does not show for a new installation or another version", async () => {
  markNewInstallation(WHATS_NEW.version);
  const { unmount } = show();
  await loaded();
  expect(screen.queryByRole("region")).toBeNull();
  unmount();
  localStorage.clear();
  appInfo.mockResolvedValue({ version: "9.9.9" });
  show();
  await loaded();
  expect(screen.queryByRole("region")).toBeNull();
});
