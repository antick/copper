import { copperInvoke } from "@/lib/copper/invoke";

export type GitHostKind = "github" | "remote";

export type GitBlockReason =
  | "not_git"
  | "no_git_bin"
  | "no_remote"
  | "no_identity"
  | "merging"
  | "detached"
  | "rebase"
  | "cherry_pick"
  | "revert";

export type GitFailReason =
  | GitBlockReason
  | "auth"
  | "timeout"
  | "io"
  | "locked"
  | "locks_damaged"
  | "combine_failed";

export type GitStatus =
  | { kind: "not_git" }
  | { kind: "untrusted" }
  | {
      kind: "git";
      branch: string | null;
      host: GitHostKind;
      dirtyCount: number;
      ahead: number;
      behind: number;
      noteCount: number;
      paths: string[];
      blockReason: GitBlockReason | null;
    };

export type GitDiff = {
  path: string;
  text: string | null;
  binary: boolean;
};

export type GitPublishResult =
  | {
      kind: "pushed" | "updated" | "up_to_date" | "kept_both";
      changedPaths: string[];
      siblingPaths: string[];
    }
  | {
      kind: "error";
      reason: GitFailReason;
      changedPaths: string[];
      siblingPaths: string[];
    };

export function status(vaultId: string): Promise<GitStatus> {
  return copperInvoke<GitStatus>("git_status", { vaultId });
}

export function publish(
  vaultId: string,
  commitMessage?: string,
): Promise<GitPublishResult> {
  return copperInvoke<GitPublishResult>("git_publish", {
    vaultId,
    commitMessage,
  });
}

export function diff(vaultId: string, path: string): Promise<GitDiff> {
  return copperInvoke<GitDiff>("git_diff", { vaultId, path });
}

export function enable(vaultId: string): Promise<boolean> {
  return copperInvoke<boolean>("git_enable", { vaultId });
}

export interface GitVersion {
  commit: string;
  date: string;
  subject: string;
  /** Name of the note in this commit. */
  path: string;
  /** Its name before, when this commit renamed it. */
  from?: string;
  added: number;
  removed: number;
}

export interface GitVersionContents {
  /** Null when the commit deleted the note or it is not text. */
  text: string | null;
  /** The note is there, but too large or not UTF-8 text. */
  unreadable: boolean;
  /** Null when the change is too large to show. */
  diff: string | null;
}

export function history(vaultId: string, path: string): Promise<GitVersion[]> {
  return copperInvoke<GitVersion[]>("git_history", { vaultId, path });
}

export function version(
  vaultId: string,
  { commit, path, from }: GitVersion,
): Promise<GitVersionContents> {
  return copperInvoke<GitVersionContents>("git_version", {
    vaultId,
    commit,
    path,
    ...(from ? { from } : {}),
  });
}
