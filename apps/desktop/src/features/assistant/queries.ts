import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import {
  setAssistantReady,
  trackSelection,
} from "@/features/assistant/assistant-store";
import { copper } from "@/lib/copper";
import type { AssistantState } from "../../../shared/assistant";

export const ASSISTANT_KEY = ["assistant"] as const;

export function useAssistantState() {
  return useQuery({
    queryKey: ASSISTANT_KEY,
    queryFn: () => copper.assistant.state(),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** Stores the state a command returned. */
export function useSetAssistantState() {
  const queryClient = useQueryClient();
  return (state: AssistantState) =>
    queryClient.setQueryData(ASSISTANT_KEY, state);
}

/** Keeps assistant actions in step with the settings while a Vault is open. */
export function useAssistantSetup(vaultId?: string) {
  const queryClient = useQueryClient();
  const ready = useAssistantState().data?.ready ?? false;
  useEffect(() => setAssistantReady(ready), [ready]);
  useEffect(() => trackSelection(), []);
  useEffect(
    () =>
      copper.assistant.subscribe((event) => {
        if (event.type !== "routine") return;
        void queryClient.invalidateQueries({ queryKey: ASSISTANT_KEY });
        if (event.path && event.vaultId === vaultId)
          void queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });
      }),
    [queryClient, vaultId],
  );
}
