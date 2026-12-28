/** The review and the habits for the browser preview. They live in memory. */
import { parseHabits } from "../../shared/habits";
import {
  moveInReview,
  parseReview,
  removeFromReview,
} from "../../shared/note-review";
import { VAULT_FILE_CHANGED, vaultFileText } from "../../shared/vault-file";

export const PREVIEW_FILE_UNHANDLED = Symbol("unhandled");

const PARSERS = { review: parseReview, habits: parseHabits };
type Name = keyof typeof PARSERS;
const files = new Map<Name, { raw: string; revision: number }>();

function store(name: Name, raw: string) {
  const revision = (files.get(name)?.revision ?? 0) + 1;
  files.set(name, { raw, revision });
  return String(revision);
}

export function dispatchPreviewVaultFile(
  cmd: string,
  args: Record<string, unknown>,
): unknown {
  const [, action, name] =
    /^(load|save)_(review|habits)$/.exec(cmd) ?? ([] as string[]);
  if (name !== "review" && name !== "habits") return PREVIEW_FILE_UNHANDLED;
  const file = files.get(name);
  if (action === "load")
    return {
      data: file ? PARSERS[name](file.raw) : null,
      revision: String(file?.revision ?? 0),
    };
  if (args.revision !== String(file?.revision ?? 0))
    throw Object.assign(new Error("The file changed on disk."), {
      code: VAULT_FILE_CHANGED,
    });
  const raw = String(args.raw);
  PARSERS[name](raw);
  return store(name, raw);
}

/** Schedules go along with moved notes, as in the desktop app. */
export function followPreviewMove(
  cmd: string,
  args: Record<string, unknown>,
  result: unknown,
) {
  const file = files.get("review");
  if (!file) return;
  const data = parseReview(file.raw);
  const next =
    cmd === "rename_path"
      ? moveInReview(data, String(args.from), String(args.to))
      : cmd === "archive_file" || cmd === "restore_file"
        ? moveInReview(data, String(args.path), String(result))
        : cmd === "trash_path"
          ? removeFromReview(data, String(args.path))
          : data;
  if (next !== data) store("review", vaultFileText(next));
}
