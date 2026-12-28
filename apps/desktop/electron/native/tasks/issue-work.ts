import { CopperError } from "../errors";
import { recordChanges } from "./activity";
import { withCreationLock } from "./creation-lock";
import { isFinished, statusCategory, visibleStatus } from "./issue-status";
import { addIssueComment, getIssue, updateIssue } from "./service";
import type { IssueWaiting, TaskIssue } from "./types";

const now = () => new Date().toISOString();

const required = (value: string | undefined, message: string) => {
  const text = value?.trim();
  if (!text) throw CopperError.invalid(message);
  return text;
};

/**
 * Gives an issue to one program. The lock is the one for new issues, so two
 * programs that ask at the same time cannot both get it. Asking again is an
 * error too, because two sessions of one program have the same name.
 */
export function claimIssue(
  root: string,
  dbPath: string,
  id: string,
  by: string,
): TaskIssue {
  const name = required(by, "Say who claims the issue");
  return withCreationLock(dbPath, () => {
    const issue = getIssue(root, id);
    if (isFinished(dbPath, issue))
      throw CopperError.invalid(`${issue.id} is finished`);
    if (issue.claimedBy)
      throw CopperError.invalid(
        `${issue.id} is claimed by ${issue.claimedBy} since ${issue.claimedAt ?? "an unknown time"}`,
      );
    if (issue.waiting)
      throw CopperError.invalid(`${issue.id} waits for an answer of the user`);
    return updateIssue(
      root,
      dbPath,
      issue.id,
      {
        claimedBy: name,
        claimedAt: now(),
        ...(statusCategory(dbPath, issue) === "started"
          ? {}
          : { status: visibleStatus(dbPath, issue, "in_progress") }),
      },
      name,
    );
  });
}

/** Without a name the user takes the issue back from whoever has it. */
export function releaseIssue(
  root: string,
  dbPath: string,
  id: string,
  by?: string,
): TaskIssue {
  return withCreationLock(dbPath, () => {
    const issue = getIssue(root, id);
    if (!issue.claimedBy) return issue;
    if (by && issue.claimedBy !== by)
      throw CopperError.invalid(`${issue.id} is claimed by ${issue.claimedBy}`);
    return updateIssue(
      root,
      dbPath,
      issue.id,
      { claimedBy: null, claimedAt: null },
      by,
    );
  });
}

/**
 * Hands a question or finished work to the user. Work for a check is no longer
 * claimed. A program with a question goes on after the answer.
 */
export function handToUser(
  root: string,
  dbPath: string,
  id: string,
  {
    kind,
    text,
    options = [],
    by,
  }: Pick<IssueWaiting, "kind" | "text" | "options" | "by">,
): TaskIssue {
  const words = required(
    text,
    kind === "question"
      ? "Write the question"
      : "Say what is ready and how to check it",
  );
  const choices = [
    ...new Set(options.map((option) => option.trim()).filter(Boolean)),
  ];
  if (choices.length > 9)
    throw CopperError.invalid("Offer nine answers at most");
  return withCreationLock(dbPath, () => {
    const issue = getIssue(root, id);
    if (isFinished(dbPath, issue))
      throw CopperError.invalid(`${issue.id} is finished`);
    if (issue.claimedBy && issue.claimedBy !== by)
      throw CopperError.invalid(`${issue.id} is claimed by ${issue.claimedBy}`);
    if (issue.waiting)
      throw CopperError.invalid(
        `${issue.id} already waits for an answer of the user`,
      );
    const handed = updateIssue(
      root,
      dbPath,
      issue.id,
      {
        waiting: {
          kind,
          text: words,
          ...(choices.length ? { options: choices } : {}),
          by,
          at: now(),
        },
        ...(kind === "review"
          ? {
              status: visibleStatus(dbPath, issue, "in_review"),
              claimedBy: null,
              claimedAt: null,
            }
          : {}),
      },
      by,
    );
    recordChanges(root, issue.id, [{ field: kind, to: words }], by);
    return handed;
  });
}

export type IssueAnswer = "answer" | "approve" | "changes";

/** The user's answer. It becomes a comment, and the issue goes back. */
export function answerIssue(
  root: string,
  dbPath: string,
  id: string,
  action: IssueAnswer,
  text = "",
): TaskIssue {
  const issue = getIssue(root, id);
  const { waiting } = issue;
  if (!waiting)
    throw CopperError.invalid(`${issue.id} no longer waits for an answer`);
  if ((waiting.kind === "question") !== (action === "answer"))
    throw CopperError.invalid("This answer does not fit what was asked");
  const words =
    action === "approve"
      ? text.trim()
      : required(
          text,
          action === "answer" ? "Write an answer" : "Say what should change",
        );
  // The comment comes first. Without it the program would miss the answer.
  if (words || action === "approve")
    addIssueComment(
      root,
      dbPath,
      issue.id,
      action === "answer"
        ? `> ${waiting.text.replaceAll("\n", "\n> ")}\n\n${words}`
        : action === "approve"
          ? `Approved.${words ? ` ${words}` : ""}`
          : `Changes wanted: ${words}`,
    );
  return updateIssue(root, dbPath, issue.id, {
    waiting: null,
    ...(action === "approve"
      ? { status: visibleStatus(dbPath, issue, "done") }
      : action === "changes"
        ? { status: visibleStatus(dbPath, issue, "in_progress") }
        : {}),
  });
}
