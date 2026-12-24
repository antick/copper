import { useCallback, useEffect, useRef, useState } from "react";
import { copper } from "@/lib/copper";

export interface RunState<T> {
  status: "idle" | "running" | "done" | "error" | "canceled";
  text: string;
  result?: T;
  error?: string;
  code?: string;
}

/** Runs one assistant request at a time, with streamed text and cancel. */
export function useAssistantRun<T extends { text: string }>() {
  const [state, setState] = useState<RunState<T>>({ status: "idle", text: "" });
  const active = useRef<string | null>(null);

  const cancel = useCallback(() => {
    const id = active.current;
    if (!id) return;
    active.current = null;
    setState({ status: "canceled", text: "" });
    void copper.assistant.cancel(id);
  }, []);

  useEffect(
    () =>
      copper.assistant.subscribe((event) => {
        if (event.type === "text" && event.requestId === active.current)
          setState({ status: "running", text: event.text ?? "" });
      }),
    [],
  );
  // Closing the panel stops the request, so nothing runs unseen.
  useEffect(
    () => () => {
      if (active.current) void copper.assistant.cancel(active.current);
      active.current = null;
    },
    [],
  );

  const start = useCallback(
    async (run: (requestId: string) => Promise<T>) => {
      cancel();
      const id = crypto.randomUUID();
      active.current = id;
      setState({ status: "running", text: "" });
      try {
        const result = await run(id);
        if (active.current !== id) return;
        setState({ status: "done", text: result.text, result });
      } catch (error) {
        if (active.current !== id) return;
        setState({
          status: "error",
          text: "",
          error: error instanceof Error ? error.message : String(error),
          code: (error as { code?: string }).code,
        });
      }
      active.current = null;
    },
    [cancel],
  );

  return { ...state, start, cancel };
}
