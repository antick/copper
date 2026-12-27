import { X, Zap } from "lucide-react";
import { useState } from "react";
import { hasRules, ruleChips } from "@/features/tasks/issue-rules";
import {
  type IssueRules,
  type IssueViewDefinition,
  normalizeIssueRules,
} from "@/lib/copper/task-settings";
import type { TaskProject } from "@/lib/copper/tasks";

export type IssueViewState = Omit<IssueViewDefinition, "id" | "name">;

/** An order of keys, so that two views with the same rules are equal. */
const stateKey = ({ status, rules, groupBy, sort }: IssueViewState) =>
  JSON.stringify([status, normalizeIssueRules(rules), groupBy, sort]);

/** The filters in use, and ways to keep them as a view. */
export function IssueFilterBar({
  state,
  view,
  projects,
  onRulesChange,
  onClear,
  onSave,
  onUpdate,
}: {
  state: IssueViewState;
  /** The saved view that is open. */
  view?: IssueViewDefinition;
  projects: TaskProject[];
  onRulesChange: (rules: IssueRules) => void;
  onClear: () => void;
  onSave: (name: string) => void;
  onUpdate: () => void;
}) {
  const [name, setName] = useState<string>();
  const { rules, status, groupBy, sort } = state;
  const plain =
    !hasRules(rules) &&
    status === "all" &&
    groupBy === "none" &&
    sort === "rank";
  const changed = view && stateKey(view) !== stateKey(state);
  if (plain && !view) return null;
  function save() {
    if (name?.trim()) onSave(name.trim());
    setName(undefined);
  }
  return (
    <div className="copper-issue-filter-bar" role="group" aria-label="Filters">
      {ruleChips(rules, projects).map((chip) => (
        <span key={chip.key} className="copper-issue-chip">
          {chip.name} <b>{chip.value}</b>
          <button
            type="button"
            aria-label={`Remove the filter ${chip.name}`}
            onClick={() => onRulesChange(chip.rest)}
          >
            <X size={11} aria-hidden />
          </button>
        </span>
      ))}
      <button
        type="button"
        className="copper-issue-chip"
        aria-pressed={rules.ready ?? false}
        title="Open issues that nothing blocks"
        onClick={() => {
          const { ready, ...rest } = rules;
          onRulesChange(ready ? rest : { ...rest, ready: true });
        }}
      >
        <Zap size={12} aria-hidden /> Ready now
      </button>
      <span className="copper-issue-filter-actions">
        {name !== undefined ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <input
              autoFocus
              aria-label="Name of the view"
              placeholder="Name of the view"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setName(undefined);
                }
              }}
            />
            <button type="submit" className="copper-text-button">
              Save
            </button>
          </form>
        ) : (
          <>
            {changed ? (
              <button
                type="button"
                className="copper-text-button"
                onClick={onUpdate}
              >
                Update view
              </button>
            ) : null}
            {!view || changed ? (
              <button
                type="button"
                className="copper-text-button"
                onClick={() => setName("")}
              >
                {view ? "Save as new" : "Save view"}
              </button>
            ) : null}
            {plain ? null : (
              <button
                type="button"
                className="copper-text-button"
                onClick={onClear}
              >
                Clear
              </button>
            )}
          </>
        )}
      </span>
    </div>
  );
}
