import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ClaudeCodeStatus } from "../../../shared/assistant";
import { assistantError, type ChatRequest, streamLines } from "./providers";

/**
 * Runs the user's own, unmodified Claude Code. Copper never offers a Claude
 * login, reads its credentials or changes how it authenticates: the user
 * signs in inside Claude Code, and it talks to Anthropic itself.
 */

/** Folders to search, because apps started from a desktop get a short PATH. */
function searchFolders(): string[] {
  const home = os.homedir();
  return [
    ...(process.env.PATH ?? "").split(path.delimiter),
    path.join(home, ".local", "bin"),
    path.join(home, ".claude", "local"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    path.join(home, ".bun", "bin"),
    path.join(home, ".npm-global", "bin"),
  ].filter((folder) => path.isAbsolute(folder));
}

export function findClaude(folders = searchFolders()): string | null {
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  for (const folder of folders) {
    const file = path.join(folder, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch {
      // Not in this folder.
    }
  }
  return null;
}

/**
 * Claude Code only writes text here. No tools, plugins, MCP servers, browser
 * or project files, so text inside a note cannot make it act.
 */
export function claudeArguments(model: string, system: string): string[] {
  return [
    "-p",
    ...(model ? ["--model", model] : []),
    "--system-prompt",
    system,
    "--tools",
    "",
    "--no-chrome",
    "--strict-mcp-config",
    "--safe-mode",
    "--permission-mode",
    "dontAsk",
    "--disable-slash-commands",
    "--no-session-persistence",
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
  ];
}

/** Starts Claude Code in an empty folder, so no project settings are found. */
function start(binary: string, args: string[], signal: AbortSignal) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "copper-assistant-"));
  const child = spawn(binary, args, {
    cwd: folder,
    env: {
      ...process.env,
      PATH: [path.dirname(binary), ...searchFolders()].join(path.delimiter),
    },
    stdio: ["pipe", "pipe", "pipe"],
    signal,
    windowsHide: true,
  });
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-2_000);
  });
  // The process can exit before it reads its input.
  child.stdin.on("error", () => undefined);
  const closed = new Promise<{ failure?: Error; stderr: string }>((resolve) => {
    let failure: Error | undefined;
    child.on("error", (error) => {
      failure = error;
      // A process that never started has no close event.
      if (child.pid === undefined) finish();
    });
    child.on("close", finish);
    function finish() {
      fs.rmSync(folder, { recursive: true, force: true });
      resolve({ failure, stderr });
    }
  });
  return { child, closed };
}

async function output(binary: string, args: string[]): Promise<string> {
  const { child, closed } = start(binary, args, AbortSignal.timeout(15_000));
  child.stdin.end();
  let text = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    text += chunk;
  });
  const { failure } = await closed;
  if (failure) throw failure;
  return text;
}

export async function claudeStatus(
  binary = findClaude(),
): Promise<ClaudeCodeStatus> {
  if (!binary) return { installed: false, signedIn: false };
  try {
    const status = JSON.parse(
      await output(binary, ["auth", "status", "--json"]),
    ) as Record<string, unknown>;
    const text = (key: string) =>
      typeof status[key] === "string" ? (status[key] as string) : undefined;
    return {
      installed: true,
      signedIn: status.loggedIn === true,
      plan: text("subscriptionType"),
      method: text("authMethod"),
    };
  } catch {
    return { installed: true, signedIn: false };
  }
}

export async function claudeChat(
  request: ChatRequest,
  binary = findClaude(),
): Promise<string> {
  if (!binary)
    throw assistantError(
      "auth",
      "Claude Code isn’t installed. Install it and sign in there, then try again.",
    );
  const { child, closed } = start(
    binary,
    claudeArguments(request.model, request.system),
    request.signal,
  );
  child.stdin.end(request.prompt);
  let result: Record<string, unknown> | undefined;
  let unsafe = false;
  for await (const line of streamLines(
    child.stdout as unknown as ReadableStream<Uint8Array>,
  )) {
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (event.type === "system" && event.subtype === "init") {
      // Stop before the model runs if a version ever keeps a tool enabled.
      if (!Array.isArray(event.tools) || event.tools.length > 0) {
        unsafe = true;
        child.kill();
        break;
      }
    } else if (event.type === "stream_event") {
      const delta = (
        event.event as { delta?: { type?: string; text?: string } }
      )?.delta;
      if (delta?.type === "text_delta" && delta.text)
        request.onText(delta.text);
    } else if (event.type === "result") result = event;
  }
  const { failure, stderr } = await closed;
  if (request.signal.aborted) throw request.signal.reason;
  if (unsafe)
    throw assistantError(
      "provider",
      "This version of Claude Code kept its tools on, so Copper stopped it. Update Claude Code or choose another provider.",
    );
  const text = typeof result?.result === "string" ? result.result : "";
  if (failure || !result || result.is_error) {
    const reason = text || stderr.trim() || failure?.message || "no answer";
    throw assistantError(
      /log ?in|auth|credential/i.test(reason) ? "auth" : "provider",
      `Claude Code reported a problem: ${reason.slice(0, 500)}`,
    );
  }
  if (result.stop_reason === "refusal")
    throw assistantError("refusal", "The model declined this request.");
  if (result.stop_reason === "max_tokens")
    throw assistantError(
      "truncated",
      "The answer was cut off at the model’s length limit.",
    );
  return text;
}
