import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { applySettings } from "@/features/settings/settings-provider";
import { defaultSettings, normalizeSettings } from "@/lib/copper/settings";
import {
  accentVariables,
  contrast,
  readableAccent,
} from "../../../shared/accent-color";
import { AccentPicker } from "./accent-picker";

const root = document.documentElement;
afterEach(() => root.removeAttribute("style"));

it("keeps a chosen color readable on light and dark themes", () => {
  for (const background of ["#fffdf9", "#0f0f10", "#fdf6e3"])
    for (const color of ["#ffee88", "#000033", "#2f66c4", "#808080"])
      expect(
        contrast(readableAccent(color, background), background),
      ).toBeGreaterThanOrEqual(4.5);
  expect(readableAccent("#8f4f36", "#fffdf9")).toBe("#8f4f36");
  const colors = accentVariables("#ffee88", "#fffdf9");
  expect(
    contrast(colors["--nav-selected-fg"], colors["--nav-selected-bg"]),
  ).toBeGreaterThanOrEqual(4.5);
});

it("goes over the theme and comes off again", () => {
  root.style.setProperty("--editor-bg", "#ffffff");
  applySettings({ ...defaultSettings, accentColor: "#2f66c4" }, false);
  expect(root.style.getPropertyValue("--accent")).toBe("#2f66c4");
  applySettings(defaultSettings, false);
  expect(root.style.getPropertyValue("--accent")).toBe("");
  expect(normalizeSettings({ accentColor: "red; x" }).accentColor).toBe("");
});

it("offers colors, an own one and the color of the theme", async () => {
  const onChange = vi.fn();
  render(
    <TooltipProvider>
      <AccentPicker value="#2b7a78" onChange={onChange} />
    </TooltipProvider>,
  );
  expect(screen.getByRole("button", { name: "Teal" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await userEvent.click(screen.getByRole("button", { name: "Rose" }));
  await userEvent.click(screen.getByRole("button", { name: "Theme color" }));
  expect(onChange.mock.calls).toEqual([["#b03a5b"], [""]]);
});
