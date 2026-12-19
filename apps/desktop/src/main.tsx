if (window.viewer) void import("./reader/viewer");
else {
  const workspace = import("./workspace");
  window.copperDesktop?.on("workspace:open", async (payload) =>
    (await workspace).openDocument(payload),
  );
}
