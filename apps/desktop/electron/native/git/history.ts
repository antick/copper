import { CopperError } from "../errors";
import { validateTextBytes } from "../files/classification";
import { normalizeRelative } from "../path";
import { GIT_DIFF_MAX_BYTES } from "./constants";
import { runGit } from "./run";
import type { GitRunner, GitVersion, GitVersionContents } from "./types";

const HISTORY_LIMIT = 200;
const VERSION_MAX_BYTES = 5 * 1024 * 1024;
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
/** Paths are names here, never patterns. */
const LITERAL = "--literal-pathspecs";

/** The commits that changed a note, newest first, also under older names. */
export async function noteHistory(
  root: string,
  requested: string,
  runner: GitRunner = runGit,
): Promise<GitVersion[]> {
  const relative = normalizeRelative(requested);
  const head = await runner(root, ["rev-parse", "--verify", "-q", "HEAD"], {
    allowFailure: true,
  });
  // A repository without commits has no history yet.
  if (head.code !== 0) return [];
  const { stdout } = await runner(root, [
    LITERAL,
    "log",
    "--follow",
    "-M",
    `--max-count=${HISTORY_LIMIT}`,
    "--no-ext-diff",
    "--no-textconv",
    "--no-show-signature",
    "--format=%x1e%H%x1f%aI%x1f%s",
    "--numstat",
    "-z",
    "--",
    relative,
  ]);
  return parseHistory(stdout);
}

export function parseHistory(output: string): GitVersion[] {
  return output.split("\x1e").flatMap((record) => {
    const [header = "", first = "", ...rest] = record.split("\0");
    const [commit = "", date = "", subject = ""] = header.split("\x1f");
    // A renamed file has an empty name here, then its old and new one.
    const stat = /^\n*(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(first);
    if (!COMMIT.test(commit) || !stat) return [];
    const renamed = !stat[3];
    const path = renamed ? rest[1] : stat[3];
    if (!path) return [];
    return [
      {
        commit,
        date,
        subject,
        path,
        ...(renamed && rest[0] ? { from: rest[0] } : {}),
        added: Number(stat[1]) || 0,
        removed: Number(stat[2]) || 0,
      },
    ];
  });
}

/** Text that is safe to write back. Other encodings would lose letters. */
function textOf(bytes: Buffer): string | null {
  if (bytes.byteLength > VERSION_MAX_BYTES) return null;
  try {
    return validateTextBytes(bytes);
  } catch {
    return null;
  }
}

/** What a note said in one commit, and what that commit changed in it. */
export async function noteVersion(
  root: string,
  commit: string,
  requested: string,
  from?: string,
  runner: GitRunner = runGit,
): Promise<GitVersionContents> {
  if (!COMMIT.test(commit)) throw CopperError.invalid("Invalid version");
  const relative = normalizeRelative(requested);
  const paths = from ? [relative, normalizeRelative(from)] : [relative];
  const blob = await runner(
    root,
    ["cat-file", "blob", `${commit}:${relative}`],
    { allowFailure: true, binary: true },
  );
  // A commit that deleted the note has no text to show or restore.
  const text =
    blob.code === 0
      ? textOf(blob.stdoutBuffer ?? Buffer.from(blob.stdout))
      : null;
  const { stdout } = await runner(
    root,
    [
      LITERAL,
      "show",
      "--format=",
      "-M",
      "--first-parent",
      "--no-ext-diff",
      "--no-textconv",
      "--no-show-signature",
      "--no-color",
      commit,
      "--",
      ...paths,
    ],
    { allowFailure: true },
  );
  return {
    text,
    unreadable: blob.code === 0 && text === null,
    diff:
      stdout.includes("\0") ||
      Buffer.byteLength(stdout, "utf8") > GIT_DIFF_MAX_BYTES
        ? null
        : stdout,
  };
}
