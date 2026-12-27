import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useAssistantReady } from "@/features/assistant/assistant-store";
import { useSettings } from "@/features/settings/settings-provider";
import { copper } from "@/lib/copper";
import { fileStem } from "@/lib/paths";

/** Enough of a note for one question, so that long notes cost little. */
const MOST = 12_000;
const LONGEST = 300;
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;

/** The first line of an answer, as plain text. */
export const questionOf = (answer: string) =>
  (answer.split("\n").find((line) => line.trim()) ?? "")
    .replace(/^[\s>#*-]+|[*_`]+/g, "")
    .trim()
    .slice(0, LONGEST);

/**
 * A question from AI about a note, when the user turned it on. The main process
 * refuses notes that are kept from AI. Without an answer the title is enough,
 * so nothing here waits or tells about a failure.
 */
export function useReviewQuestion(
  vaultId: string,
  path: string,
  source: string | undefined,
  /** Off once the note itself is on screen. */
  wanted: boolean,
) {
  const { reviewQuestions, previewRequests } = useSettings();
  const ready = useAssistantReady();
  const [asked, setAsked] = useState("");
  const text = (source ?? "").replace(FRONTMATTER, "").trim().slice(0, MOST);
  const possible = reviewQuestions && ready && wanted && Boolean(text);
  // A request that is shown first would stand in the way of the review.
  const waits = previewRequests && asked !== path;
  const query = useQuery({
    // Not a part of the Vault's queries: each new read would cost a request.
    queryKey: ["review-question", vaultId, path, text],
    queryFn: async ({ signal }) => {
      const requestId = crypto.randomUUID();
      signal.addEventListener(
        "abort",
        () => void copper.assistant.cancel(requestId),
      );
      const { text: answer } = await copper.assistant.run({
        vaultId,
        requestId,
        origin: [path],
        task: "question",
        sources: [{ title: fileStem(path), path, text }],
      });
      return questionOf(answer);
    },
    enabled: possible && !waits,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    retryOnMount: false,
    refetchOnReconnect: false,
  });
  return {
    question: possible ? query.data : undefined,
    pending: query.isFetching,
    ask: possible && waits && !query.data ? () => setAsked(path) : undefined,
  };
}
