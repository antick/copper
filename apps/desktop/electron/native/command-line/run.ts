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
import { type AgentIssueInput, agentIssues } from "../tasks/agent-issues";
import { ISSUE_PRIORITIES } from "../tasks/constants";
import { planTaskMoves } from "../tasks/storage-plan";
import { type VaultInfo, VaultManager } from "../vaults";
import { runOnce } from "./receipts";

const HELP = `Copper command line

  copper vaults                     List the Vaults you opened in Copper
  copper search <words>             Find notes
  copper read <path>                Print a file of the Vault
  copper note [text]                Add a note
  copper issue <title>              Add an issue
  copper issues                     List open issues
  copper issue show <id>            Print an issue with its comments
  copper issue update <id>          Change an issue
  copper issue claim <id>           Take an issue, so that no other program does
  copper issue release <id>         Give it back
  copper issue comment <id> <text>  Add a comment
  copper issue ask <id> <question>  Ask the user. The answer is a comment
  copper issue hand-over <id> <text>  Let the user check finished work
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
For commands that add or change something
  --key <key>                       Run it again safely: the same key does nothing new

search   --limit <1-50>
note     --title <title>  --folder <folder>
issue    --body <text, or - for input>  --priority <urgent, high, medium or low>
         --due <2026-12-31>  --label <label>, more than once  --project <name or id>
         --plan <2026-12-30>  --repeat <every 2 weeks>  --estimate <minutes>
         --parent <id>  --blocked-by <id>, more than once
         For update also --title and --status. Empty text takes a value out
         For ask also --option <answer>, more than once
issues   --ready  --status <status>  --project <name or id>  --label <label>  --limit <1-200>
         --as <name> says which program works. COPPER_AGENT can hold it too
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
    title: text,
    status: text,
    plan: text,
    repeat: text,
    estimate: text,
    parent: text,
    "blocked-by": { type: "string", multiple: true },
    option: { type: "string", multiple: true },
    as: text,
  },
  issues: {
    ...COMMON,
    ready: { type: "boolean" },
    status: text,
    project: text,
    label: text,
    limit: text,
    as: text,
  },
  journal: ADDING,
  board: { ...ADDING, title: text, folder: text },
} as const;
type Command = keyof typeof OPTIONS;

const ISSUE_VERBS = [
  "show",
  "update",
  "claim",
  "release",
  "comment",
  "ask",
  "hand-over",
] as const;
type IssueVerb = (typeof ISSUE_VERBS)[number];
const ISSUE_FIELDS = [
  "body",
  "priority",
  "due",
  "project",
  "label",
  "plan",
  "repeat",
  "estimate",
  "parent",
  "blocked-by",
];
/** What each use of `copper issue` takes, so that nothing is dropped. */
const ISSUE_OPTIONS: Record<IssueVerb | "add", readonly string[]> = {
  add: ["key", ...ISSUE_FIELDS],
  show: [],
  update: ["key", "title", "status", ...ISSUE_FIELDS],
  claim: ["key"],
  release: ["key"],
  comment: ["key"],
  ask: ["key", "option"],
  "hand-over": ["key"],
};
const isIssueVerb = (word: string): word is IssueVerb =>
  (ISSUE_VERBS as readonly string[]).includes(word);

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

    const by =
      option("as")?.trim() ||
      process.env.COPPER_AGENT?.trim() ||
      "Command line";
    const agent = () =>
      agentIssues({
        root,
        db,
        by,
        issueIdPrefix: settings.issueIdPrefix,
      });
    const many = (name: string) =>
      (values as Record<string, unknown>)[name] as string[] | undefined;

    /** The text of an issue. A dash stands for text from another program. */
    const issueBody = () => {
      if (option("body") !== "-") return option("body");
      const text = io.input();
      if (text === null) throw usage("There is no input for --body -");
      return text;
    };

    function issueFields(): AgentIssueInput {
      const estimate = option("estimate");
      if (estimate && !/^\d+$/.test(estimate))
        throw usage("The estimate is a number of minutes");
      return Object.fromEntries(
        Object.entries({
          priority: option("priority"),
          due: option("due"),
          planned: option("plan"),
          project: option("project"),
          labels: many("label"),
          repeat: option("repeat"),
          estimate: estimate === undefined ? undefined : Number(estimate),
          parent: option("parent"),
          blockedBy: many("blocked-by")?.filter(Boolean),
        }).filter(([, value]) => value !== undefined),
      );
    }

    function checkIssueOptions(use: IssueVerb | "add") {
      const known = [...Object.keys(COMMON), "as", ...ISSUE_OPTIONS[use]];
      const other = Object.keys(values).find((name) => !known.includes(name));
      if (other)
        throw usage(
          `copper issue ${use === "add" ? "<title>" : use} has no --${other}`,
        );
    }

    function workOnIssue(verb: IssueVerb, [id, ...rest]: string[]): number {
      checkIssueOptions(verb);
      refresh(db, root);
      const issues = agent();
      if (rest.length > 1)
        throw usage("Put the text in quotes, so that it is one argument");
      if (rest.length && ["show", "claim", "release", "update"].includes(verb))
        throw usage(
          `“issue ${verb}” takes one issue, and not “${rest[0]}”${verb === "update" ? ". Use --title for a new title" : ""}`,
        );
      if (verb === "show") {
        const issue = issues.read(id);
        return answer(
          { vault, issue },
          `${issue.body.trimEnd()}\n${issue.comments
            .map(({ by, body }) => `\n--- ${by}\n${body}\n`)
            .join("")}`,
        );
      }
      const said = () => {
        const words = rest[0] ?? io.input();
        if (!words?.trim()) throw usage("There is no text");
        return words;
      };
      // The text is read first, so that a key knows it.
      const plan = (): [done: string, work: () => unknown, said?: unknown] => {
        switch (verb) {
          case "claim":
            return ["Claimed", () => issues.claim(id)];
          case "release":
            return ["Released", () => issues.release(id)];
          case "comment": {
            const text = said();
            return ["Comment added", () => issues.comment(id, text), text];
          }
          case "ask": {
            const text = said();
            const options = many("option");
            return [
              "Waiting for the user",
              () => issues.ask(id, text, options),
              { text, options },
            ];
          }
          case "hand-over": {
            const text = said();
            return [
              "Waiting for the user to check it",
              () => issues.handOver(id, text),
              text,
            ];
          }
          case "update": {
            const [title, status] = ["title", "status"].map(option);
            const body = issueBody();
            const input = {
              ...issueFields(),
              ...(title === undefined ? {} : { title }),
              ...(status === undefined ? {} : { status }),
              ...(body === undefined ? {} : { body }),
            };
            return ["Changed", () => issues.update(id, input), input];
          }
          default:
            throw usage(`Copper does not know ${verb}`);
        }
      };
      const [done, work, request] = plan();
      const { result, repeated } = runOnce(
        io.dataDir,
        option("key"),
        { command, vault: vault.id, verb, id, by, request },
        () => {
          work();
          const {
            body: _body,
            comments: _comments,
            ...issue
          } = issues.read(id);
          return { issue };
        },
      );
      return answer(
        { vault, ...result, repeated },
        `${done}\t${result.issue.id}\n`,
      );
    }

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
      case "issues": {
        const limit = Number(option("limit") ?? 50);
        if (!Number.isInteger(limit) || limit < 1 || limit > 200)
          throw usage("The limit is a number from 1 to 200");
        if (positionals.length) throw usage("This command takes no text");
        refresh(db, root);
        const issues = agent().list({
          ready: (values as { ready?: boolean }).ready === true,
          status: option("status"),
          project: option("project"),
          label: option("label"),
          limit,
        });
        return answer(
          { vault, issues },
          issues
            .map(
              ({ id, title, priority, due, claimed_by: who }) =>
                `${[id, title, priority, due ? `due ${due}` : "", who ? `claimed by ${who}` : ""].join("\t").trimEnd()}\n`,
            )
            .join(""),
        );
      }
      case "issue": {
        if (positionals.length > 1 && isIssueVerb(positionals[0]))
          return workOnIssue(positionals[0], positionals.slice(1));
        if (positionals.length !== 1 || !positionals[0].trim())
          throw usage("Give the issue one title, in quotes");
        checkIssueOptions("add");
        const [title] = positionals;
        const fields = issueFields();
        const { priority, due } = fields;
        const body = issueBody();
        if (
          priority &&
          !(ISSUE_PRIORITIES as readonly string[]).includes(priority)
        )
          throw usage(`The priority is one of ${ISSUE_PRIORITIES.join(", ")}`);
        if (due && !isDay(due))
          throw usage("The due date looks like 2026-12-31");
        return add(
          { title, body, ...fields },
          () => {
            refresh(db, root);
            const issue = agent().create({
              ...fields,
              title,
              ...(body ? { body } : {}),
            });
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
