import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/jetbrains-mono/wght-italic.css";
import "@fontsource-variable/lora";
import "@fontsource-variable/lora/wght-italic.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { queryClient } from "@/app/query-client";
import "@/styles/globals.css";
import "@/styles/editor.css";
import "@/styles/controls.css";
import "@/styles/note-tools.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SettingsProvider } from "@/features/settings/settings-provider";
import { NoteWindow } from "@/note-window/note-window";

const root = document.getElementById("root");
const target = window.copperDesktop?.note;
if (root && target)
  createRoot(root).render(
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <TooltipProvider>
          <NoteWindow target={target} />
        </TooltipProvider>
      </SettingsProvider>
    </QueryClientProvider>,
  );
