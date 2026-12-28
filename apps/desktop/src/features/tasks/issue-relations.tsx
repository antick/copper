import { Plus, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTaskContext } from "@/features/tasks/issue-facts";
import { IssuePicker } from "@/features/tasks/issue-picker";
import { StatusMark } from "@/features/tasks/task-marks";
import { useDraft } from "@/features/tasks/use-draft";
import { workflowColumn } from "@/features/tasks/workflow";
import type { TaskIssue, UpdateIssueInput } from "@/lib/copper/tasks";
import { messageOf } from "@/lib/message-of";

/** Marks a field that Escape closes without the issue around it. */
const OWN_ESCAPE = { "data-own-escape": "" };
export const hasOwnEscape = (target: EventTarget | null) =>
  target instanceof Element && target.closest("[data-own-escape]") !== null;

/** The parent, sub-issues and blockers of an issue. */
export function IssueRelations({
  draftKey,
  issue,
  onUpdate,
}: {
  draftKey: string;
  issue: TaskIssue;
  onUpdate: (input: UpdateIssueInput) => void;
}) {
  const context = useTaskContext();
  const [title, setTitle] = useDraft(`${draftKey}:child`);
  /** A title that was left here does not take the focus. */
  const opened = useRef(false);
  const [error, setError] = useState("");
  /** A second Enter must not add the same issue again. */
  const saving = useRef(false);
  if (!context) return null;
  const { issues, facts, open, create, projects } = context;
  const own = facts.get(issue.id);
  const parent = issues.find(({ id }) => id === issue.parent);
  const blockedBy = issue.blockedBy ?? [];

  const row = (item: TaskIssue, remove?: ReactNode) => (
    <li key={item.id}>
      <button type="button" onClick={() => open(item.id)}>
        <StatusMark
          value={item.status}
          category={
            workflowColumn(
              item.status,
              projects.find(({ id }) => id === item.project),
            )?.category
          }
        />
        <code>{item.id}</code>
        <span data-done={facts.get(item.id)?.finished}>{item.title}</span>
      </button>
      {remove}
    </li>
  );
  const remove = (label: string, input: UpdateIssueInput) => (
    <button
      type="button"
      className="copper-issue-unlink"
      aria-label={label}
      title={label}
      onClick={() => onUpdate(input)}
    >
      <X size={12} aria-hidden />
    </button>
  );
  async function addChild() {
    const name = title?.trim();
    if (saving.current) return;
    if (!name) return setTitle(undefined);
    saving.current = true;
    setError("");
    try {
      await create({
        title: name,
        parent: issue.id,
        project: issue.project,
        status: "todo",
      });
      // The next title can be there already.
      setTitle((now) => (now?.trim() === name ? "" : now));
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      saving.current = false;
    }
  }

  return (
    <div className="copper-issue-relations">
      <section aria-label="Parent issue">
        <h3>Part of</h3>
        {issue.parent ? (
          <ul>
            {parent ? (
              row(parent, remove("Remove the parent", { parent: null }))
            ) : (
              <li>
                <span>{issue.parent} is gone</span>
                {remove("Remove the parent", { parent: null })}
              </li>
            )}
          </ul>
        ) : (
          <IssuePicker
            label="Choose a parent"
            issues={issues.filter(({ id }) => id !== issue.id)}
            onPick={({ id }) => onUpdate({ parent: id })}
          />
        )}
      </section>
      <section aria-label="Sub-issues">
        <h3>
          Sub-issues
          {own?.children.length ? (
            <small>
              {own.doneChildren} of {own.children.length} done
            </small>
          ) : null}
        </h3>
        {own?.children.length ? (
          <ul>{own.children.map((child) => row(child))}</ul>
        ) : null}
        {title === undefined ? (
          <button
            type="button"
            className="copper-text-button copper-issue-add"
            onClick={() => {
              opened.current = true;
              setTitle("");
            }}
          >
            <Plus size={13} aria-hidden /> Add a sub-issue
          </button>
        ) : (
          <input
            autoFocus={opened.current}
            {...OWN_ESCAPE}
            aria-label="Title of the sub-issue"
            placeholder="Title, then Enter"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void addChild();
              if (event.key === "Escape") {
                event.stopPropagation();
                setTitle(undefined);
              }
            }}
            onBlur={() => {
              if (!title.trim()) setTitle(undefined);
            }}
          />
        )}
        {error ? <p role="alert">{error}</p> : null}
      </section>
      <section aria-label="Blocked by">
        <h3>Blocked by</h3>
        {own?.blockers.length ? (
          <ul>
            {own.blockers.map(({ id, issue: blocker }) => {
              const unlink = remove(`No longer wait for ${id}`, {
                blockedBy: blockedBy.filter((item) => item !== id),
              });
              return blocker ? (
                row(blocker, unlink)
              ) : (
                <li key={id}>
                  <span>{id} is gone and does not block</span>
                  {unlink}
                </li>
              );
            })}
          </ul>
        ) : null}
        <IssuePicker
          label="Add a blocker"
          issues={issues.filter(
            ({ id }) =>
              id !== issue.id &&
              !blockedBy.includes(id) &&
              !facts.get(id)?.finished,
          )}
          onPick={({ id }) => onUpdate({ blockedBy: [...blockedBy, id] })}
        />
      </section>
      {own?.blocks.length ? (
        <section aria-label="Blocks">
          <h3>Blocks</h3>
          <ul>{own.blocks.map((item) => row(item))}</ul>
        </section>
      ) : null}
    </div>
  );
}
