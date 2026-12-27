import { type BrowserWindow, type IpcMainInvokeEvent, shell } from "electron";
import { safeExternalUrl } from "../../src/lib/safe-url";
import { contentSecurityPolicy, trustedRendererUrl } from "./security-policy";

/** Pages of Copper, with the address that each one may have. */
const trusted = new WeakMap<Electron.WebContents, string>();
let trustedWindow: BrowserWindow | undefined;
let trustedLocation = "";

const onlySound = (types: readonly string[] | undefined) =>
  types?.length === 1 && types[0] === "audio";

/** The window that commands come from. */
export function mainWindow(): BrowserWindow | undefined {
  return trustedWindow?.isDestroyed() ? undefined : trustedWindow;
}

export function assertTrustedSender(event: IpcMainInvokeEvent): void {
  if (
    !trustedWindow ||
    trustedWindow.isDestroyed() ||
    event.sender.isDestroyed() ||
    event.sender !== trustedWindow.webContents ||
    !event.senderFrame ||
    event.senderFrame !== event.sender.mainFrame ||
    !trustedRendererUrl(event.senderFrame.url, trustedLocation)
  ) {
    throw new Error("Untrusted Copper command sender");
  }
}

export function secureWindow(
  window: BrowserWindow,
  location: string,
  developmentUrl?: string,
  viewer = false,
): void {
  if (!viewer) {
    trustedWindow = window;
    trustedLocation = location;
  }
  const contents = window.webContents;
  trusted.set(contents, location);
  const allowed = (
    sender: Electron.WebContents | null,
    permission: string,
    isMainFrame: boolean,
    url: string,
    /** Only a microphone is asked for, and no camera. */
    sound = false,
  ) => {
    // Several windows can share one session.
    const home = sender && trusted.get(sender);
    return (
      (permission === "clipboard-sanitized-write" ||
        (permission === "media" && sound)) &&
      home !== undefined &&
      home !== null &&
      isMainFrame &&
      trustedRendererUrl(url, home)
    );
  };
  contents.session.setPermissionRequestHandler(
    (sender, permission, callback, details) =>
      callback(
        allowed(
          sender,
          permission,
          details.isMainFrame,
          details.requestingUrl,
          onlySound((details as { mediaTypes?: string[] }).mediaTypes),
        ),
      ),
  );
  contents.session.setPermissionCheckHandler(
    (sender, permission, _origin, details) =>
      allowed(
        sender,
        permission,
        details.isMainFrame,
        details.requestingUrl ?? "",
        details.mediaType === "audio",
      ),
  );
  contents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [contentSecurityPolicy(developmentUrl)],
      },
    });
  });
  contents.on("will-navigate", (event) => event.preventDefault());
  contents.on("will-frame-navigate", (event) => event.preventDefault());
  contents.on("will-redirect", (event) => event.preventDefault());
  contents.on("will-attach-webview", (event) => event.preventDefault());
  // Prevent child Electron windows. The trusted preload captures real link clicks.
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
}

export async function openExternalLink(
  event: IpcMainInvokeEvent,
  value: unknown,
): Promise<void> {
  assertTrustedSender(event);
  const url = typeof value === "string" ? safeExternalUrl(value) : undefined;
  if (!url) throw new Error("Only HTTP(S) links can be opened");
  await shell.openExternal(url);
}
