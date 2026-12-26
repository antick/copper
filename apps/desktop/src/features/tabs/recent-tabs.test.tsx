import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import {
  byLastUse,
  RecentTabs,
  switchToLastTab,
} from "@/features/tabs/recent-tabs";
import { emptySession } from "@/features/tabs/session-reducer";

const session = (activePath: string) => ({
  ...emptySession,
  activePath,
  tabs: ["a.md", "b.md", "c.md"].map((path) => ({ path, preview: false })),
});
const tabs = () =>
  screen.getAllByRole("button").map((button) => button.textContent);

it("sorts open tabs by their last use", () => {
  expect(byLastUse(["a", "b", "c"], ["c", "gone", "a"])).toEqual([
    "c",
    "a",
    "b",
  ]);
});

it("opens only the tab that is chosen when Ctrl is released", async () => {
  const user = userEvent.setup();
  const onChoose = vi.fn();
  const show = (active: string) => (
    <RecentTabs session={session(active)} enabled onChoose={onChoose} />
  );
  const { rerender } = render(show("a.md"));
  rerender(show("c.md"));
  await user.keyboard("{Control>}{Tab}");
  expect(tabs()).toEqual(["c.md", "a.md", "b.md"]);
  await user.keyboard("{Tab}");
  expect(screen.getByRole("status")).toHaveTextContent("b.md, 3 of 3");
  expect(onChoose).not.toHaveBeenCalled();
  await user.keyboard("{/Control}");
  expect(onChoose.mock.calls).toEqual([["b.md"]]);
  // Escape keeps the open tab.
  await user.keyboard("{Control>}{Tab}{Escape}{/Control}");
  expect(onChoose).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button")).toBeNull();
  await user.keyboard("{Control>}{Shift>}{Tab}{/Shift}{/Control}");
  expect(onChoose).toHaveBeenLastCalledWith("b.md");
  act(() => switchToLastTab());
  expect(onChoose).toHaveBeenLastCalledWith("a.md");
});
