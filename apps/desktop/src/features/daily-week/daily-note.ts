import {
  newNoteText,
  readTemplate,
} from "@/features/templates/folder-template";
import { formatTemplateDate } from "@/features/templates/template";
import { fillAsking } from "@/features/templates/template-questions";
import { fileStem } from "@/lib/paths";
import { dailyNotePath } from "../../../shared/daily-note";
import type { Preferences } from "../../../shared/preferences";

type DailySettings = Pick<
  Preferences,
  "dailyFolder" | "dailyName" | "dailyTemplate"
>;

/** Where the note of a day is, or would be. */
export const dailyPathOf = (settings: DailySettings, day: Date) =>
  dailyNotePath(
    settings.dailyFolder,
    settings.dailyName,
    day,
    formatTemplateDate,
  );

/** What a new daily note starts with. The template can ask questions. */
export async function dailyNoteStart(
  vaultId: string,
  { dailyTemplate }: DailySettings,
  path: string,
  day: Date,
): Promise<string> {
  const title = fileStem(path);
  // Without a template of their own, daily notes use the one of the folder.
  if (!dailyTemplate) return newNoteText(vaultId, path, title, day);
  return fillAsking(await readTemplate(vaultId, dailyTemplate), title, day);
}
