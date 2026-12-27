import { beforeEach, describe, expect, it } from "vitest";
import { applySettings } from "@/features/settings/settings-provider";
import { defaultSettings } from "@/lib/copper/settings";
import { contrast } from "../../../shared/accent-color";
import {
  type OwnTheme,
  ownThemeVariables,
  readOwnThemes,
  readsWell,
} from "../../../shared/own-theme";

const theme: OwnTheme = {
  id: "mine",
  name: "Mine",
  mode: "dark",
  background: "#101820",
  sidebar: "#0a1016",
  text: "#f0f4f8",
  accent: "#ff9d5c",
};
const root = document.documentElement;
beforeEach(() => root.removeAttribute("style"));

describe("own themes", () => {
  it("keeps every text color readable, also with weak contrast", () => {
    for (const one of [
      theme,
      { ...theme, background: "#ffffff", sidebar: "#eeeeee", text: "#5a5a5a" },
    ]) {
      const values = ownThemeVariables(one);
      expect(readsWell(one)).toBe(true);
      for (const name of [
        "--text-primary",
        "--text-secondary",
        "--text-tertiary",
        "--accent",
        "--syntax-comment",
      ])
        expect(
          contrast(values[name] ?? "", one.background),
          name,
        ).toBeGreaterThanOrEqual(4.5);
    }
    expect(readsWell({ ...theme, text: "#334455" })).toBe(false);
  });

  it("covers the chosen theme in its own mode only, and leaves no trace", () => {
    const settings = {
      ...defaultSettings,
      theme: "dark" as const,
      ownThemes: JSON.stringify([theme]),
      ownDarkTheme: "mine",
    };
    applySettings(settings);
    expect(root.style.getPropertyValue("--editor-bg")).toBe("#101820");
    applySettings({ ...settings, theme: "light" });
    expect(root.style.getPropertyValue("--editor-bg")).toBe("");
    applySettings(settings);
    applySettings({ ...settings, ownDarkTheme: "" });
    expect(root.style.getPropertyValue("--text-primary")).toBe("");
  });

  it("gives the chosen accent back when it is turned off", () => {
    root.style.setProperty("--editor-bg", "");
    const sheet = document.createElement("style");
    sheet.textContent = ":root { --editor-bg: #1e1e1e; }";
    document.head.append(sheet);
    const settings = {
      ...defaultSettings,
      theme: "dark" as const,
      accentColor: "#3b82f6",
      ownThemes: JSON.stringify([theme]),
      ownDarkTheme: "",
    };
    const accent = () => root.style.getPropertyValue("--accent");
    applySettings(settings);
    const before = accent();
    expect(before).not.toBe("");
    applySettings({ ...settings, ownDarkTheme: "mine" });
    expect(accent()).not.toBe(before);
    applySettings(settings);
    expect(accent()).toBe(before);
    expect(root.getAttribute("data-accent")).toBe("#3b82f6");
    sheet.remove();
  });

  it("ignores damaged themes", () => {
    expect(readOwnThemes("{")).toEqual([]);
    expect(
      readOwnThemes(
        JSON.stringify([
          theme,
          theme,
          { ...theme, id: "b", text: "red; }" },
          { ...theme, id: "../c" },
          null,
        ]),
      ),
    ).toEqual([theme]);
  });
});

describe("reading comfort", () => {
  it("sets width, code size, straight edges and motion within limits", () => {
    applySettings({
      ...defaultSettings,
      textWidth: 0,
      codeSize: 500,
      justifyText: true,
      reduceMotion: true,
    });
    expect(root.style.getPropertyValue("--editor-text-width")).toBe("none");
    expect(root.style.getPropertyValue("--code-block-font-size")).toBe("28px");
    expect(root).toHaveAttribute("data-justify");
    expect(root).toHaveAttribute("data-reduce-motion");
    applySettings(defaultSettings);
    expect(root.style.getPropertyValue("--editor-text-width")).toBe("720px");
    expect(root).not.toHaveAttribute("data-reduce-motion");
  });
});
