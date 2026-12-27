import { useQueryClient } from "@tanstack/react-query";
import { Bot, Eye, MessageCircleQuestionMark } from "lucide-react";
import { useState } from "react";
import { MarkdownText } from "@/components/ui/markdown-text";
import { useTaskContext } from "@/features/tasks/issue-facts";
import { formatTaskTimestamp } from "@/features/tasks/task-selectors";
import { TaskState } from "@/features/tasks/task-ui";
import { copper } from "@/lib/copper";
import type { TaskIssue } from "@/lib/copper/tasks";
import { messageOf } from "@/lib/message-of";

/** Refreshes everything about issues after an answer. */
export function useIssueWork(vaultId: string) {
  const queryClient = useQueryClient();
  return async (work: () => Promise<unknown>) => {
    try {
      await work();
    } finally {
      await queryClient.invalidateQueries({
        queryKey: ["vault", vaultId, "tasks"],
      });
    }
  };
}

/** What a program asks, with the ways to answer. */
export function WaitingCard({
  vaultId,
  issue,
  onOpen,
}: {
  vaultId: string;
  issue: TaskIssue;
  /** Left out when the issue is already open. */
  onOpen?: () => void;
}) {
  const run = useIssueWork(vaultId);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { waiting } = issue;
  if (!waiting) return null;
  const question = waiting.kind === "question";
  async function answer(
    action: "answer" | "approve" | "changes",
    words = text,
  ) {
    if (action !== "approve" && !words.trim()) {
      setError(
        action === "answer"
          ? "Write an answer first."
          : "Write what should change first.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      await run(() =>
        copper.tasks.answerIssue(vaultId, issue.id, action, words.trim()),
      );
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }
  const Icon = question ? MessageCircleQuestionMark : Eye;
  return (
    <article
      className="copper-waiting-card"
      aria-label={`${issue.id} waits for you`}
      aria-busy={busy}
    >
      <header>
        <Icon size={15} strokeWidth={1.75} aria-hidden />
        {onOpen ? (
          <button type="button" onClick={onOpen}>
            <code>{issue.id}</code> {issue.title}
          </button>
        ) : (
          <b>{question ? "Question for you" : "Ready for your check"}</b>
        )}
        <span>
          <Bot size={12} aria-hidden /> {waiting.by || "A program"} ·{" "}
          {formatTaskTimestamp(waiting.at)}
        </span>
      </header>
      <MarkdownText>{waiting.text}</MarkdownText>
      {waiting.options?.length ? (
        <div className="copper-waiting-options">
          {waiting.options.map((option) => (
            <button
              key={option}
              type="button"
              disabled={busy}
              onClick={() => void answer("answer", option)}
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}
      <textarea
        rows={2}
        value={text}
        aria-label={question ? "Your answer" : "What should change"}
        placeholder={question ? "Write an answer…" : "What should change…"}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey))
            void answer(question ? "answer" : "changes");
        }}
      />
      {error ? <p role="alert">{error}</p> : null}
      <footer>
        {question ? (
          <button
            type="button"
            className="copper-task-primary"
            disabled={busy}
            onClick={() => void answer("answer")}
          >
            Answer
          </button>
        ) : (
          <>
            <button
              type="button"
              className="copper-task-primary"
              disabled={busy}
              onClick={() => void answer("approve")}
            >
              Approve
            </button>
            <button
              type="button"
              className="copper-task-toolbar-button"
              disabled={busy}
              onClick={() => void answer("changes")}
            >
              Ask for changes
            </button>
          </>
        )}
      </footer>
    </article>
  );
}

/** Who works on an issue, with a way to take it back. */
export function ClaimLine({
  vaultId,
  issue,
}: {
  vaultId: string;
  issue: TaskIssue;
}) {
  const run = useIssueWork(vaultId);
  const [error, setError] = useState("");
  if (!issue.claimedBy) return null;
  return (
    <p className="copper-issue-claim">
      <Bot size={14} aria-hidden />
      <span>
        {issue.claimedBy} works on it
        {issue.claimedAt
          ? ` since ${formatTaskTimestamp(issue.claimedAt)}`
          : ""}
      </span>
      <button
        type="button"
        className="copper-text-button"
        onClick={() => {
          setError("");
          run(() => copper.tasks.releaseIssue(vaultId, issue.id)).catch(
            (cause) => setError(messageOf(cause)),
          );
        }}
      >
        Release
      </button>
      {error ? <span role="alert">{error}</span> : null}
    </p>
  );
}

/** Everything that programs hand to the user, and what they work on now. */
export function WaitingPage({ vaultId }: { vaultId: string }) {
  const context = useTaskContext();
  const issues = context?.issues ?? [];
  const waiting = issues
    .filter((issue) => issue.waiting)
    .sort((a, b) => (a.waiting?.at ?? "").localeCompare(b.waiting?.at ?? ""));
  const working = issues.filter((issue) => issue.claimedBy && !issue.waiting);
  return (
    <section className="copper-task-content" aria-label="Waiting on you">
      <header className="copper-task-content-header">
        <div className="copper-task-header-title">
          <h1>Waiting on you</h1>
          {waiting.length ? <span>{waiting.length}</span> : null}
        </div>
      </header>
      <div className="copper-scroll copper-task-page">
        {waiting.length ? (
          waiting.map((issue) => (
            <WaitingCard
              key={issue.id}
              vaultId={vaultId}
              issue={issue}
              onOpen={() => context?.open(issue.id)}
            />
          ))
        ) : (
          <TaskState
            kind="empty"
            title="Nothing waits on you"
            detail="AI tools that work on your issues can ask you here."
          />
        )}
        {working.length ? (
          <section aria-label="Working now">
            <h2>Working now</h2>
            {working.map((issue) => (
              <div key={issue.id} className="copper-working">
                <button type="button" onClick={() => context?.open(issue.id)}>
                  <code>{issue.id}</code> {issue.title}
                </button>
                <ClaimLine vaultId={vaultId} issue={issue} />
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </section>
  );
}
