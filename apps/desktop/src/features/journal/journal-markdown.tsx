import type { ReactNode } from "react";
import { safeExternalUrl } from "@/lib/safe-url";
import {
  isJournalCode,
  isJournalHeading,
  normalizeJournalTag,
  journalParser as parser,
} from "../../../shared/journal";

type SyntaxNode = ReturnType<typeof parser.parse>["topNode"];

const HIDDEN_MARKS = new Set([
  "CodeMark",
  "CodeInfo",
  "EmphasisMark",
  "HeaderMark",
  "LinkMark",
  "ListMark",
  "QuoteMark",
  "StrikethroughMark",
  "TaskMarker",
  "LinkTitle",
  "LinkLabel",
]);

const INLINE_TOKEN =
  /(^|[\s([{])(#[\p{L}\p{N}_][\p{L}\p{N}_/-]*)|\[\[([^\]\n]+)\]\]/gu;

export interface JournalMarkdownHandlers {
  onToggleTask?: (line: number) => void;
  onSelectTag?: (tag: string) => void;
  onOpenWikilink?: (target: string) => void;
  tasksDisabled?: boolean;
}

function lineOf(source: string, offset: number) {
  let line = 0;
  for (let index = 0; index < offset; index += 1)
    if (source.charCodeAt(index) === 10) line += 1;
  return line;
}

function isWikiLink(source: string, node: SyntaxNode) {
  return (
    node.name === "Link" &&
    !node.getChild("URL") &&
    source[node.from - 1] === "[" &&
    source[node.to] === "]"
  );
}

/** Plain text with inline `#tags` and `[[wikilinks]]` turned into controls. */
function renderInlineText(
  text: string,
  key: string,
  atLineStart: boolean,
  handlers: JournalMarkdownHandlers,
  allowTags: boolean,
): ReactNode[] {
  const out: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE_TOKEN)) {
    const index = match.index ?? 0;
    // Headings are not indexed for tags, so they show plain text.
    if (match[2] && !allowTags) continue;
    if (match[2]) {
      const start = index + match[1].length;
      if (start === 0 && !atLineStart) continue;
      const tag = normalizeJournalTag(match[2].slice(1));
      if (!tag) continue;
      if (cursor < start) out.push(text.slice(cursor, start));
      out.push(
        <button
          key={`${key}-tag-${start}`}
          type="button"
          className="copper-journal-tag"
          onClick={() => handlers.onSelectTag?.(tag)}
        >
          {match[2]}
        </button>,
      );
      cursor = start + match[2].length;
    } else if (match[3]) {
      if (cursor < index) out.push(text.slice(cursor, index));
      out.push(
        <WikiLink
          key={`${key}-wiki-${index}`}
          raw={match[3]}
          handlers={handlers}
        />,
      );
      cursor = index + match[0].length;
    }
  }
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}

function WikiLink({
  raw,
  handlers,
}: {
  raw: string;
  handlers: JournalMarkdownHandlers;
}) {
  const [target, alias] = raw.split("|");
  const label = (alias ?? target).trim();
  return (
    <button
      type="button"
      className="copper-journal-wikilink"
      onClick={() => handlers.onOpenWikilink?.(target.trim())}
    >
      {label}
    </button>
  );
}

// A link label can itself contain a URL. Only the URL after "(" is the
// destination, and label text must never generate a nested anchor.
function isDestination(source: string, node: SyntaxNode) {
  const mark = node.prevSibling;
  return mark?.name === "LinkMark" && source[mark.from] === "(";
}

function renderNode(
  source: string,
  node: SyntaxNode,
  key: string,
  handlers: JournalMarkdownHandlers,
  inCode = false,
  inHeading = false,
): ReactNode {
  if (node.name === "URL") {
    if (isDestination(source, node) || node.parent?.name === "LinkReference")
      return null;
    const text = source.slice(node.from, node.to);
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.name === "Link" || parent.name === "Image") return text;
    }
    const href = safeExternalUrl(text);
    return href ? (
      <a key={key} href={href} target="_blank" rel="noreferrer">
        {text}
      </a>
    ) : (
      text
    );
  }
  if (HIDDEN_MARKS.has(node.name)) return null;
  const code = inCode || isJournalCode(node.name);
  const heading = inHeading || isJournalHeading(node.name);
  const children: ReactNode[] = [];
  let cursor = node.from;
  const pushText = (from: number, to: number) => {
    if (from >= to) return;
    const text = source.slice(from, to);
    if (code) children.push(text);
    else
      children.push(
        ...renderInlineText(
          text,
          `${key}-${from}`,
          from === 0 || /\s/.test(source[from - 1] ?? ""),
          handlers,
          !heading,
        ),
      );
  };
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (!code && isWikiLink(source, child)) {
      pushText(cursor, child.from - 1);
      const label = source.slice(child.from + 1, child.to - 1);
      children.push(
        <WikiLink
          key={`${key}-wiki-${child.from}`}
          raw={label}
          handlers={handlers}
        />,
      );
      cursor = child.to + 1;
      continue;
    }
    pushText(cursor, child.from);
    children.push(
      renderNode(
        source,
        child,
        `${key}-${child.from}`,
        handlers,
        code,
        heading,
      ),
    );
    cursor = child.to;
  }
  pushText(cursor, node.to);

  switch (node.name) {
    case "Document":
      return children;
    case "Paragraph":
      return <p key={key}>{children}</p>;
    case "StrongEmphasis":
      return <strong key={key}>{children}</strong>;
    case "Emphasis":
      return <em key={key}>{children}</em>;
    case "Strikethrough":
      return <s key={key}>{children}</s>;
    case "InlineCode":
      return <code key={key}>{children}</code>;
    case "FencedCode":
    case "CodeBlock":
      return (
        <pre key={key}>
          <code>{children}</code>
        </pre>
      );
    case "CodeText":
      return children;
    case "BulletList":
      return <ul key={key}>{children}</ul>;
    case "OrderedList":
      return <ol key={key}>{children}</ol>;
    case "ListItem":
      return node.getChild("Task") ? (
        <li key={key} className="copper-journal-task-item">
          {children}
        </li>
      ) : (
        <li key={key}>{children}</li>
      );
    case "Task": {
      const marker = node.getChild("TaskMarker");
      const checked = marker
        ? /x/i.test(source.slice(marker.from, marker.to))
        : false;
      const line = lineOf(source, node.from);
      return (
        <label key={key} className="copper-journal-task" data-checked={checked}>
          <input
            type="checkbox"
            checked={checked}
            disabled={handlers.tasksDisabled || !handlers.onToggleTask}
            onChange={() => handlers.onToggleTask?.(line)}
          />
          <span>{children}</span>
        </label>
      );
    }
    case "Blockquote":
      return <blockquote key={key}>{children}</blockquote>;
    case "HorizontalRule":
      return <hr key={key} />;
    case "HardBreak":
      return <br key={key} />;
    case "Link": {
      const url = node
        .getChildren("URL")
        .find((child) => isDestination(source, child));
      const href = url
        ? safeExternalUrl(
            source.slice(url.from, url.to).replace(/^<(.+)>$/, "$1"),
          )
        : undefined;
      return href ? (
        <a key={key} href={href} target="_blank" rel="noreferrer">
          {children}
        </a>
      ) : (
        <span key={key}>{children}</span>
      );
    }
    case "Autolink":
    case "Image":
      return <span key={key}>{children}</span>;
    default:
      break;
  }
  if (isJournalHeading(node.name))
    return (
      <p key={key} className="copper-journal-heading">
        <strong>{children}</strong>
      </p>
    );
  return <span key={key}>{children}</span>;
}

export function JournalMarkdown({
  source,
  ...handlers
}: { source: string } & JournalMarkdownHandlers) {
  const tree = parser.parse(source);
  return (
    <div className="copper-journal-markdown">
      {renderNode(source, tree.topNode, "md", handlers)}
    </div>
  );
}
