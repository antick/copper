import { HighlightStyle } from "@codemirror/language";
import { tags } from "@lezer/highlight";

/** Colors for Markdown marks and code that follow the theme, light or dark. */
export const copperHighlightStyle = HighlightStyle.define([
  { tag: tags.heading, fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "var(--syntax-link)" },
  { tag: tags.link, textDecoration: "underline" },
  { tag: [tags.meta, tags.comment], color: "var(--syntax-comment)" },
  { tag: tags.contentSeparator, color: "var(--text-tertiary)" },
  {
    tag: [tags.keyword, tags.modifier, tags.operatorKeyword],
    color: "var(--pill-purple-fg)",
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.regexp, tags.inserted],
    color: "var(--pill-green-fg)",
  },
  {
    tag: [tags.literal, tags.atom, tags.bool, tags.escape],
    color: "var(--pill-orange-fg)",
  },
  {
    tag: [
      tags.typeName,
      tags.className,
      tags.tagName,
      tags.attributeName,
      tags.labelName,
      tags.definition(tags.propertyName),
      tags.function(tags.variableName),
    ],
    color: "var(--pill-blue-fg)",
  },
  { tag: [tags.invalid, tags.deleted], color: "var(--pill-red-fg)" },
]);
