import { expect, it } from "vitest";
import { passwordStore } from "./password-store";

it("asks for the keyring only where Chromium would not find one", () => {
  for (const desktop of ["Hyprland", "sway", "LXQt", "", undefined])
    expect(passwordStore("linux", desktop)).toBe("gnome-libsecret");
  for (const desktop of ["GNOME", "ubuntu:GNOME", "KDE", "XFCE"])
    expect(passwordStore("linux", desktop)).toBeUndefined();
  expect(passwordStore("darwin", undefined)).toBeUndefined();
});
