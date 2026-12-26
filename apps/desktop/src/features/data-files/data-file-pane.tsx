import { type ReactNode, useState } from "react";
import { CsvTable } from "@/features/data-files/csv-table";
import { DataTree } from "@/features/data-files/data-tree";
import { fileExtension } from "../../../shared/file-kinds";
import "./data-files.css";

const VIEWS: Record<string, { name: string; first: boolean }> = {
  csv: { name: "Table", first: true },
  tsv: { name: "Table", first: true },
  json: { name: "Tree", first: false },
  jsonc: { name: "Tree", first: false },
  yaml: { name: "Tree", first: false },
  yml: { name: "Tree", first: false },
};

export const hasDataView = (path: string) => fileExtension(path) in VIEWS;

const storageKey = (extension: string) => `copper:file-view:${extension}`;

/** A data file as a table or tree, with its text one click away. */
export function DataFilePane({
  vaultId,
  path,
  editor,
}: {
  vaultId: string;
  path: string;
  /** The text editor of the file. */
  editor: ReactNode;
}) {
  const extension = fileExtension(path);
  const { name, first } = VIEWS[extension];
  const [drawn, setDrawn] = useState(() => {
    const saved = localStorage.getItem(storageKey(extension));
    return saved ? saved === "view" : first;
  });
  function choose(view: boolean) {
    localStorage.setItem(storageKey(extension), view ? "view" : "text");
    setDrawn(view);
  }
  return (
    <div className="copper-data-file">
      <fieldset className="copper-file-view-switch">
        <legend className="sr-only">Show this file as</legend>
        {[true, false].map((view) => (
          <button
            key={String(view)}
            type="button"
            aria-pressed={drawn === view}
            onClick={() => choose(view)}
          >
            {view ? name : "Text"}
          </button>
        ))}
      </fieldset>
      {!drawn ? (
        editor
      ) : name === "Table" ? (
        <CsvTable vaultId={vaultId} path={path} />
      ) : (
        <DataTree vaultId={vaultId} path={path} />
      )}
    </div>
  );
}
