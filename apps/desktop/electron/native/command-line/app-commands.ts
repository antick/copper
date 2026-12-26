/** Commands that need the window system: opening and exporting notes. */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { writeAppLink } from "../../../shared/app-link";
import type { ExportJob } from "../../../shared/export-job";
import { CopperError } from "../errors";
import { normalizeRelative, resolveInVault, toPosix } from "../path";
import { type VaultInfo, VaultManager } from "../vaults";
import { type CommandLine, pickVault } from "./run";

const text = { type: "string" } as const;
const FORMATS = ["pdf", "html", "docx", "epub", "site"] as const;
const LOOKS = ["page", "manuscript", "book"] as const;
const isNote = (name: string) => /\.(md|markdown)$/i.test(name);
const stem = (name: string) =>
  (name.split("/").at(-1) ?? name).replace(/\.(md|markdown)$/i, "");

export type AppCommand =
  | { kind: "open"; link: string }
  | { kind: "export"; vault: VaultInfo; job: ExportJob; output: string };

const usage = (message: string) => new CopperError("usage", message);

/** The place in the Vault that a path means, seen from the Vault or from here. */
function placeOf(root: string, cwd: string, given: string): string {
  const here = path.resolve(cwd, given);
  const real = fs.existsSync(here) ? fs.realpathSync(here) : "";
  if (real.startsWith(root + path.sep))
    return toPosix(path.relative(root, real));
  const inside = normalizeRelative(given);
  if (!fs.existsSync(resolveInVault(root, inside)))
    throw CopperError.notFound(`${given} is not in this Vault`);
  return toPosix(inside);
}

function notesIn(root: string, folder: string): string[] {
  return fs
    .readdirSync(path.join(root, folder), {
      withFileTypes: true,
      recursive: true,
    })
    .filter((entry) => entry.isFile() && isNote(entry.name))
    .map((entry) =>
      toPosix(path.relative(root, path.join(entry.parentPath, entry.name))),
    )
    .filter((at) => !at.split("/").some((part) => part.startsWith(".")))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** Reads `copper open` and `copper export`, or null for anything else. */
export function readAppCommand(
  args: readonly string[],
  io: Pick<CommandLine, "dataDir">,
  cwd: string,
): AppCommand | null {
  const [command, ...rest] = args;
  if (command !== "open" && command !== "export") return null;
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    strict: true,
    options:
      command === "open"
        ? { vault: text, heading: text }
        : {
            vault: text,
            format: { ...text, short: "f" },
            output: { ...text, short: "o" },
            style: text,
            contents: { type: "boolean" },
            force: { type: "boolean" },
          },
  }) as { values: Record<string, string | undefined>; positionals: string[] };
  if (!positionals.length) throw usage("Name a file or folder of the Vault");
  const recent = new VaultManager(io.dataDir).listRecent();
  const here = fs.realpathSync(cwd);
  // Inside a Vault, that Vault is meant.
  const vault =
    values.vault === undefined
      ? (recent.find(
          ({ path: root }) => here === root || here.startsWith(root + path.sep),
        ) ?? pickVault(recent))
      : pickVault(recent, values.vault);
  const places = positionals.map((given) => placeOf(vault.path, here, given));
  const [first = ""] = places;
  if (command === "open") {
    if (places.length > 1) throw usage("Open one file at a time");
    return {
      kind: "open",
      link: writeAppLink({
        kind: "open",
        vault: vault.id,
        path: first,
        ...(values.heading ? { heading: values.heading } : {}),
      }),
    };
  }
  const extension = path.extname(values.output ?? "").slice(1);
  const format = values.format ?? (extension || "pdf");
  if (!(FORMATS as readonly string[]).includes(format))
    throw usage(`The format is one of ${FORMATS.join(", ")}`);
  const look = values.style ?? "page";
  if (!(LOOKS as readonly string[]).includes(look))
    throw usage(`The style is one of ${LOOKS.join(", ")}`);
  const folder = fs.statSync(path.join(vault.path, first)).isDirectory();
  const paths = [
    ...new Set(
      places.flatMap((place) =>
        fs.statSync(path.join(vault.path, place)).isDirectory()
          ? notesIn(vault.path, place)
          : [place],
      ),
    ),
  ];
  if (!paths.length) throw CopperError.notFound("There are no notes there");
  const other = paths.find((place) => !isNote(place));
  if (other) throw CopperError.invalid(`${other} is not a Markdown note`);
  const title = first ? stem(first) : vault.name;
  const output = path.resolve(
    here,
    values.output ?? (format === "site" ? title : `${title}.${format}`),
  );
  if (fs.existsSync(output) && (!values.force || format === "site"))
    throw CopperError.invalid(
      `${output} is there already.${format === "site" ? "" : " Use --force to replace it"}`,
    );
  if (!fs.existsSync(path.dirname(output)))
    throw CopperError.notFound(`${path.dirname(output)} is not a folder`);
  return {
    kind: "export",
    vault,
    output,
    job: {
      vaultId: vault.id,
      title,
      format: format as ExportJob["format"],
      look: look as ExportJob["look"],
      contents: Boolean(values.contents),
      collection: folder || paths.length > 1,
      parts: paths.map((at) => ({
        path: at,
        label:
          folder && positionals.length === 1
            ? at.slice(first ? first.length + 1 : 0).replace(/\.\w+$/, "")
            : stem(at),
      })),
    },
  };
}
