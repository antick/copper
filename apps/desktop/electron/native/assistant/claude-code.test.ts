import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  claudeArguments,
  claudeChat,
  claudeStatus,
  findClaude,
} from "./claude-code";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
});

/** An executable stand-in for Claude Code that runs the given script. */
function fake(script: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-claude-"));
  temps.push(dir);
  const file = path.join(dir, "claude");
  fs.writeFileSync(file, `#!${process.execPath}\n${script}`, { mode: 0o755 });
  return file;
}
const say = (event: unknown) =>
  `process.stdout.write(${JSON.stringify(`${JSON.stringify(event)}\n`)});`;
const init = (tools: string[]) =>
  say({ type: "system", subtype: "init", tools });
const text = (value: string) =>
  say({
    type: "stream_event",
    event: { delta: { type: "text_delta", text: value } },
  });

function run(binary: string | null, signal = new AbortController().signal) {
  const received: string[] = [];
  const answer = claudeChat(
    {
      model: "",
      system: "Rules",
      prompt: "The prompt",
      signal,
      onText: (delta) => received.push(delta),
    },
    binary,
  );
  return { answer, received };
}

// Windows can't start a script by its first line.
describe.skipIf(process.platform === "win32")("Claude Code", () => {
  it("passes the prompt through stdin and streams the answer", async () => {
    const binary = fake(
      `const input = require("node:fs").readFileSync(0, "utf8");
       ${init([])}${text("Got ")}
       console.log(JSON.stringify({ type: "result", result: "Got " + input, is_error: false }));`,
    );
    const { answer, received } = run(binary);
    await expect(answer).resolves.toBe("Got The prompt");
    expect(received).toEqual(["Got "]);
  });

  it("stops before an answer when any tool is enabled", async () => {
    const binary = fake(
      `${init(["mcp__browser__click"])}
       setTimeout(() => { ${text("late")} }, 5000);`,
    );
    const { answer, received } = run(binary);
    await expect(answer).rejects.toThrow("kept its tools on");
    expect(received).toEqual([]);
  });

  it("reports a missing sign-in, a crash and a missing program", async () => {
    await expect(
      run(
        fake(
          init([]) +
            say({
              type: "result",
              result: "Not logged in · Please run /login",
              is_error: true,
            }),
        ),
      ).answer,
    ).rejects.toMatchObject({ code: "assistant_auth" });
    await expect(
      run(fake(`console.error("boom"); process.exit(1);`)).answer,
    ).rejects.toThrow("boom");
    await expect(run(null).answer).rejects.toThrow("isn’t installed");
  });

  it("ends the process when canceled", async () => {
    const controller = new AbortController();
    const { answer } = run(
      fake(`${init([])} setInterval(() => {}, 1000);`),
      controller.signal,
    );
    setTimeout(() => controller.abort(), 150);
    await expect(answer).rejects.toMatchObject({ name: "AbortError" });
  });

  it("reads the sign-in state without any credentials", async () => {
    await expect(
      claudeStatus(
        fake(
          `console.log(JSON.stringify({ loggedIn: true, authMethod: "claude.ai", subscriptionType: "max", email: "me@example.com" }));`,
        ),
      ),
    ).resolves.toEqual({
      installed: true,
      signedIn: true,
      plan: "max",
      method: "claude.ai",
    });
    await expect(claudeStatus(null)).resolves.toMatchObject({
      installed: false,
    });
  });

  it("finds the program in the first folder that has it", () => {
    const binary = fake("");
    expect(findClaude(["/nowhere", path.dirname(binary)])).toBe(binary);
    expect(findClaude(["/nowhere"])).toBeNull();
  });
});

it("turns off tools and never restricts how Claude Code signs in", () => {
  const args = claudeArguments("opus", "Rules");
  expect(args[args.indexOf("--tools") + 1]).toBe("");
  expect(args).toEqual(
    expect.arrayContaining(["--no-chrome", "--strict-mcp-config"]),
  );
  // Bare mode would block the user's own plan sign-in.
  expect(args).not.toContain("--bare");
});
