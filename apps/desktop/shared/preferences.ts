/**
 * Simple settings. The page, the main process and the command check all read
 * them from here, so a new one needs a line in the type and its value at first.
 */
export interface Preferences {
  /** Lists files that only another app can open too. */
  showEveryFile: boolean;
  showExtensions: boolean;
  /** Leaves out files that the `.gitignore` files of a Vault name. */
  useGitignore: boolean;
  /** Makes large pictures smaller when they are pasted or dropped. */
  smallerPictures: boolean;
  /** Changed keyboard shortcuts, as JSON from command to keys. */
  shortcuts: string;
  vimKeys: boolean;
  /** Shows formatting controls over selected text. */
  selectionBar: boolean;
  /** Asks AI for a question about each note in review. */
  reviewQuestions: boolean;
  /** Shows each AI request before it goes out. */
  previewRequests: boolean;
  /** What other AI apps may do: `off`, `read` or `write`. */
  mcpAccess: string;
  /** Shows and hides the floating note from any app. */
  floatingShortcut: string;
  startWithComputer: boolean;
  /** Keeps windows out of screen sharing where the system can. */
  hideFromCapture: boolean;
  dailyFolder: string;
  /** Name of a daily note, as a date pattern. */
  dailyName: string;
  /** Vault path of the template for daily notes, or empty. */
  dailyTemplate: string;
  /** Words to add each day. 0 is no goal. */
  wordGoal: number;
  /** Most width of text in the editor, in pixels. 0 fills the pane. */
  textWidth: number;
  /** Size of code blocks, in pixels. */
  codeSize: number;
  justifyText: boolean;
  reduceMotion: boolean;
  /** Shows the pages of PDFs in dark colors. The files stay as they are. */
  darkPdfPages: boolean;
  /** Themes that the user made, as JSON. */
  ownThemes: string;
  /** Ids of the own themes that take the place of the chosen ones. */
  ownLightTheme: string;
  ownDarkTheme: string;
  /** Style of exports: `page`, `manuscript` or `book`. */
  exportLook: string;
  /** Folder of the calendar files. */
  calendarFolder: string;
  /** Shows the reminders that events have. */
  remindEvents: boolean;
  /** Time of day to tell about due work, as `HH:MM`, or empty. */
  remindWorkAt: string;
}

/** Settings that take one of a few values. */
const CHOICES: Partial<Record<keyof Preferences, readonly string[]>> = {
  mcpAccess: ["off", "read", "write"],
  exportLook: ["page", "manuscript", "book"],
};

export const defaultPreferences: Preferences = {
  showEveryFile: true,
  showExtensions: false,
  useGitignore: false,
  smallerPictures: false,
  shortcuts: "",
  vimKeys: false,
  selectionBar: true,
  reviewQuestions: false,
  previewRequests: false,
  mcpAccess: "off",
  floatingShortcut: "",
  startWithComputer: false,
  hideFromCapture: false,
  dailyFolder: "Daily",
  dailyName: "YYYY-MM-DD",
  dailyTemplate: "",
  wordGoal: 0,
  textWidth: 720,
  codeSize: 13,
  justifyText: false,
  reduceMotion: false,
  darkPdfPages: false,
  ownThemes: "",
  ownLightTheme: "",
  ownDarkTheme: "",
  exportLook: "page",
  calendarFolder: "Calendar",
  remindEvents: true,
  remindWorkAt: "",
};

/** The folder of the calendars, also when the setting is empty. */
export const calendarFolderOf = ({
  calendarFolder,
}: Pick<Preferences, "calendarFolder">) =>
  calendarFolder || defaultPreferences.calendarFolder;

/** Keeps known settings of the right type and fills in the rest. */
export function normalizePreferences(input: object): Preferences {
  const given = input as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(defaultPreferences).map(([name, value]) => [
      name,
      typeof given[name] === typeof value &&
      (CHOICES[name as keyof Preferences]?.includes(String(given[name])) ??
        true)
        ? given[name]
        : value,
    ]),
  ) as unknown as Preferences;
}
