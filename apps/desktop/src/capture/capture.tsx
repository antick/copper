import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/lora";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import "@/styles/globals.css";
import "@/styles/editor.css";
import "@/styles/controls.css";
import "@/styles/note-tools.css";
import "@/styles/tasks.css";
import "@/styles/journal.css";
import "@/capture/capture.css";
import { CaptureWindow } from "@/capture/capture-window";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SettingsProvider } from "@/features/settings/settings-provider";

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>
        <TooltipProvider>
          <CaptureWindow />
        </TooltipProvider>
      </SettingsProvider>
    </QueryClientProvider>,
  );
