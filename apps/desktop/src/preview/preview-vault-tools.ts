/** Paragraphs, links, property names and images for the browser preview. */

import type { LinkMap } from "../../shared/link-map";
import { createNoteResolver } from "../../shared/link-resolver";
import { noteParagraphs } from "../../shared/note-blocks";
import { wikiLinkParts } from "../../shared/note-links";
import type { PropertyRename } from "../../shared/property-names";

export const PREVIEW_TOOL_UNHANDLED = Symbol("unhandled");

const isNote = (path: string) =>
  path.endsWith(".md") && !/^(\.copper|Archive)\//.test(path);
const titleOf = (path: string, contents: string) =>
  /^#\s+(.+)$/m.exec(contents)?.[1] ??
  path
    .split("/")
    .at(-1)
    ?.replace(/\.\w+$/, "") ??
  path;
const FRONTMATTER = /^---\n[\s\S]*?\n---\n?/;

let undo: { token: string; before: Map<string, string> } | undefined;

export function dispatchPreviewTool(
  cmd: string,
  args: Record<string, unknown>,
  files: Map<string, string>,
  binary: Map<string, Uint8Array>,
): unknown {
  const notes = [...files].filter(([path]) => isNote(path));
  switch (cmd) {
    case "suggest_paragraphs": {
      const words = String(args.query).toLowerCase().split(/\s+/);
      return notes
        .sort(([a], [b]) => Number(b === args.path) - Number(a === args.path))
        .flatMap(([path, contents]) =>
          noteParagraphs(contents.replace(FRONTMATTER, "")).map((item) => ({
            ...item,
            path,
            title: titleOf(path, contents),
            link: path === args.path ? "" : titleOf(path, contents),
          })),
        )
        .filter(({ text }) =>
          words.every((word) => text.toLowerCase().includes(word)),
        )
        .slice(0, 12);
    }
    case "link_map": {
      const shown = [...files].filter(
        ([path]) => isNote(path) || path.endsWith(".canvas"),
      );
      const nodes: LinkMap["nodes"] = shown.map(([path, contents]) => ({
        path,
        title: titleOf(path, path.endsWith(".md") ? contents : ""),
        kind: path.endsWith(".md") ? "note" : "board",
      }));
      const places = new Map(nodes.map(({ path }, index) => [path, index]));
      const resolve = createNoteResolver(nodes);
      const links = new Map<string, [number, number]>();
      shown.forEach(([path, contents], from) => {
        const targets = path.endsWith(".canvas")
          ? [...contents.matchAll(/"file": "([^"]+)"/g)].map(([, file]) => file)
          : [...contents.matchAll(/\[\[([^[\]]+)\]\]/g)].map(([, inner]) =>
              resolve(wikiLinkParts(inner).note),
            );
        for (const target of targets) {
          const to = places.get(target ?? "");
          if (to === undefined || to === from) continue;
          const pair: [number, number] = [
            Math.min(from, to),
            Math.max(from, to),
          ];
          links.set(pair.join(), pair);
        }
      });
      return { nodes, links: [...links.values()] } satisfies LinkMap;
    }
    case "rename_property": {
      const from = String(args.from);
      const to = String(args.to);
      const result: PropertyRename = { changed: [], taken: [], failed: [] };
      const before = new Map<string, string>();
      const has = (block: string, name: string) =>
        block.split("\n").some((line) => line.startsWith(`${name}:`));
      for (const [path, contents] of notes) {
        const block = FRONTMATTER.exec(contents)?.[0] ?? "";
        if (!has(block, from)) continue;
        if (has(block, to)) {
          result.taken.push(path);
          continue;
        }
        before.set(path, contents);
        files.set(path, contents.replace(`\n${from}:`, `\n${to}:`));
        result.changed.push(path);
      }
      if (before.size) {
        undo = { token: crypto.randomUUID(), before };
        result.undo = undo.token;
      }
      return result;
    }
    case "undo_property_rename": {
      if (!undo || undo.token !== args.token)
        throw new Error("Undo expired. No notes were changed.");
      const { before } = undo;
      undo = undefined;
      for (const [path, contents] of before) files.set(path, contents);
      return {
        changed: [...before.keys()],
        taken: [],
        failed: [],
      } satisfies PropertyRename;
    }
    case "unused_images": {
      const text = [...files.values()].join("\n");
      return [...binary]
        .filter(
          ([path]) =>
            /\.(png|jpe?g|gif|webp|svg)$/.test(path) &&
            !text.includes(path.split("/").at(-1) ?? path),
        )
        .map(([path, bytes]) => ({ path, size: bytes.length }));
    }
    case "trash_unused_images": {
      const trashed = args.paths as string[];
      for (const path of trashed) binary.delete(path);
      return { trashed, kept: [] };
    }
    default:
      return PREVIEW_TOOL_UNHANDLED;
  }
}
