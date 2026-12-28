import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Columns3, ListFilter, Plus, X } from "lucide-react";
import { SuggestInput } from "@/components/ui/suggest-input";
import { fieldLabel } from "@/features/note-views/note-field";
import {
  DEFAULT_COLUMNS,
  DEFAULT_GROUP,
  NOTE_TESTS,
  type NoteFilter,
  type NoteTest,
  type NoteView,
  type PropertyUse,
  TITLE_FIELD,
} from "@/lib/copper/note-views";

/** The row of filters above a table or board, with its columns or grouping. */
export function NoteFilters({
  search,
  properties,
  uses,
  onChange,
}: {
  search: NoteView;
  properties: readonly string[];
  uses: readonly PropertyUse[];
  onChange: (patch: Partial<NoteView>) => void;
}) {
  const filters = search.filters ?? [];
  const columns = search.columns ?? DEFAULT_COLUMNS;
  const change = (index: number, patch: Partial<NoteFilter>) =>
    onChange({
      filters: filters.map((filter, at) =>
        at === index ? { ...filter, ...patch } : filter,
      ),
    });
  const options = (current: string) =>
    properties.includes(current) ? properties : [current, ...properties];
  return (
    <div className="copper-note-filters">
      {filters.map((filter, index) => {
        const needsValue =
          filter.test !== "empty" && filter.test !== "not-empty";
        const label = `Filter ${index + 1}`;
        return (
          <fieldset
            // Filters have no identity of their own.
            // biome-ignore lint/suspicious/noArrayIndexKey: rows keep their place
            key={index}
            className="copper-note-filter"
            aria-label={label}
          >
            <ListFilter size={13} aria-hidden />
            <select
              aria-label={`${label} property`}
              value={filter.property}
              onChange={(event) =>
                change(index, { property: event.target.value, value: "" })
              }
            >
              {options(filter.property).map((property) => (
                <option key={property} value={property}>
                  {fieldLabel(property)}
                </option>
              ))}
            </select>
            <select
              aria-label={`${label} test`}
              value={filter.test}
              onChange={(event) =>
                change(index, { test: event.target.value as NoteTest })
              }
            >
              {NOTE_TESTS.map((test) => (
                <option key={test.id} value={test.id}>
                  {test.label}
                </option>
              ))}
            </select>
            {needsValue ? (
              <SuggestInput
                aria-label={`${label} value`}
                placeholder="Value"
                value={filter.value}
                onValue={(value) => change(index, { value })}
                suggestions={
                  uses
                    .find(({ name }) => name === filter.property)
                    ?.values.map(({ value }) => ({ value })) ?? []
                }
              />
            ) : null}
            <button
              type="button"
              aria-label={`Remove filter ${index + 1}`}
              onClick={() =>
                onChange({ filters: filters.filter((_, at) => at !== index) })
              }
            >
              <X size={13} aria-hidden />
            </button>
          </fieldset>
        );
      })}
      <button
        type="button"
        className="copper-note-filter-add"
        onClick={() =>
          onChange({
            filters: [
              ...filters,
              { property: "status", test: "is", value: "" },
            ],
          })
        }
      >
        <Plus size={13} aria-hidden /> Filter
      </button>
      <span className="copper-header-spacer" />
      {search.view === "board" ? (
        <label className="copper-note-group">
          Group by
          <select
            value={search.groupBy ?? DEFAULT_GROUP}
            onChange={(event) => onChange({ groupBy: event.target.value })}
          >
            {options(search.groupBy ?? DEFAULT_GROUP)
              .filter((property) => property !== "updated")
              .map((property) => (
                <option key={property} value={property}>
                  {fieldLabel(property)}
                </option>
              ))}
          </select>
        </label>
      ) : search.view === "cards" ? (
        <label className="copper-note-group">
          Sort by
          <select
            value={search.sortBy ?? "updated"}
            onChange={({ target }) =>
              onChange({
                sortBy: target.value,
                // The newest first, and names from A to Z.
                descending: target.value === "updated",
              })
            }
          >
            {[
              ...new Set([TITLE_FIELD, ...options(search.sortBy ?? "updated")]),
            ].map((property) => (
              <option key={property} value={property}>
                {fieldLabel(property)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button type="button" className="copper-note-filter-add">
              <Columns3 size={13} aria-hidden /> Columns
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="copper-menu" align="end">
              {[...new Set([...columns, ...properties])].map((property) => (
                <DropdownMenu.CheckboxItem
                  key={property}
                  className="copper-menu-item copper-menu-item-with-icon"
                  checked={columns.includes(property)}
                  // Several columns can be chosen before the menu closes.
                  onSelect={(event) => event.preventDefault()}
                  onCheckedChange={(checked) =>
                    onChange({
                      columns: checked
                        ? [...columns, property]
                        : columns.filter((item) => item !== property),
                    })
                  }
                >
                  <span className="copper-menu-check" aria-hidden>
                    <DropdownMenu.ItemIndicator>✓</DropdownMenu.ItemIndicator>
                  </span>
                  {fieldLabel(property)}
                </DropdownMenu.CheckboxItem>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      )}
    </div>
  );
}
