import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { diagramBoard, parseDiagram } from "../../../shared/diagram";
import { noteFileName } from "../../../shared/note-file-name";
import { isDay } from "../../../shared/note-todos";
import { captureNote, namesIn, newFileFolder } from "../capture-note";
import { CopperError, toCopperError } from "../errors";
import { createFile, readFile } from "../files/service";
import { indexPathFor, isIndexBusy, isIndexReady } from "../index/db";
import { indexVault } from "../index/indexer";
import { createJournalEntry } from "../journal/service";
import { normalizeRelative } from "../path";
import { searchNotes } from "../search";
import { loadSettings } from "../settings";
import { readSynonyms } from "../synonyms";
import type { IssuePriority } from "../tasks/constants";
import { ISSUE_PRIORITIES } from "../tasks/constants";
import { listProjects } from "../tasks/project-service";
import { createIssue } from "../tasks/service";
import { planTaskMoves } from "../tasks/storage-plan";
import { type VaultInfo, VaultManager } from "../vaults";
import { runOnce } from "./receipts";

const HELP = `Copper command line

  copper vaults                     List the Vaults you opened in Copper
  copper search <words>             Find notes
  copper read <path>                Print a file of the Vault
  copper note [text]                Add a note
  copper issue <title>              Add an issue
  copper journal [text]             Add a Journal entry
  copper board --title <name>       Add a board from boxes and arrows as JSON

Text can also come from another program: git log -5 | copper note --title Log

  copper open <path>                Open a file in Copper
           --heading <heading>
  copper export <path…>             Export a note, a folder or several notes
           -f, --format <pdf, html, docx, epub or site>  -o, --output <file>
           --style <page, manuscript or book>  --contents  --force

  copper mcp                        Let another AI app read notes (see Settings, Assistant)

For every command
  --vault <name, path or id>        Default: the Vault you used last
  --json                            Print one JSON object
For commands that add something
  --key <key>                       Run it again safely: the same key adds nothing new

search   --limit <1-50>
note     --title <title>  --folder <folder>
issue    --body <text, or - for input>  --priority <urgent, high, medium or low>
         --due <2026-12-31>  --label <label>, more than once  --project <name or id>
board    --folder <folder>
         {"nodes": [{"id": "a", "text": "Idea", "shape": "ellipse"}, {"id": "b", "text": "Plan"}],
          "edges": [{"from": "a", "to": "b", "label": "then"}]}

Without one of these commands, copper opens the app, a Markdown file or, with
--capture, the capture window.
`;

