import fs from "node:fs";
import path from "node:path";
import ignore from "ignore";
import { fileExtension } from "../../../shared/file-kinds";
import { ARCHIVE_DIR, SKIP_DIR_NAMES } from "../constants";
import { classifyFile, type FileKind } from "./classification";

export interface FileTreeNode {
  name: string;
  path: string;
  kind: string;
  fileKind?: FileKind;
  typeLabel?: string;
  /** Modification time for PDFs, boards and sketches, listed with notes. */
  mtimeNs?: number;
  children?: FileTreeNode[];
}

function shouldSkip(name: string): boolean {
  return name.startsWith(".") || SKIP_DIR_NAMES.has(name);
}

export interface TreeOptions {
  /** Also lists files that only another app can open. */
  everyFile?: boolean;
  /** Leaves out what the `.gitignore` files of the Vault name. */
  gitignore?: boolean;
}

/** Says whether a Vault path is left out. Folders end with a slash. */
type Ignored = (relative: string) => boolean;

/** The rules of a folder, on top of the rules of the folders above it. */
function ignoredIn(dir: string, relative: string, above: Ignored): Ignored {
  let rules: string;
  try {
    rules = fs.readFileSync(path.join(dir, ".gitignore"), "utf8");
  } catch {
    return above;
  }
  const own = ignore().add(rules);
  const start = relative ? relative.length + 1 : 0;
  return (child) => {
    const { ignored, unignored } = own.test(child.slice(start));
    return ignored || (!unignored && above(child));
  };
}

export function scanTree(
  root: string,
  options: TreeOptions = {},
): FileTreeNode {
  const name = path.basename(root) || "Vault";
  return {
    name,
    path: "",
    kind: "directory",
    children: scanChildren(root, "", options, () => false),
  };
}

function scanChildren(
  dir: string,
  relative: string,
  options: TreeOptions,
  above: Ignored,
): FileTreeNode[] {
  const ignored = options.gitignore ? ignoredIn(dir, relative, above) : above;
  const folders: FileTreeNode[] = [];
  const files: FileTreeNode[] = [];
  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  for (const entry of entries) {
    const name = entry.name;
    if (shouldSkip(name) || (relative === "" && name === ARCHIVE_DIR)) {
      continue;
    }
    const childRel = relative ? `${relative}/${name}` : name;
    if (ignored(entry.isDirectory() ? `${childRel}/` : childRel)) continue;
    const absolute = path.join(dir, name);
    if (entry.isDirectory()) {
      folders.push({
        name,
        path: childRel,
        kind: "directory",
        children: scanChildren(absolute, childRel, options, ignored),
      });
    } else if (entry.isFile()) {
      const classification =
        classifyFile(absolute) ??
        (options.everyFile
          ? {
              kind: "other" as const,
              typeLabel: fileExtension(name).toUpperCase(),
            }
          : undefined);
      if (classification) {
        files.push({
          name,
          path: childRel,
          kind: "file",
          fileKind: classification.kind,
          typeLabel: classification.typeLabel,
          ...(["pdf", "canvas", "sketch"].includes(classification.kind)
            ? {
                mtimeNs: Number(
                  fs.statSync(absolute, { bigint: true }).mtimeNs,
                ),
              }
            : {}),
        });
      }
    }
  }
  return [...folders, ...files];
}
