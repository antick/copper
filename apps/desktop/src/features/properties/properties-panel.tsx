import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { fileKeys } from "@/features/editor/file-keys";
import { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import { useLock } from "@/features/locks/locks";
import {
  updateNoteProperties,
  usePropertyUses,
} from "@/features/note-views/queries";
import { PropertyRow } from "@/features/properties/property-row";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { propertyUses } from "@/lib/copper/note-views";

import "./properties-panel.css";

const notes = (count: number) => `${count} ${count === 1 ? "note" : "notes"}`;

const PRIORITY = ["type", "status", "date", "tags"];

export function PropertiesPanel({
  vaultId,
  path,
  onInteraction,
}: {
  vaultId?: string;
  path?: string;
  onInteraction?: () => void;
}) {
  const queryClient = useQueryClient();
  const { requestName, nameDialog } = useFileNameDialog();
  const query = useQuery({
    queryKey:
      path && vaultId
        ? fileKeys.properties(vaultId, path)
        : ["file", "none", "properties"],
    queryFn: () => copper.properties.read(vaultId ?? "", path ?? ""),
    enabled: Boolean(vaultId && path),
  });
  const update = useMutation({
    scope: { id: `properties:${vaultId}:${path}` },
    // A save that still waits gets the function of the latest render, so the
    // note comes with it. Another note can be open by then.
    mutationFn: async ({
      note,
      values,
    }: {
      note: string;
      values: Record<string, unknown>;
    }) => {
      if (!vaultId) throw new Error("Select a note in a Vault first.");
      await updateNoteProperties(queryClient, vaultId, note, values);
    },
  });
  // Names and values already in use are only read once a field needs them.
  const locked = useLock(vaultId, path) !== undefined;
  const [suggesting, setSuggesting] = useState(false);
  const uses = usePropertyUses(vaultId, suggesting);

  if (!path) {
    return <p className="copper-empty">Select a note to edit frontmatter.</p>;
  }
  if (query.isError) {
    const message =
      query.error instanceof Error && query.error.message
        ? query.error.message
        : "The properties could not be read.";
    return (
      <div className="copper-empty" role="alert">
        <p>{message}</p>
        {message.startsWith("Invalid frontmatter") ? (
          <p>Fix the YAML in the note to edit properties.</p>
        ) : null}
      </div>
    );
  }
  if (!query.data) {
    return <p className="copper-empty">Loading properties…</p>;
  }

  const values = query.data.values;
  const HIDDEN = new Set(["title"]);
  const keys = [
    ...PRIORITY.filter((key) => key in values && !HIDDEN.has(key)),
    ...Object.keys(values).filter(
      (key) => !PRIORITY.includes(key) && !HIDDEN.has(key),
    ),
  ];

  function commit(key: string, value: unknown) {
    if (!query.data || !path) {
      return;
    }
    onInteraction?.();
    update.mutate({ note: path, values: { [key]: value } });
  }

  function addProperty() {
    const trigger = document.activeElement;
    requestName({
      title: "Add property",
      description: "Choose a property name for this note.",
      label: "Property name",
      submitLabel: "Add property",
      suggestions: async () =>
        propertyUses(
          await queryClient.fetchQuery({
            queryKey: [...vaultKeys.notes(vaultId ?? "", "records"), ""],
            queryFn: () => copper.search.records(vaultId ?? ""),
          }),
        )
          .filter(({ name }) => !(name in values))
          .map(({ name, count }) => ({ value: name, detail: notes(count) })),
      onReturnFocus: () => {
        if (trigger instanceof HTMLElement) trigger.focus();
      },
      onSubmit: async (key) => {
        if (!path) return;
        const latest = await copper.properties.read(vaultId ?? "", path);
        if (key in latest.values) throw new Error(`“${key}” already exists.`);
        onInteraction?.();
        await update.mutateAsync({ note: path, values: { [key]: "" } });
      },
    });
  }

  return (
    <div>
      {nameDialog}
      {update.error ? (
        <p role="alert">
          {update.error instanceof Error
            ? update.error.message
            : "The property could not be saved."}
        </p>
      ) : null}
      <fieldset
        disabled={update.isPending || locked}
        className="copper-property-fields"
        onFocus={() => setSuggesting(true)}
      >
        <dl>
          {keys.length === 0 ? (
            <p className="copper-empty">No frontmatter yet.</p>
          ) : (
            keys.map((key) => (
              <PropertyRow
                key={`${path}:${key}:${JSON.stringify(values[key])}`}
                name={key}
                value={values[key]}
                onChange={(value) => commit(key, value)}
                suggestions={
                  uses
                    .find((use) => use.name === key)
                    ?.values.map((use) => ({
                      value: use.value,
                      detail: notes(use.count),
                    })) ?? []
                }
              />
            ))
          )}
        </dl>
      </fieldset>
      <div className="copper-property-actions">
        <button
          type="button"
          className="copper-text-button"
          disabled={locked}
          onClick={addProperty}
        >
          Add property
        </button>
      </div>
    </div>
  );
}
