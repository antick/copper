import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/jetbrains-mono/wght-italic.css";
import "@fontsource-variable/lora";
import "@fontsource-variable/lora/wght-italic.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { queryClient } from "@/app/query-client";
import { router } from "@/app/router";
import "@/styles/globals.css";
import "@/styles/pane-resizer.css";
import "@/styles/welcome.css";
import "@/styles/editor.css";
import "@/styles/controls.css";
import "@/styles/note-tools.css";
import "@/styles/tasks.css";
import "@/styles/task-surfaces.css";
import "@/styles/task-editor.css";
import "@/styles/task-management.css";
import "@/styles/issue-view.css";
import "@/styles/tasks-responsive.css";
import "@/styles/journal.css";
import "@/styles/window-drag.css";
import "@/styles/settings-task.css";
import "@/styles/settings-responsive.css";

async function boot() {
  const preview =
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    !window.copperDesktop &&
    new URLSearchParams(window.location.search).has("preview");
  if (preview) {
    await import("@/preview/mock-desktop");
  }

  const root = document.getElementById("root");
  if (!root) {
    throw new Error("Copper root element was not found");
  }

  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}

export async function openDocument(payload: unknown) {
  const { path, issue, note, today } = payload as {
    path: string;
    issue?: string;
    note?: string;
    /** Shows the Today page. */
    today?: boolean;
  };
  try {
    const { copper } = await import("@/lib/copper");
    const vault = await copper.vaults.openVault(path);
    if (issue)
      await copper.tasks.createIssue(vault.id, {
        title: issue.split("\n")[0].trim().slice(0, 100) || "Selection",
        body: issue,
      });
    await router.navigate({
      to: "/vault/$vaultId",
      params: { vaultId: vault.id },
    });
    if (today) {
      sessionStorage.setItem(`calendar-today:${vault.id}`, "yes");
      window.dispatchEvent(new CustomEvent("calendar-today"));
    }
    if (note) {
      sessionStorage.setItem(`viewer-note:${vault.id}`, note);
      window.dispatchEvent(new CustomEvent("viewer-note"));
    }
  } catch (error) {
    window.alert(String(error));
  }
}
void boot();
