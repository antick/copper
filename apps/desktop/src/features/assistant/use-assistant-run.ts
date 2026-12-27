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
  const controller = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    const id = active.current;
    if (!id) return;
    active.current = null;
    controller.current?.abort();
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
      controller.current?.abort();
    },
    [],
  );

  /**
   * `run` checks `signal` after its own preparation, such as reading a file:
   * the main process can't cancel a request it has not received yet.
   */
  const start = useCallback(
    async (run: (requestId: string, signal: AbortSignal) => Promise<T>) => {
      cancel();
      const id = crypto.randomUUID();
      active.current = id;
      const attempt = new AbortController();
      controller.current = attempt;
      setState({ status: "running", text: "" });
      try {
        const result = await run(id, attempt.signal);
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

  const reset = useCallback(() => setState({ status: "idle", text: "" }), []);
  return { ...state, start, cancel, reset };
}
