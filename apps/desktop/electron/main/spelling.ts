import { app, type Session } from "electron";
import { loadSettings } from "../native/settings";
import { mainWindow } from "./security";
import { appState } from "./state";

/** Checks spelling in the languages of the system that have a dictionary. */
export function setSpellChecker(session: Session, on: boolean) {
  session.setSpellCheckerEnabled(on);
  // macOS finds the language of the text by itself.
  if (!on || process.platform === "darwin") return;
  const available = session.availableSpellCheckerLanguages;
  const wanted = app.getPreferredSystemLanguages().flatMap((language) => {
    const [short] = language.split("-");
    const match =
      available.find((item) => item.toLowerCase() === language.toLowerCase()) ??
      available.find((item) => item === short) ??
      available.find((item) => item.startsWith(`${short}-`));
    return match ? [match] : [];
  });
  const languages = [...new Set(wanted)];
  session.setSpellCheckerLanguages(
    languages.length ? languages : available.includes("en-US") ? ["en-US"] : [],
  );
}

/** Follows the setting. Dictionaries only load while the check is on. */
export function syncSpellChecker(session = mainWindow()?.webContents.session) {
  if (session)
    setSpellChecker(session, loadSettings(appState.configDir).spellCheck);
}

/** One word without spaces, so that a page can't fill the dictionary. */
export function addSpellingWord(session: Session, word: string): boolean {
  return (
    /^[\p{L}\p{M}\p{N}'’-]{1,64}$/u.test(word) &&
    session.addWordToSpellCheckerDictionary(word)
  );
}
