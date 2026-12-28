/** Paragraphs, links, property names and images for the browser preview. */

import { fileStem } from "@/lib/paths";
import { previewLocks } from "@/preview/preview-locks";
import {
  addEvent,
  type CalendarEvent,
  changeEvent,
  type EventDraft,
  eventsBetween,
  removeEvent,
} from "../../shared/calendar";
import { countWords } from "../../shared/count-words";
import {
  findTermLines,
  isExact,
  linePassage,
  searchExpression,
} from "../../shared/find-lines";
import type { LinkMap } from "../../shared/link-map";
import { createNoteResolver } from "../../shared/link-resolver";
import { lockAround } from "../../shared/locks";
import { noteParagraphs } from "../../shared/note-blocks";
import { wikiLinkParts } from "../../shared/note-links";
import { parseNoteQuery, textClauses } from "../../shared/note-query";
import type { PropertyRename } from "../../shared/property-names";
import {
  CLIP_NOTE,
  PDF_NOTE,
  READING_PROPERTY,
  type ReadingItem,
  readingState,
  siteOf,
} from "../../shared/reading-list";
import { tagPlaces } from "../../shared/tags";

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
    case "calendar_events": {
      const events = [...files]
        .filter(([path]) => path.endsWith(".ics"))
        .flatMap(([path, text]) =>
          eventsBetween(text, path, String(args.from), String(args.to)),
        );
      return {
        events,
        files: [...files.keys()].filter((path) => path.endsWith(".ics")),
        problems: [],
        notes: notes.flatMap(([path, contents]) => {
          const uid = /^event: "(.+)"$/m.exec(contents)?.[1];
          return uid ? [{ uid, path, title: titleOf(path, contents) }] : [];
        }),
      };
    }
    case "create_calendar_event": {
      const file = String(args.file ?? "Calendar/Events.ics");
      const uid = crypto.randomUUID();
      files.set(
        file,
        addEvent(files.get(file) ?? "", uid, args.event as EventDraft),
      );
      return { file, uid };
    }
    case "update_calendar_event": {
      const before = args.before as CalendarEvent;
      files.set(
        before.file,
        changeEvent(
          files.get(before.file) ?? "",
          before,
          args.event as EventDraft,
          args.only === true,
        ),
      );
      return null;
    }
    case "delete_calendar_event": {
      const file = String(args.path);
      files.set(
        file,
        removeEvent(
          files.get(file) ?? "",
          args as unknown as CalendarEvent,
          args.only === true,
        ),
      );
      return null;
    }
    case "import_calendar":
    case "export_site":
      return null;
    case "export_file":
      return "saved";
    case "has_other_settings":
      return true;
    case "check_vault":
      return {
        notes: notes.length,
        others: files.size - notes.length,
        findings: [
          {
            label: "Notes with links to notes that don’t exist yet",
            count: 1,
            paths: ["Data/writing.md"],
          },
        ],
        settings: [
          {
            name: "dailyFolder",
            label: "Folder for daily notes",
            value: "Journal/Days",
            shown: "Journal/Days",
          },
          { name: "vimKeys", label: "Vim keys", value: true, shown: "On" },
        ],
        favorites: ["Data/writing.md"],
      };
    case "note_opened":
    case "append_recording":
    case "end_recording":
      return null;
    case "start_recording":
      return `attachments/${String(args.name)}.webm`;
    case "export_calendars":
    case "export_settings":
    case "import_settings":
      return false;
    case "list_tags": {
      const counts = new Map<string, number>();
      for (const [, contents] of notes)
        for (const tag of new Set(tagPlaces(contents).map((item) => item.tag)))
          counts.set(tag, (counts.get(tag) ?? 0) + 1);
      return [...counts].map(([tag, count]) => ({ tag, count }));
    }
    case "load_vault_assistant":
      return {
        folders: ["Private"],
        readOnly: ["Projects"],
        tags: ["health"],
        styleNote: "",
      };
    case "save_vault_assistant":
      return args.rules;
    case "load_note_marks":
      return [
        {
          path: "Data/writing.md",
          marks: {
            passages: [
              {
                id: "demo",
                from: 17,
                quote: "Select some",
                instruction: "Say why this helps.",
              },
            ],
            cuts: [
              { id: "cut", text: "A sentence that may come back.", when: 0 },
            ],
          },
        },
      ];
    case "save_note_marks":
      return null;
    case "mcp_setup":
      return '{\n  "mcpServers": {\n    "copper": {\n      "command": "/usr/bin/copper",\n      "args": ["mcp"]\n    }\n  }\n}';
    case "load_synonyms":
    case "save_synonyms":
      return args.groups ?? [];
    case "reading_list":
      return [...files].flatMap(([path, contents]): ReadingItem[] => {
        if (!isNote(path) || path.startsWith("Archive/")) return [];
        const block = FRONTMATTER.exec(contents)?.[0] ?? "";
        const value = (name: string) =>
          new RegExp(`^${name}: "?([^"\\n]*)`, "m").exec(block)?.[1];
        const type = value("type");
        if (type !== PDF_NOTE && type !== CLIP_NOTE) return [];
        const item = {
          note: path,
          title: titleOf(path, contents),
          state: readingState(value(READING_PROPERTY)),
          mtimeNs: 0,
        };
        const source = value("source") ?? "";
        return type === PDF_NOTE
          ? [{ ...item, kind: "pdf", path: source, pages: 2 }]
          : [
              {
                ...item,
                kind: "page",
                path,
                site: siteOf(source),
                words: countWords(contents),
              },
            ];
      });
    case "search_passages": {
      const query = String(args.query);
      const options = {
        matchCase: args.matchCase === true,
        wholeWord: args.wholeWord === true,
        pattern: args.pattern === true,
      };
      const limit = args.path ? 1_000 : 20;
      const words = textClauses(parseNoteQuery(query))
        .filter(({ not }) => !not)
        .map(({ value }) => value);
      const find = (text: string) => {
        if (!isExact(options)) return findTermLines(text, words, limit);
        const expression = searchExpression(query, options);
        const matches = text.split("\n").flatMap((line, index) => {
          expression.lastIndex = 0;
          const match = expression.exec(line);
          return match?.[0]
            ? [
                {
                  line: index,
                  from: match.index,
                  to: match.index + match[0].length,
                },
              ]
            : [];
        });
        return { matches: matches.slice(0, limit), total: matches.length };
      };
      const pdfs = [...binary].flatMap(([path, bytes]) => {
        if (!path.endsWith(".pdf") || (args.path && args.path !== path))
          return [];
        // The sample writes its text plainly, one stream for each page.
        const passages = new TextDecoder("latin1")
          .decode(bytes)
          .split("endstream")
          .flatMap((page, index) => {
            const text = [...page.matchAll(/\((.*)\) Tj/g)]
              .map(([, line]) => line)
              .join("\n");
            const [first] = find(text).matches;
            return first
              ? [
                  {
                    page: index + 1,
                    ...linePassage(
                      text.split("\n")[first.line],
                      first.from,
                      first.to,
                    ),
                  },
                ]
              : [];
          });
        const title = fileStem(path);
        return passages.length || find(title).total
          ? [
              {
                path,
                title,
                kind: "pdf",
                snippet: "",
                tags: [],
                mtimeNs: Date.now() * 1_000_000,
                total: passages.length,
                passages,
              },
            ]
          : [];
      });
      const texts = [...files].flatMap(([path, contents]) => {
        const board = path.endsWith(".canvas");
        if (args.path && path !== args.path) return [];
        if (!board && !isNote(path)) return [];
        const cards = board
          ? (JSON.parse(contents).nodes as { id: string; text?: string }[])
              .filter(({ text }) => text)
              .map(({ id, text = "" }) => ({
                id,
                text: text.replace(/\s+/g, " "),
              }))
          : [];
        const text = board
          ? cards.map((card) => card.text).join("\n")
          : contents.replace(FRONTMATTER, (block) =>
              block.replace(/[^\n]/g, ""),
            );
        const { matches, total } = find(text);
        if (!total) return [];
        const lines = text.split("\n");
        return [
          {
            path,
            title: titleOf(path, board ? "" : contents),
            kind: board ? "board" : "note",
            snippet: "",
            tags: [],
            mtimeNs: Date.now() * 1_000_000,
            total,
            passages: matches.map(({ line, from, to }) => ({
              ...linePassage(lines[line], from, to),
              ...(board
                ? { item: cards[line].id, heading: "Card" }
                : {
                    line: line + 1,
                    heading: lines
                      .slice(0, line)
                      .reverse()
                      .find((item) => /^##+ /.test(item))
                      ?.replace(/^#+ /, ""),
                  }),
            })),
          },
        ];
      });
      return { hits: [...texts, ...pdfs], leftOut: false };
    }
    case "rename_property": {
      const from = String(args.from);
      const to = String(args.to);
      const result: PropertyRename = {
        changed: [],
        taken: [],
        failed: [],
        locked: [],
      };
      const before = new Map<string, string>();
      const has = (block: string, name: string) =>
        block.split("\n").some((line) => line.startsWith(`${name}:`));
      for (const [path, contents] of notes) {
        const block = FRONTMATTER.exec(contents)?.[0] ?? "";
        if (!has(block, from)) continue;
        if (lockAround(path, previewLocks())) {
          result.locked.push(path);
          continue;
        }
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
        locked: [],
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
