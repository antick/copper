/**
 * Desktops for which Chromium picks a real keyring by itself. On any other
 * one, such as Hyprland or Sway, it uses a fixed password even when a keyring
 * is running, so Copper asks for the Secret Service API instead.
 */
const RECOGNIZED =
  /^(GNOME.*|Unity|KDE|X-Cinnamon|Cinnamon|Deepin|DDE|Pantheon|UKUI|XFCE)$/i;

export function passwordStore(
  platform: string,
  desktop: string | undefined,
): string | undefined {
  if (platform !== "linux") return undefined;
  return (desktop ?? "").split(":").some((name) => RECOGNIZED.test(name))
    ? undefined
    : "gnome-libsecret";
}
