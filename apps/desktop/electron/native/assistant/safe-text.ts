import MarkdownIt from "markdown-it";
import {
  mapOutsideFences,
  mapOutsideInlineCode,
} from "../../../shared/markdown-code";

const parser = new MarkdownIt({ html: true });

/** `![text](address "title")`, with the address in the first group. */
const PICTURE =
  /!\[[^[\]]*\]\((<[^<>\n]*>|(?:\\.|[^\s()\\]|\([^\s()]*\))+)(?:\s+"[^"\n]*")?\)/y;
/** `![text][name]`, whose address is on another line. */
const NAMED_PICTURE = /!\[[^[\]]*\](?!\()(?:\[[^[\]]*\])?/y;
const EMBED = /!\[\[([^[\]\n]+)\]\]/y;
/** A whole tag as Markdown reads it, a comment, or an address in brackets. */
const TAG =
  /<(?:[a-z][a-z\d-]*(?:\s+[a-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?|\/[a-z][a-z\d-]*\s*|!--[\s\S]*?--|[a-z][a-z\d+.-]*:[^\s<>]*)>/iy;
/** An address in brackets inside a link, which can hold spaces. */
const ADDRESS = /(?<=\]\()<[^<>\n]*>/y;
/** Text inside these can load an address without a tag of its own. */
const CODE_TAG =
  /^<\/?(?:style|script|template|noscript|textarea|title|xmp|iframe|svg|math|object|embed)\b/i;

const matchAt = (pattern: RegExp, text: string, at: number) => {
  pattern.lastIndex = at;
  return pattern.exec(text);
};

/** What the user's own text shows already, and may go on to show. */
interface Known {
  pictures: ReadonlySet<string>;
  embeds: ReadonlySet<string>;
  tags: ReadonlySet<string>;
  /** Addresses of named links and pictures. */
  names: ReadonlyMap<string, string>;
  /** The names in the answer still mean what they meant before. */
  sameNames: boolean;
}

function parse(markdown: string) {
  const env: { references?: Record<string, { title: string; href: string }> } =
    {};
  const tokens = parser.parse(markdown, env);
  return {
    tokens: tokens.flatMap((token) => [token, ...(token.children ?? [])]),
    names: new Map(
      Object.entries(env.references ?? {}).map(([name, { href }]) => [
        name,
        href,
      ]),
    ),
  };
}

const all = (pattern: RegExp, text: string) =>
  [...text.matchAll(new RegExp(pattern.source, "gi"))].map(
    ([whole, first]) => [whole, first ?? ""] as const,
  );

function knownIn(own: string, answer: string): Known | undefined {
  if (!own) return undefined;
  const { tokens, names } = parse(own);
  return {
    pictures: new Set([
      ...all(PICTURE, own).map(([, address]) => address),
      // The parser writes addresses in its own way.
      ...tokens.flatMap((token) =>
        token.type === "image" ? [String(token.attrGet("src"))] : [],
      ),
    ]),
    embeds: new Set(all(EMBED, own).map(([, name]) => name)),
    tags: new Set(
      all(TAG, own)
        .concat(all(ADDRESS, own))
        .map(([tag]) => tag)
        .filter((tag) => !CODE_TAG.test(tag)),
    ),
    names,
    sameNames: [...parse(answer).names].every(
      ([name, href]) => names.get(name) === href,
    ),
  };
}

/**
 * With `keepSigns`, a `<` that starts no tag stays, as in the formula `a<b`.
 * The caller has to check the result with a parser.
 */
function neutralize(text: string, known?: Known, keepSigns = false): string {
  return text
    .replace(/!+(?=\[)/g, (marks, at: number) => {
      const start = at + marks.length - 1;
      const picture = matchAt(PICTURE, text, start)?.[1];
      const embed = matchAt(EMBED, text, start)?.[1];
      const kept =
        known &&
        ((picture !== undefined && known.pictures.has(picture)) ||
          (embed !== undefined && known.embeds.has(embed)) ||
          (known.sameNames &&
            known.names.size > 0 &&
            picture === undefined &&
            embed === undefined &&
            matchAt(NAMED_PICTURE, text, start) !== null));
      return kept ? marks : "";
    })
    .replace(/<(?=[a-z/!?])/gi, (sign, at: number, whole: string) =>
      [TAG, ADDRESS].some((pattern) =>
        known?.tags.has(matchAt(pattern, whole, at)?.[0] ?? ""),
      ) ||
      (keepSigns && !matchAt(TAG, whole, at))
        ? sign
        : "&lt;",
    );
}

/** Whether a Markdown parser sees an image or HTML that is not known. */
function showsMore(markdown: string, known?: Known): boolean {
  return parse(markdown).tokens.some((token) => {
    if (token.type === "image")
      return !known?.pictures.has(String(token.attrGet("src")));
    if (token.type !== "html_block" && token.type !== "html_inline")
      return false;
    return /<(?=[a-z/!?])/i.test(
      token.content.replace(new RegExp(TAG.source, "gi"), (tag) =>
        known?.tags.has(tag) ? "" : tag,
      ),
    );
  });
}

/**
 * Model output can be steered by the content it read. Images and HTML could
 * load a remote address with Vault text in it, so both become plain text.
 * Code keeps its characters, but only when a Markdown parser agrees that no
 * image or HTML is left; otherwise everything is neutralized.
 *
 * `own` is the text that the answer replaces. What it shows already stays.
 */
export function safeAssistantText(text: string, own = ""): string {
  if (!/!\[|<[a-z/!?]/i.test(text)) return text;
  const known = knownIn(own, text);
  const kept = (keepSigns: boolean) =>
    mapOutsideFences(text, (part) =>
      mapOutsideInlineCode(part, (words) =>
        neutralize(words, known, keepSigns),
      ),
    );
  // The gentlest way that a parser finds nothing new in.
  return (
    [...(known ? [kept(true)] : []), kept(false)].find(
      (safe) => !showsMore(safe, known),
    ) ?? neutralize(text)
  );
}
