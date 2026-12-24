import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  closeAssistant,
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
export function useAssistantSetup(vaultId?: string, activePath?: string) {
  const queryClient = useQueryClient();
  const ready = useAssistantState().data?.ready ?? false;
  useEffect(() => {
    setAssistantReady(ready);
    // Turning the assistant off, or losing its connection, ends its work.
    if (!ready) closeAssistant();
  }, [ready]);
  const path = useRef(activePath);
  path.current = activePath;
  // biome-ignore lint/correctness/useExhaustiveDependencies: each Vault starts without the last one's panel and selection
  useEffect(() => {
    const stop = trackSelection(() => path.current);
    return () => {
      stop();
      closeAssistant();
    };
  }, [vaultId]);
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