const text = { type: "string" } as const;
const COMMON = {
  vault: text,
  json: { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;
const ADDING = { ...COMMON, key: text } as const;
const OPTIONS = {
  help: COMMON,
  version: COMMON,
  vaults: COMMON,
  read: COMMON,
  search: { ...COMMON, limit: text },
  note: { ...ADDING, title: text, folder: text },
  issue: {
    ...ADDING,
    body: text,
    priority: text,
    due: text,
    project: text,
    label: { type: "string", multiple: true },
  },
  journal: ADDING,
  board: { ...ADDING, title: text, folder: text },
} as const;
type Command = keyof typeof OPTIONS;

export interface CommandLine {
  /** Copper's own folder, with settings, recent Vaults and indexes. */
  dataDir: string;
  version: string;
  /** Text from another program, or null in a plain terminal. */
  input: () => string | null;
  print: (text: string) => void;
  printError: (text: string) => void;
}

/** Whether Copper was started for a command instead of a window. */
export const isCommand = (args: readonly string[]): boolean =>
  Object.hasOwn(OPTIONS, args[0] ?? "");

const usage = (message: string) => new CopperError("usage", message);

export function pickVault(recent: VaultInfo[], wanted?: string): VaultInfo {
  if (wanted === undefined) {
    if (recent[0]) return recent[0];
    throw CopperError.notFound("Open a Vault in Copper first");
  }
  let folder = "";
  try {
    folder = fs.realpathSync(wanted);
  } catch {
    // A name or an id.
  }
  const exact = recent.find(
    ({ id, path: at }) => id === wanted || at === folder,
  );
  if (exact) return exact;
  const named = recent.filter(
    ({ name }) => name.toLowerCase() === wanted.toLowerCase(),
  );
  if (named.length === 1) return named[0];
  throw named.length
    ? CopperError.invalid(
        `More than one Vault is called ${wanted}. Use its path`,
      )
    : CopperError.notFound(
        `No Vault that you opened in Copper is called ${wanted}`,
      );
}

function readDiagram(source: string) {
  try {
    return parseDiagram(source);
  } catch (error) {
    throw CopperError.invalid((error as Error).message);
  }
}

/** Brings the index up to date, or uses it as it is while Copper writes. */
function refresh(db: string, root: string) {
  try {
    indexVault(db, root);
  } catch (error) {
    if (!isIndexBusy(error) || !isIndexReady(db)) throw error;
  }
}

/** Runs one command and returns the exit code: 0 done, 1 failed, 2 misused. */
export function runCommand(args: readonly string[], io: CommandLine): number {
  const command = args[0] as Command;
  // Known before the options are read, so mistakes in them are JSON too.
  const json = args.includes("--json");
  const answer = (data: Record<string, unknown>, plain: string) => {
    io.print(json ? `${JSON.stringify({ ok: true, ...data })}\n` : plain);
    return 0;
  };
  try {
    return execute();
  } catch (error) {
    const wrong = (error as { code?: string }).code ?? "";
    const { code, message } = wrong.startsWith("ERR_PARSE_ARGS")
      ? usage((error as Error).message)
      : toCopperError(error);
    if (json)
      io.print(`${JSON.stringify({ ok: false, error: { code, message } })}\n`);
    else
      io.printError(
        `${message}\n${code === "usage" ? "Run `copper help` for the commands.\n" : ""}`,
      );
    return code === "usage" ? 2 : 1;
  }

  function execute(): number {
    const { values, positionals } = parseArgs({
      args: args.slice(1),
      options: OPTIONS[command],
      allowPositionals: true,
      strict: true,
    });
    const option = (name: string) =>
      (values as Record<string, unknown>)[name] as string | undefined;
    if (command === "help" || values.help) {
      io.print(HELP);
      return 0;
    }
    if (command === "version")
      return answer({ version: io.version }, `${io.version}\n`);
    const recent = new VaultManager(io.dataDir).listRecent();
    if (command === "vaults")
      return answer(
        { vaults: recent },
        recent.map(({ name, path: at }) => `${name}\t${at}\n`).join(""),
      );

    const vault = pickVault(recent, option("vault"));
    const root = vault.path;
    const db = indexPathFor(io.dataDir, vault.id);
    const settings = loadSettings(io.dataDir);
    const written = () => {
      if (positionals.length > 1)
        throw usage("Put the text in quotes, so that it is one argument");
      const value = positionals[0] ?? io.input();
      if (!value?.trim()) throw usage("There is no text to save");
      return value;
    };

    if (command === "read") {
      if (positionals.length !== 1) throw usage("Name one file of the Vault");
      const [contents, { hash }] = readFile(root, positionals[0]);
      return answer(
        { vault, path: normalizeRelative(positionals[0]), hash, contents },
        contents,
      );
    }

    // Opening the Vault in Copper moves old task files. That is not for here.
    if (planTaskMoves(root).moves.length)
      throw CopperError.invalid("Open this Vault in Copper once first");

    if (command === "search") {
      const query = positionals.join(" ").trim();
      const limit = Number(option("limit") ?? 20);
      if (!query) throw usage("Say what to search for");
      if (!Number.isInteger(limit) || limit < 1 || limit > 50)
        throw usage("The limit is a number from 1 to 50");
      refresh(db, root);
      const results = searchNotes(db, query, {
        hidden: settings.hiddenFolders,
        synonyms: readSynonyms(root),
      })
        .slice(0, limit)
        .map(({ path: at, title, snippet, tags }) => ({
          path: at,
          title,
          snippet: snippet.replace(/\s+/g, " ").trim(),
          tags,
        }));
      return answer(
        { vault, results },
        results
          .map(({ path: at, snippet }) =>
            snippet ? `${at}\n    ${snippet}\n` : `${at}\n`,
          )
          .join(""),
      );
    }

    const add = <T extends { path: string }>(
      request: Record<string, unknown>,
      work: () => T,
      plain: (result: T) => string = ({ path: at }) => at,
    ) => {
      const { result, repeated } = runOnce(
        io.dataDir,
        option("key"),
        { command, vault: vault.id, ...request },
        work,
      );
      return answer({ vault, ...result, repeated }, `${plain(result)}\n`);
    };

    switch (command) {
      case "note": {
        const title = option("title")?.trim();
        const body =
          title && !positionals.length ? (io.input() ?? "") : written();
        const folder = option("folder");
        return add({ title, folder, body }, () => ({
          path: captureNote(root, db, body, { title, folder }),
        }));
      }
      case "issue": {
        if (positionals.length !== 1 || !positionals[0].trim())
          throw usage("Give the issue one title, in quotes");
        const [title] = positionals;
        const { priority, due, project } = {
          priority: option("priority"),
          due: option("due"),
          project: option("project"),
        };
        const labels = (values as { label?: string[] }).label ?? [];
        const body =
          option("body") === "-" ? (io.input() ?? "") : option("body");
        if (
          priority &&
          !(ISSUE_PRIORITIES as readonly string[]).includes(priority)
        )
          throw usage(`The priority is one of ${ISSUE_PRIORITIES.join(", ")}`);
        if (due && !isDay(due))
          throw usage("The due date looks like 2026-12-31");
        return add(
          { title, body, priority, due, labels, project },
          () => {
            refresh(db, root);
            const match = project
              ? listProjects(db).find(
                  (item) =>
                    !item.archived &&
                    (item.id === project ||
                      item.title.toLowerCase() === project.toLowerCase()),
                )
              : undefined;
            if (project && !match)
              throw CopperError.notFound(`There is no project ${project}`);
            const issue = createIssue(
              root,
              db,
              {
                title,
                labels,
                ...(body ? { body } : {}),
                ...(due ? { due } : {}),
                ...(priority ? { priority: priority as IssuePriority } : {}),
                ...(match ? { project: match.id } : {}),
              },
              settings.issueIdPrefix,
            );
            return { id: issue.id, title: issue.title, path: issue.path };
          },
          ({ id, path: at }) => `${id}\t${at}`,
        );
      }
      case "journal": {
        const body = written();
        return add({ body }, () => {
          const entry = createJournalEntry(root, db, body);
          return { path: entry.path, id: entry.id };
        });
      }
      default: {
        const title = option("title")?.trim();
        if (!title) throw usage("Give the board a --title");
        const source = written();
        const folder = option("folder");
        return add({ title, folder, source }, () => {
          const board = diagramBoard(readDiagram(source), () =>
            randomBytes(8).toString("hex"),
          );
          const inside = newFileFolder(folder ?? "");
          const taken = [...namesIn(root, inside)]
            .filter((name) => /\.canvas$/i.test(name))
            .map((name) => name.replace(/\.canvas$/i, ".md"));
          const name = noteFileName(title, new Set(taken), "Board");
          return {
            path: createFile(
              root,
              path.posix.join(inside, name.replace(/\.md$/, ".canvas")),
              board,
            ),
          };
        });
      }
    }
  }
}
