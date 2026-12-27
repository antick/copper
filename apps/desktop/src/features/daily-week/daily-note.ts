import { showNotice } from "@/components/shell/notice";
import { formatTemplateDate } from "@/features/templates/template";
import { fillAsking } from "@/features/templates/template-questions";
import { copper } from "@/lib/copper";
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
  if (!dailyTemplate) return "";
  const template = await copper.files.read(vaultId, dailyTemplate).then(
    ([text]) => text,
    () => {
      showNotice({
        text: `The template “${dailyTemplate}” can’t be read, so the note starts empty.`,
      });
      return "";
    },
  );
  return fillAsking(template, fileStem(path), day);
}
