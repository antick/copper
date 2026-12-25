import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, Filter, Search, SlidersHorizontal } from "lucide-react";
import { forwardRef, type ReactNode } from "react";
import type {
  IssueFilter,
  IssueGroupBy,
  IssueSort,
} from "@/features/tasks/filter-issues";
import {
  TASK_VISIBLE_PROPERTIES,
  type TaskVisibleProperty,
} from "@/features/tasks/task-selectors";

const GROUPS: readonly { value: IssueGroupBy; label: string }[] = [
  { value: "none", label: "No grouping" },
  { value: "status", label: "Status" },
  { value: "priority", label: "Priority" },
  { value: "project", label: "Project" },
  { value: "label", label: "Label" },
];

const FILTERS: readonly { value: IssueFilter; label: string }[] = [
  { value: "all", label: "Any status" },
  { value: "active", label: "Active" },
  { value: "backlog", label: "Backlog" },
  { value: "done", label: "Completed" },
];

const SORTS: readonly { value: IssueSort; label: string }[] = [
  { value: "rank", label: "Manual" },
  { value: "updated", label: "Updated" },
  { value: "priority", label: "Priority" },
  { value: "due", label: "Due date" },
  { value: "id", label: "Identifier" },
];

export const TaskToolbar = forwardRef<
  HTMLInputElement,
  {
    query: string;
    onQueryChange: (value: string) => void;
    filter: IssueFilter;
    onFilterChange: (value: IssueFilter) => void;
    groupBy: IssueGroupBy;
    onGroupByChange: (value: IssueGroupBy) => void;
    sort: IssueSort;
    onSortChange: (value: IssueSort) => void;
    visibleProperties: ReadonlySet<TaskVisibleProperty>;
    onToggleProperty: (value: TaskVisibleProperty) => void;
    children?: ReactNode;
  }
>(function TaskToolbar(
  {
    query,
    onQueryChange,
    filter,
    onFilterChange,
    groupBy,
    onGroupByChange,
    sort,
    onSortChange,
    visibleProperties,
    onToggleProperty,
    children,
  },
  ref,
) {
  return (
    <div className="copper-task-toolbar">
      <label className="copper-task-search">
        <Search size={14} aria-hidden />
        <input
          ref={ref}
          value={query}
          placeholder="Search issues…"
          aria-label="Search issues"
          onChange={(event) => onQueryChange(event.target.value)}
        />
        <kbd>/</kbd>
      </label>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="copper-task-toolbar-button"
            aria-label={`Filter: ${labelOf(FILTERS, filter)}`}
            data-active={filter !== "all" || undefined}
          >
            <Filter size={14} aria-hidden />
            {filter === "all" ? "Filter" : labelOf(FILTERS, filter)}
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="copper-task-menu" sideOffset={5}>
            <ToolbarChoices
              label="Status"
              value={filter}
              options={FILTERS}
              onChange={onFilterChange}
            />
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="copper-task-toolbar-button"
            aria-label="Display"
            data-active={groupBy !== "none" || sort !== "rank" || undefined}
          >
            <SlidersHorizontal size={14} aria-hidden />
            Display
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="copper-task-menu copper-task-display-menu"
            align="end"
            sideOffset={5}
          >
            <ToolbarChoices
              label="Group by"
              value={groupBy}
              options={GROUPS}
              onChange={onGroupByChange}
            />
            <DropdownMenu.Separator className="copper-menu-separator" />
            <ToolbarChoices
              label="Order by"
              value={sort}
              options={SORTS}
              onChange={onSortChange}
            />
            <DropdownMenu.Separator className="copper-menu-separator" />
            <DropdownMenu.Label className="copper-task-menu-label">
              Visible properties
            </DropdownMenu.Label>
            {TASK_VISIBLE_PROPERTIES.map((property) => (
              <DropdownMenu.CheckboxItem
                key={property}
                className="copper-task-menu-item"
                checked={visibleProperties.has(property)}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={() => onToggleProperty(property)}
              >
                <span className="copper-task-menu-check">
                  <DropdownMenu.ItemIndicator>
                    <Check size={13} aria-hidden />
                  </DropdownMenu.ItemIndicator>
                </span>
                {property[0]?.toUpperCase()}
                {property.slice(1)}
              </DropdownMenu.CheckboxItem>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {children}
    </div>
  );
});

function labelOf<T extends string>(
  options: readonly { value: T; label: string }[],
  value: T,
) {
  return options.find((option) => option.value === value)?.label ?? value;
}

/** One choice of a menu. The menu stays open, so several can change. */
function ToolbarChoices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <>
      <DropdownMenu.Label className="copper-task-menu-label">
        {label}
      </DropdownMenu.Label>
      <DropdownMenu.RadioGroup
        aria-label={label}
        value={value}
        onValueChange={(next) => onChange(next as T)}
      >
        {options.map((option) => (
          <DropdownMenu.RadioItem
            key={option.value}
            value={option.value}
            className="copper-task-menu-item"
            onSelect={(event) => event.preventDefault()}
          >
            <span className="copper-task-menu-check">
              <DropdownMenu.ItemIndicator>
                <Check size={13} aria-hidden />
              </DropdownMenu.ItemIndicator>
            </span>
            {option.label}
          </DropdownMenu.RadioItem>
        ))}
      </DropdownMenu.RadioGroup>
    </>
  );
}
