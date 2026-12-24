import { createFileRoute } from "@tanstack/react-router";
import { AssistantSettings } from "@/features/assistant/assistant-settings";

export const Route = createFileRoute("/settings/assistant")({
  component: AssistantSettings,
});
