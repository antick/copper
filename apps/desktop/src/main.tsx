if (window.viewer) void import("./reader/viewer");
else if (window.copperDesktop?.capture) void import("./capture/capture");
else if (window.copperDesktop?.note) void import("./note-window");
else if (window.copperDesktop?.exportJob) void import("./export-job");
else {
  const workspace = import("./workspace");
  window.copperDesktop?.on("workspace:open", async (payload) =>
    (await workspace).openDocument(payload),
  );
}
