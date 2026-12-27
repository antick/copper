import path from "node:path";
import { app } from "electron";
import type { TerminalCommand } from "../../shared/terminal-command";
import {
  addLauncher,
  isLauncher,
  removeLauncher,
} from "../native/command-line/launcher";
import { isPackagedApp } from "./runtime";

/** Adds, removes or finds the `copper` command for the terminal. */
export function terminalCommand(action?: string): TerminalCommand {
  const packaged = isPackagedApp();
  // A development copy must not take the place of the installed one.
  const name = packaged ? "copper" : "copper-dev";
  const file = path.join(app.getPath("home"), ".local", "bin", name);
  const supported = process.platform !== "win32";
  // An AppImage runs from a folder that is new each time.
  const program = [process.env.APPIMAGE ?? process.execPath];
  if (!packaged) program.push(app.getAppPath());
  if (supported && action === "add") addLauncher(file, program);
  if (supported && action === "remove") removeLauncher(file);
  return {
    name,
    path: file,
    added: supported && isLauncher(file, program),
    supported,
  };
}

/** How another AI app starts Copper to read notes, as its settings want it. */
export function mcpSetup(vault?: string): string {
  const program = process.env.APPIMAGE ?? process.execPath;
  return JSON.stringify(
    {
      mcpServers: {
        copper: {
          command: program,
          args: [
            ...(isPackagedApp() ? [] : [app.getAppPath()]),
            "mcp",
            ...(vault ? ["--vault", vault] : []),
          ],
        },
      },
    },
    null,
    2,
  );
}
