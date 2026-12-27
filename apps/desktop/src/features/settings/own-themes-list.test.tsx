import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { OwnThemes } from "@/features/settings/own-themes";
import { type CopperSettings, defaultSettings } from "@/lib/copper/settings";

const saved = vi.hoisted(() => ({
  settings: {} as CopperSettings,
  draw: (): void => undefined,
}));
vi.mock("@/features/settings/settings-provider", () => ({
  applySettings: () => undefined,
  useEffectiveTheme: () => "light",
  useSettings: () => {
    const [, draw] = useState(0);
    saved.draw = () => draw((count) => count + 1);
    return saved.settings;
  },
  useSaveSettings: () => ({
    mutate: (next: CopperSettings) => {
      saved.settings = next;
      saved.draw();
    },
  }),
}));

it("uses a theme only in the mode it has now", () => {
  saved.settings = {
    ...defaultSettings,
    theme: "light",
    ownLightTheme: "a",
    ownThemes: JSON.stringify([
      {
        id: "a",
        name: "Mine",
        mode: "light",
        background: "#ffffff",
        sidebar: "#eeeeee",
        text: "#000000",
        accent: "#0000ff",
      },
    ]),
  };
  render(<OwnThemes />);
  const used = () => [
    saved.settings.ownLightTheme,
    saved.settings.ownDarkTheme,
  ];
  const card = (pressed: boolean) =>
    screen.getByRole("button", { name: /^Mine/, pressed });
  fireEvent.click(screen.getByRole("button", { name: "Edit Mine" }));
  fireEvent.click(screen.getByRole("radio", { name: "Dark mode" }));
  fireEvent.click(screen.getByRole("button", { name: "Save theme" }));
  expect(used()).toEqual(["", "a"]);
  fireEvent.click(card(true));
  expect(used()).toEqual(["", ""]);
  fireEvent.click(card(false));
  expect(used()).toEqual(["", "a"]);
  fireEvent.click(screen.getByRole("button", { name: "Edit Mine" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete theme" }));
  expect(used()).toEqual(["", ""]);
  expect(saved.settings.ownThemes).toBe("[]");
});
