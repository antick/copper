/** Moves settings to another computer in one file. */
import { CopperError } from "./errors";
import {
  type CopperSettings,
  defaultSettings,
  normalizeSettings,
} from "./settings";

const KIND = "copper-settings";
/**
 * These name files of this computer, change how it starts, or let other apps
 * read notes, which the user allows on each computer.
 */
const LOCAL = ["floatingNote", "startWithComputer", "mcpAccess"] as const;

export function settingsFile(settings: CopperSettings): string {
  const moved = Object.fromEntries(
    Object.entries(settings).filter(
      ([name]) => !(LOCAL as readonly string[]).includes(name),
    ),
  );
  return `${JSON.stringify({ kind: KIND, version: 1, settings: moved }, null, 2)}\n`;
}

/** Reads such a file. What it can't know stays as it is here. */
export function readSettingsFile(
  text: string,
  current: CopperSettings,
): CopperSettings {
  let file: { kind?: unknown; settings?: unknown } | null = null;
  try {
    file = JSON.parse(text);
  } catch {
    // The message below says it.
  }
  if (
    file?.kind !== KIND ||
    !file.settings ||
    typeof file.settings !== "object" ||
    Array.isArray(file.settings)
  )
    throw CopperError.invalid("This file has no Copper settings");
  const given = Object.fromEntries(
    Object.entries(file.settings).filter(([name]) =>
      Object.hasOwn(defaultSettings, name),
    ),
  );
  return normalizeSettings({
    ...defaultSettings,
    ...given,
    ...Object.fromEntries(LOCAL.map((name) => [name, current[name]])),
  } as CopperSettings);
}
