import { markdown } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";

export function markdownLanguageSupport() {
  // Copper makes these links itself, because this one also does it in formulas.
  return markdown({ codeLanguages: languages, pasteURLAsLink: false });
}
