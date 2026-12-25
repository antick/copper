import MarkdownIt from "markdown-it";
import {
  mapOutsideFences,
  mapOutsideInlineCode,
} from "../../../shared/markdown-code";

const parser = new MarkdownIt({ html: true });

const neutralize = (text: string) =>
  text.replace(/!+(?=\[)/g, "").replace(/<(?=[a-z/!?])/gi, "&lt;");

function hasImageOrHtml(markdown: string): boolean {
  return parser
    .parse(markdown, {})
    .some(
      (token) =>
        token.type === "html_block" ||
        token.children?.some(
          (child) => child.type === "image" || child.type === "html_inline",
        ),
    );
}

/**
 * Model output can be steered by the content it read. Images and HTML could
 * load a remote address with Vault text in it, so both become plain text.
 * Code keeps its characters, but only when a Markdown parser agrees that no
 * image or HTML is left; otherwise everything is neutralized.
 */
export function safeAssistantText(text: string): string {
  if (!/!\[|<[a-z/!?]/i.test(text)) return text;
  const kept = mapOutsideFences(text, (part) =>
    mapOutsideInlineCode(part, neutralize),
  );
  return hasImageOrHtml(kept) ? neutralize(text) : kept;
}
