import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, Filter } from "lucide-react";
import type { ReactNode } from "react";
import { ISSUE_PRIORITIES, PRIORITY_LABELS } from "@/features/tasks/constants";
import type { IssueFilter } from "@/features/tasks/filter-issues";
import {
  DUE_LABELS,
  hasRules,
  PLANNED_LABELS,
} from "@/features/tasks/issue-rules";
import { ToolbarChoices } from "@/features/tasks/task-toolbar";
import {
  ISSUE_DUE_RULES,
  ISSUE_PLANNED_RULES,
  type IssueRules,
  normalizeIssueRules,
} from "@/lib/copper/task-settings";
import type { TaskProject } from "@/lib/copper/tasks";

const STATUS: readonly { value: IssueFilter; label: string }[] = [
  { value: "all", label: "Any status" },
  { value: "active", label: "Active" },
  { value: "backlog", label: "Backlog" },
  { value: "done", label: "Completed" },
];

export interface IssueFilterMenuProps {
  filter: IssueFilter;
  onFilterChange: (value: IssueFilter) => void;
  rules: IssueRules;
  onRulesChange: (rules: IssueRules) => void;
  labels: readonly string[];
  projects: readonly TaskProject[];
}

/** Every way to narrow a list. The menu stays open, so several can be set. */
export function IssueFilterMenu({
  filter,
  onFilterChange,
  rules,
  onRulesChange,
  labels,
  projects,
}: IssueFilterMenuProps) {
  const statusLabel =
    STATUS.find(({ value }) => value === filter)?.label ?? filter;
  const change = (next: Partial<Record<keyof IssueRules, unknown>>) =>
    onRulesChange(normalizeIssueRules({ ...rules, ...next }));
  const toggled = (list: readonly string[] | undefined, value: string) =>
    list?.includes(value)
      ? list.filter((item) => item !== value)
      : [...(list ?? []), value];
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="copper-task-toolbar-button"
          aria-label={`Filter: ${statusLabel}${hasRules(rules) ? " and more" : ""}`}
          data-active={filter !== "all" || hasRules(rules) || undefined}
        >
          <Filter size={14} aria-hidden />
          {filter === "all" ? "Filter" : statusLabel}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="copper-task-menu" sideOffset={5}>
          <CheckItem
            checked={rules.ready ?? false}
            onChange={() => change({ ready: !rules.ready })}
          >
            Ready now
          </CheckItem>
          <DropdownMenu.Separator className="copper-menu-separator" />
          <ToolbarChoices
            label="Status"
            value={filter}
            options={STATUS}
            onChange={onFilterChange}
          />
          <DropdownMenu.Separator className="copper-menu-separator" />
          <SubMenu label="Priority" count={rules.priorities?.length}>
            {[...ISSUE_PRIORITIES].reverse().map((value) => (
              <CheckItem
                key={value}
                checked={rules.priorities?.includes(value) ?? false}
                onChange={() =>
                  change({ priorities: toggled(rules.priorities, value) })
                }
              >
                {PRIORITY_LABELS[value]}
              </CheckItem>
            ))}
          </SubMenu>
          <SubMenu label="Label" count={rules.labels?.length}>
            {labels.length ? (
              labels.map((label) => (
                <CheckItem
                  key={label}
                  checked={rules.labels?.includes(label) ?? false}
                  onChange={() =>
                    change({ labels: toggled(rules.labels, label) })
                  }
                >
                  {label}
                </CheckItem>
              ))
            ) : (
              <DropdownMenu.Label className="copper-task-menu-label">
                No labels yet
              </DropdownMenu.Label>
            )}
          </SubMenu>
          <SubMenu label="Project" count={rules.projects?.length}>
            {[{ id: "", title: "No project" }, ...projects].map(
              ({ id, title }) => (
                <CheckItem
                  key={id || "none"}
                  checked={rules.projects?.includes(id) ?? false}
                  onChange={() =>
                    change({ projects: toggled(rules.projects, id) })
                  }
                >
                  {title}
                </CheckItem>
              ),
            )}
          </SubMenu>
          <SubMenu label="Due" count={rules.due ? 1 : 0}>
            {ISSUE_DUE_RULES.map((value) => (
              <CheckItem
                key={value}
                checked={rules.due === value}
                onChange={() =>
                  change({ due: rules.due === value ? undefined : value })
                }
              >
                {DUE_LABELS[value]}
              </CheckItem>
            ))}
          </SubMenu>
          <SubMenu label="Planned" count={rules.planned ? 1 : 0}>
            {ISSUE_PLANNED_RULES.map((value) => (
              <CheckItem
                key={value}
                checked={rules.planned === value}
                onChange={() =>
                  change({
                    planned: rules.planned === value ? undefined : value,
                  })
                }
              >
                {PLANNED_LABELS[value]}
              </CheckItem>
            ))}
          </SubMenu>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function SubMenu({
  label,
  count = 0,
  children,
}: {
  label: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger className="copper-task-menu-item">
        <span className="copper-task-menu-check">
          {count ? <Check size={13} aria-hidden /> : null}
        </span>
        {label}
        <span className="copper-menu-shortcut" aria-hidden>
          ›
        </span>
      </DropdownMenu.SubTrigger>
      <DropdownMenu.Portal>
        <DropdownMenu.SubContent className="copper-task-menu">
          {children}
        </DropdownMenu.SubContent>
      </DropdownMenu.Portal>
    </DropdownMenu.Sub>
  );
}

function CheckItem({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.CheckboxItem
      className="copper-task-menu-item"
      checked={checked}
      onSelect={(event) => event.preventDefault()}
      onCheckedChange={onChange}
    >
      <span className="copper-task-menu-check">
        <DropdownMenu.ItemIndicator>
          <Check size={13} aria-hidden />
        </DropdownMenu.ItemIndicator>
      </span>
      {children}
    </DropdownMenu.CheckboxItem>
  );
}
