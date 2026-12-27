import { parser as markdownParser } from "@lezer/markdown";

/** A tag in text: `#garden` or `#work/clients`, after a space or a bracket. */
const TAG = /(^|[\s([{])#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_/-]*)/gu;
const CODE = new Set([
  "FencedCode",
  "CodeBlock",
  "InlineCode",
  "HTMLBlock",
  "Comment",
  "CommentBlock",
  "URL",
]);

export interface TagPlace {
  tag: string;
  /** Where the name starts and ends, without `#`. */
  from: number;
  to: number;
}

const cleanTag = (raw: string) =>
  raw.replace(/\/{2,}/g, "/").replace(/[/-]+$/, "");

/** Whether text can be a tag. A number alone is not one, as in `#12`. */
export const isTag = (tag: string) =>
  /^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_/-]*$/u.test(tag) &&
  !/^\d+$/.test(tag) &&
  cleanTag(tag) === tag;

/** Tags in the text of a note, outside code and links. */
export function tagPlaces(body: string): TagPlace[] {
  if (!body.includes("#")) return [];
  let tree: ReturnType<typeof markdownParser.parse> | undefined;
  const places: TagPlace[] = [];
  for (const match of body.matchAll(TAG)) {
    const tag = cleanTag(match[2]);
    if (!isTag(tag)) continue;
    const from = (match.index ?? 0) + match[1].length + 1;
    // A link to a heading of the same note, such as [[#Budget]].
    if (body.slice(from - 3, from) === "[[#") continue;
    tree ??= markdownParser.parse(body);
    let node: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(
      from,
      1,
    );
    while (node && !CODE.has(node.name)) node = node.parent;
    if (!node) places.push({ tag, from, to: from + tag.length });
  }
  return places;
}

/** Tags in the `tags` property: a list, or text with commas or spaces. */
export function propertyTags(value: unknown): string[] {
  const items =
    typeof value === "string"
      ? value.split(/[,\s]+/)
      : Array.isArray(value)
        ? value.filter((item) => typeof item === "string")
        : [];
  return items.map((item) => item.trim().replace(/^#/, "")).filter(Boolean);
}

/** `work` covers `work` and `work/clients`. */
export const tagCovers = (parent: string, tag: string) => {
  const wanted = parent.toLowerCase();
  const own = tag.toLowerCase();
  return own === wanted || own.startsWith(`${wanted}/`);
};

export interface TagCount {
  tag: string;
  count: number;
}

export interface TagRename {
  changed: string[];
  failed: string[];
  /** Locked notes, which keep the old tag. */
  locked: string[];
  undo?: string;
}
