import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { EmbedView } from "@/features/embeds/embed-view";

/** Puts a component where the editor and the reader draw plain elements. */
export function reactView(
  client: QueryClient,
  content: ReactNode,
  resized?: () => void,
): EmbedView {
  const dom = document.createElement("div");
  dom.className = "copper-drawn-view";
  const root = createRoot(dom);
  root.render(
    <QueryClientProvider client={client}>
      <TooltipProvider>{content}</TooltipProvider>
    </QueryClientProvider>,
  );
  const observer =
    resized && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(resized)
      : undefined;
  observer?.observe(dom);
  return {
    dom,
    destroy() {
      observer?.disconnect();
      // React may still be drawing the parent that removes this element.
      queueMicrotask(() => root.unmount());
    },
  };
}
