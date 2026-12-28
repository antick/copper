import { ChevronDown, ChevronUp, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { renderedHeading } from "../features/editor/heading-resolver";
import { embedLinks } from "../features/embeds/embed-content";
import type { EmbedView } from "../features/embeds/embed-view";
import { PictureStage } from "../features/media/picture-stage";
import {
  calcControls,
  codeControls,
  colorCode,
  DIAGRAM_SWITCHED,
  diagramBlock,
  fadeWideBlocks,
  linkTags,
  openAround,
  pictureControls,
  shortenCode,
} from "./blocks";
import { blockKey, compareBlocks } from "./changes";
import { equationPeeks } from "./equations";
import type { ExportFormat } from "./export-document";
import { FileProperties } from "./file-properties";
import { findMatches, markMatches } from "./find";
import { moveSection, renderDocument, type SectionSwap } from "./render";
import { REVEAL_EVENT, sectionFolds } from "./sections";
import { share } from "./share";
import "./reader.css";

const MIN_SIZE = 13;
const MAX_SIZE = 28;
/** How long changed blocks stay marked. */
const CHANGED_MS = 2200;
const defaults = {
  font: "Inter Variable",
  size: 17,
  line: 1.7,
  width: 780,
  numbers: false,
};
function preferences() {
  try {
    return {
      ...defaults,
      ...JSON.parse(localStorage.getItem("reading") ?? "{}"),
    } as typeof defaults;
  } catch {
    return defaults;
  }
}
export function Reader({
  source,
  name,
  identity,
  image,
  link,
  issue,
  anchor,
  edit,
  reorder,
  exportDocument,
  track,
  beforeJump,
  wiki,
  embed,
  tag,
  showProperties = false,
}: {
  track?: (
    scroll: HTMLElement,
    reveal: (node: HTMLElement) => void,
    source: string,
  ) => () => void;
  beforeJump?: () => void;
  /** Opens a wiki link, such as `Note#Heading`. */
  wiki?: (target: string) => void;
  /** Shows the note that `![[Note]]` names. Without it a link stays. */
  embed?: (target: string, kind?: "embed" | "query" | "card") => EmbedView;
  /** Opens the notes with a tag. Without it tags stay text. */
  tag?: (tag: string) => void;
  /** Lists the properties of a file that has no panel for them. */
  showProperties?: boolean;
  source: string;
  name: string;
  identity: string;
  image: (path: string) => Promise<string | undefined>;
  link: (path: string) => void;
  issue: (text: string) => void;
  anchor?: string;
  edit: () => void;
  reorder: (text: string, swap: SectionSwap) => void;
  /** Save the document as PDF or HTML; resolves to a status message. */
  exportDocument?: (format: ExportFormat) => Promise<string>;
}) {
  const folds = useRef<ReturnType<typeof sectionFolds> | null>(null);
  const article = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [prefs, set] = useState(preferences);
  const drag = useRef<number | null>(null);
  /** The blocks on screen, to compare with the next version of the file. */
  const shown = useRef<{ identity: string; keys: string[] } | null>(null);
  const held = useRef<{ index: number; offset: number; closed: string[] }>(
    null,
  );
  const jumped = useRef<string>(undefined);
  /** Set when the next version comes from this reader. */
  const own = useRef(false);
  const [organize, organizing] = useState(false);
  function move(from: number, to: number) {
    const updated = moveSection(source, from, to, reorder);
    if (updated !== source) own.current = true;
    if (updated === source)
      return report("Choose headings at the same level within one section.");
  }
  const [focus, setFocus] = useState(false);
  const [collapsed, fold] = useState<string[]>([]);
  const [outline, show] = useState(false);
  const [settings, toggle] = useState(false);
  const [active, highlight] = useState("");
  const [headings, index] = useState<
    ReturnType<typeof renderDocument>["headings"]
  >([]);
  const [stats, count] = useState({ words: 0, paragraphs: 0 });
  const [selection, select] = useState("");
  const [message, report] = useState("");
  const [query, find] = useState<string>();
  const matches = useRef<{ ranges: Range[]; first: number }>({
    ranges: [],
    first: 0,
  });
  const [match, setMatch] = useState({ at: -1, count: 0 });
  /** Counts how often a diagram and its code changed places. */
  const [switched, setSwitched] = useState(0);
  /** A short note over the text that goes away by itself. */
  const [note, setNote] = useState("");
  const [zoom, enlarge] = useState("");
  const callbacks = useRef({
    image,
    link,
    track,
    beforeJump,
    wiki,
    embed,
    tag,
  });
  callbacks.current = {
    image,
    link,
    track,
    beforeJump,
    wiki,
    embed,
    tag,
  };
  const jump = useCallback((id: string, initial = false) => {
    const root = article.current;
    if (!root || !id) return;
    const node =
      (id.startsWith("^") &&
        [...root.querySelectorAll<HTMLElement>("[data-block]")].find(
          (block) => block.dataset.block === id.slice(1),
        )) ||
      ([...root.querySelectorAll("[id]")].find((node) => node.id === id) ??
        renderedHeading(
          root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"),
          id,
        ));
    if (!node) return;
    if (!initial) callbacks.current.beforeJump?.();
    folds.current?.reveal(node);
    node.scrollIntoView({ block: "start" });
    if (node instanceof HTMLElement && node.classList.contains("katex-block")) {
      node.tabIndex = -1;
      node.focus({ preventScroll: true });
    }
  }, []);
  useEffect(() => {
    localStorage.setItem("reading", JSON.stringify(prefs));
  }, [prefs]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === "f") {
        e.preventDefault();
        e.stopPropagation();
        find("");
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && /^[-+=_0]$/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        const step = e.key === "0" ? 0 : /[-_]/.test(e.key) ? -1 : 1;
        set((old) => {
          const size = step
            ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, old.size + step))
            : defaults.size;
          setNote(`Text size ${Math.round((size / defaults.size) * 100)}%`);
          return { ...old, size };
        });
      }
      if (e.key === "Escape") {
        find(undefined);
        setFocus(false);
        enlarge("");
        toggle(false);
      }
    }
    function selected() {
      const s = window.getSelection();
      select(
        s?.anchorNode && article.current?.contains(s.anchorNode)
          ? s.toString().trim()
          : "",
      );
    }
    window.addEventListener("keydown", keys, true);
    document.addEventListener("selectionchange", selected);
    return () => {
      window.removeEventListener("keydown", keys, true);
      document.removeEventListener("selectionchange", selected);
    };
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 1800);
    return () => clearTimeout(timer);
  }, [note]);
  useLayoutEffect(() => {
    const root = article.current,
      scroll = scroller.current;
    if (!root || !scroll) return;
    const key = `read:${identity}`;
    let live = true;
    const urls: string[] = [];
    let hidePeek: (() => void) | undefined;
    const stops: (() => void)[] = [];
    let blocks: HTMLElement[] = [];
    let keys: string[] = [];
    try {
      const { fragment, headings } = renderDocument(source, {
        sourceLines: !!callbacks.current.track,
      });
      blocks = [...fragment.children].filter(
        (node): node is HTMLElement => node instanceof HTMLElement,
      );
      keys = blocks.map(blockKey);
      const show = callbacks.current.embed;
      for (const link of show ? embedLinks(fragment) : []) {
        const view = show?.(link.dataset.wiki ?? "");
        const line = link.parentElement;
        if (!view || !line) continue;
        stops.push(view.destroy);
        if (line.tagName !== "P") {
          link.replaceWith(view.dom);
          continue;
        }
        // The place in the note is looked up by these lines.
        Object.assign(view.dom.dataset, line.dataset);
        const at = blocks.indexOf(line);
        if (at >= 0) blocks[at] = view.dom;
        line.replaceWith(view.dom);
      }
      for (const code of show
        ? fragment.querySelectorAll(
            "pre > code.language-query, pre > code.language-card",
          )
        : []) {
        const view = show?.(
          code.textContent ?? "",
          code.classList.contains("language-card") ? "card" : "query",
        );
        const pre = code.parentElement;
        if (!view || !pre) continue;
        stops.push(view.destroy);
        Object.assign(view.dom.dataset, pre.dataset);
        const at = blocks.indexOf(pre);
        if (at >= 0) blocks[at] = view.dom;
        pre.replaceWith(view.dom);
      }
      if (callbacks.current.tag) linkTags(fragment);
      root.replaceChildren(fragment);
      index(headings);
      count({
        words: root.textContent?.match(/\S+/g)?.length ?? 0,
        paragraphs: root.querySelectorAll("p").length,
      });
      folds.current = sectionFolds(root);
      const reveal = ({ target }: Event) => {
        if (target instanceof Element) folds.current?.reveal(target);
      };
      root.addEventListener(REVEAL_EVENT, reveal);
      stops.push(() => root.removeEventListener(REVEAL_EVENT, reveal));
      hidePeek = equationPeeks(root);
      for (const img of root.querySelectorAll<HTMLImageElement>(
        "img[data-local]",
      )) {
        const ref = img.dataset.local ?? "";
        if (!ref || /^(?:[a-z]+:|\/)/i.test(ref)) continue;
        callbacks.current
          .image(ref)
          .then((url) => {
            if (!url) return;
            if (url.startsWith("blob:")) {
              if (!live) return URL.revokeObjectURL(url);
              urls.push(url);
            }
            img.src = url;
            img.onclick = () => enlarge(url);
            pictureControls(img, report);
          })
          .catch(() => {
            img.title = "Image unavailable";
          });
      }
      for (const code of root.querySelectorAll("pre > code")) {
        if (code.classList.contains("language-mermaid"))
          stops.push(diagramBlock(code, report));
        else codeControls(code, report);
      }
      for (const pre of root.querySelectorAll<HTMLElement>(
        "pre:not(.diagram-source)",
      ))
        shortenCode(pre);
      colorCode(root);
      calcControls(root, report);
      stops.push(fadeWideBlocks(root));
      for (const a of root.querySelectorAll("a")) {
        a.onclick = (e) => {
          e.preventDefault();
          if (a.dataset.tag) return callbacks.current.tag?.(a.dataset.tag);
          const target = a.dataset.wiki;
          if (target?.startsWith("#")) return jump(target.slice(1));
          if (target) return callbacks.current.wiki?.(target);
          const href = a.getAttribute("href");
          if (!href) return;
          if (href.startsWith("#")) jump(decodeURIComponent(href.slice(1)));
          else if (/^https?:/i.test(href)) {
            if (window.viewer) void window.viewer.request("external", "", href);
          } else callbacks.current.link(href);
        };
      }
    } catch (error) {
      root.textContent = source;
      report(String(error));
    }
    const before = shown.current?.identity === identity ? shown.current : null;
    const place = held.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (before && place) {
      folds.current?.close(place.closed);
      const changes = compareBlocks(before.keys, keys);
      const top = () => scroll.getBoundingClientRect().top;
      // The block at the top of the view, or the nearest one above it.
      let from = place.index;
      while (from >= 0 && changes.moved(from) < 0) from--;
      const block = blocks[changes.moved(from)];
      if (block) {
        const rect = block.getBoundingClientRect();
        scroll.scrollTop +=
          from === place.index
            ? rect.top - top() - place.offset
            : rect.bottom - top();
      }
      if (!own.current && changes.groups.length) {
        const changed = changes.groups.flat().map((at) => blocks[at]);
        const frame = scroll.getBoundingClientRect();
        const places = changed.map((node) => node.getBoundingClientRect());
        const seen = places.some(
          (rect) => rect.bottom > frame.top && rect.top < frame.bottom,
        );
        // Text added above only pushes the page down, so the reader stays.
        const above =
          changes.added && places.every((rect) => rect.bottom <= frame.top);
        const [first] = changed;
        const move =
          changes.groups.length === 1 &&
          !seen &&
          !above &&
          !first.closest("[hidden]");
        if (move) {
          callbacks.current.beforeJump?.();
          scroll.scrollTop +=
            first.getBoundingClientRect().top - top() - scroll.clientHeight / 3;
        }
        setNote(
          move
            ? "Updated. Moved to the change."
            : above
              ? "Text was added above."
              : "Updated",
        );
        for (const node of changed) node.classList.add("reader-changed");
        timer = setTimeout(() => {
          for (const node of changed) node.classList.remove("reader-changed");
        }, CHANGED_MS);
      }
    } else scroll.scrollTop = Number(localStorage.getItem(key) ?? 0);
    own.current = false;
    shown.current = { identity, keys };
    if (anchor && jumped.current !== anchor) jump(anchor, true);
    jumped.current = anchor;
    const stop = callbacks.current.track?.(
      scroll,
      (node) => folds.current?.reveal(node),
      source,
    );
    const update = () => {
      hidePeek?.();
      const top = scroll.getBoundingClientRect().top;
      let id = "";
      for (const h of root.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
        if (h.closest("[hidden]") || h.hasAttribute("data-board-column"))
          continue;
        if (h.getBoundingClientRect().top > top + 50) break;
        id = h.id;
      }
      highlight(id);
    };
    update();
    scroll.addEventListener("scroll", update);
    return () => {
      hidePeek?.();
      stop?.();
      clearTimeout(timer);
      for (const end of stops) end();
      const { top } = scroll.getBoundingClientRect();
      const at = blocks.findIndex(
        (node) =>
          !node.closest("[hidden]") &&
          node.getBoundingClientRect().bottom > top,
      );
      held.current = {
        index: Math.max(0, at),
        offset: (blocks[at]?.getBoundingClientRect().top ?? top) - top,
        closed: folds.current?.closed() ?? [],
      };
      folds.current = null;
      live = false;
      scroll.removeEventListener("scroll", update);
      localStorage.setItem(key, String(scroll.scrollTop));
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [source, identity, anchor, jump]);
  useEffect(() => {
    const root = article.current,
      scroll = scroller.current;
    // New headings mean that the text was rendered again.
    void headings;
    // Hidden code of a diagram is not searched.
    void switched;
    const ranges = root && query ? findMatches(root, query) : [];
    const top = scroll?.getBoundingClientRect().top ?? 0;
    const first = ranges.findIndex(
      (range) =>
        !range.startContainer.parentElement?.closest("[hidden]") &&
        range.getBoundingClientRect().bottom >= top,
    );
    matches.current = { ranges, first: Math.max(0, first) };
    setMatch({ at: -1, count: ranges.length });
    markMatches(ranges, -1);
    return () => markMatches([], -1);
  }, [query, headings, switched]);
  useEffect(() => {
    const root = article.current;
    if (!root || query === undefined) return;
    const search = () => setSwitched((count) => count + 1);
    root.addEventListener(DIAGRAM_SWITCHED, search);
    return () => root.removeEventListener(DIAGRAM_SWITCHED, search);
  }, [query]);

  function goToMatch(step: 1 | -1) {
    const { ranges, first } = matches.current;
    const scroll = scroller.current;
    if (!ranges.length || !scroll) return;
    const from = match.at < 0 ? first - (step > 0 ? 1 : 0) : match.at;
    const at = (from + step + ranges.length) % ranges.length;
    const range = ranges[at];
    const node = range.startContainer.parentElement;
    if (node) {
      folds.current?.reveal(node);
      openAround(node);
    }
    const rect = range.getBoundingClientRect();
    const frame = scroll.getBoundingClientRect();
    if (rect.top < frame.top || rect.bottom > frame.bottom)
      scroll.scrollTop += rect.top - frame.top - scroll.clientHeight / 3;
    const wide = node?.closest("pre,table");
    if (wide) {
      const side = wide.getBoundingClientRect();
      if (rect.left < side.left || rect.right > side.right)
        wide.scrollLeft += rect.left - side.left - wide.clientWidth / 3;
    }
    markMatches(ranges, at);
    setMatch({ at, count: ranges.length });
  }

  function moveInOutline(event: React.KeyboardEvent<HTMLElement>) {
    const step =
      event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const target = event.target as HTMLElement;
    if (!step || event.altKey || !target.hasAttribute("data-heading")) return;
    event.preventDefault();
    const list = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("[data-heading]"),
    ];
    const next = list[list.indexOf(target) + step];
    next?.focus();
    next?.click();
  }

  const hidden = new Set<string>();
  let parent = Infinity;
  for (const heading of headings) {
    if (heading.level > parent) hidden.add(heading.id);
    else parent = collapsed.includes(heading.id) ? heading.level : Infinity;
  }
  return (
    <section data-focus={focus} className="reader" aria-label="Reading mode">
      <div className="read-tools">
        <button
          type="button"
          aria-expanded={outline}
          onClick={() => show(!outline)}
        >
          Outline
        </button>
        <button
          type="button"
          aria-label="Reading preferences"
          aria-expanded={settings}
          onClick={() => toggle(!settings)}
        >
          Aa
        </button>
        <button
          type="button"
          onClick={() => find(query === undefined ? "" : undefined)}
        >
          Find
        </button>
        <span title={`${stats.paragraphs} paragraphs`}>
          {selection
            ? `${selection.split(/\s+/).length} selected`
            : `${stats.words} words · ${Math.ceil(stats.words / 220)} min`}
        </span>
        {selection && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => issue(selection)}
          >
            Create issue
          </button>
        )}
        <select
          aria-label="Copy or export"
          value=""
          onChange={(e) => {
            const action = e.target.value;
            if (article.current)
              void share(action, article.current, name, source, exportDocument)
                .then((message) => report(message || `${action} · done`))
                .catch((e) => report(String(e)));
          }}
        >
          <option value="" disabled>
            Share
          </option>
          <optgroup label="Copy as">
            {["Markdown", "Plain text", "Rich text", "HTML", "Image"].map(
              (x) => (
                <option key={x}>{x}</option>
              ),
            )}
          </optgroup>
          <optgroup label="Export">
            {[
              "Save Markdown",
              "Save HTML",
              "Save PNG",
              "Save PDF",
              "Print",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </optgroup>
        </select>
        <button type="button" onClick={edit}>
          Edit
        </button>
      </div>
      {message && (
        <button type="button" onClick={() => report("")}>
          {message} ×
        </button>
      )}
      {settings && (
        <div className="read-tools">
          <select
            aria-label="Typeface"
            value={prefs.font}
            onChange={(e) => set({ ...prefs, font: e.target.value })}
          >
            {["Inter Variable", "Lora Variable", "JetBrains Mono Variable"].map(
              (x) => (
                <option key={x}>{x}</option>
              ),
            )}
          </select>
          {(["size", "line", "width"] as const).map((key, i) => (
            <label key={key}>
              {["Size", "Spacing", "Width"][i]}{" "}
              <input
                type="range"
                min={[MIN_SIZE, 1.2, 500][i]}
                max={[MAX_SIZE, 2.2, 1200][i]}
                step={[1, 0.1, 20][i]}
                value={prefs[key]}
                onChange={(e) =>
                  set({ ...prefs, [key]: Number(e.target.value) })
                }
              />
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={prefs.numbers}
              onChange={(e) => set({ ...prefs, numbers: e.target.checked })}
            />{" "}
            Line numbers in code
          </label>
          <button type="button" onClick={() => set(defaults)}>
            Reset
          </button>
          <button
            type="button"
            onClick={() => {
              setFocus(!focus);
              toggle(false);
            }}
          >
            {focus ? "Leave focus" : "Focus mode"}
          </button>
        </div>
      )}
      {query !== undefined && (
        <form
          className="read-tools"
          onSubmit={(e) => {
            e.preventDefault();
            goToMatch(1);
          }}
        >
          <input
            autoFocus
            aria-label="Find in document"
            type="search"
            value={query}
            onChange={(e) => find(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !e.shiftKey) return;
              e.preventDefault();
              goToMatch(-1);
            }}
          />
          <output aria-live="polite">
            {!query
              ? ""
              : !match.count
                ? "No matches"
                : match.at < 0
                  ? `${match.count} ${match.count === 1 ? "match" : "matches"}`
                  : `${match.at + 1} of ${match.count}`}
          </output>
          <button
            type="button"
            aria-label="Previous match"
            disabled={!match.count}
            onClick={() => goToMatch(-1)}
          >
            <ChevronUp size={15} />
          </button>
          <button type="submit" aria-label="Next match" disabled={!match.count}>
            <ChevronDown size={15} />
          </button>
          <button
            type="button"
            aria-label="Close find"
            onClick={() => find(undefined)}
          >
            <X size={15} />
          </button>
        </form>
      )}
      <div className="read-body">
        {outline && (
          <nav aria-label="Document outline" onKeyDown={moveInOutline}>
            <p>{stats.paragraphs} paragraphs</p>
            {headings.length > 0 && (
              <>
                <button type="button" onClick={() => folds.current?.all(true)}>
                  Fold all
                </button>
                <button
                  type="button"
                  onClick={() => {
                    folds.current?.all(false);
                    fold([]);
                  }}
                >
                  Expand all
                </button>
              </>
            )}
            <button
              type="button"
              aria-pressed={organize}
              onClick={() => organizing(!organize)}
            >
              {organize ? "Done" : "Edit order"}
            </button>
            {organize && (
              <p>Drag a heading or press Alt + ↑ / ↓ to move a section.</p>
            )}
            {headings.map((h, i) => {
              if (hidden.has(h.id)) return null;
              return (
                <div key={h.id}>
                  {headings[i + 1]?.level > h.level && (
                    <button
                      type="button"
                      aria-label={`Toggle ${h.label}`}
                      aria-expanded={!collapsed.includes(h.id)}
                      onClick={() =>
                        fold(
                          collapsed.includes(h.id)
                            ? collapsed.filter((x) => x !== h.id)
                            : [...collapsed, h.id],
                        )
                      }
                    >
                      {collapsed.includes(h.id) ? "▸" : "▾"}
                    </button>
                  )}
                  <button
                    type="button"
                    data-heading=""
                    aria-current={active === h.id}
                    draggable={organize}
                    onDragStart={() => {
                      drag.current = i;
                    }}
                    onDragEnd={() => {
                      drag.current = null;
                    }}
                    onDragOver={(e) => {
                      if (organize) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      if (organize && drag.current !== null) {
                        e.preventDefault();
                        move(drag.current, i);
                        drag.current = null;
                      }
                    }}
                    onKeyDown={(e) => {
                      if (
                        !organize ||
                        !e.altKey ||
                        !["ArrowDown", "ArrowUp"].includes(e.key)
                      )
                        return;
                      e.preventDefault();
                      const step = e.key === "ArrowDown" ? 1 : -1;
                      let next = i + step;
                      while (headings[next]?.level > h.level) next += step;
                      move(i, next);
                    }}
                    style={{ paddingLeft: h.level * 10 }}
                    onClick={() => jump(h.id)}
                  >
                    {h.label}
                  </button>
                  <button
                    type="button"
                    aria-label={`Copy link to ${h.label}`}
                    onClick={() =>
                      void navigator.clipboard.writeText(
                        `${encodeURIComponent(name)}#${h.id}`,
                      )
                    }
                  >
                    #
                  </button>
                </div>
              );
            })}
          </nav>
        )}
        <div className="read-scroll" ref={scroller}>
          {showProperties && <FileProperties source={source} />}
          <article
            ref={article}
            data-numbers={prefs.numbers}
            style={{
              fontFamily: prefs.font,
              fontSize: prefs.size,
              lineHeight: prefs.line,
              maxWidth: prefs.width,
            }}
          />
        </div>
      </div>
      {note && (
        <div className="reader-note" role="status">
          {note}
        </div>
      )}
      {zoom && (
        <div
          className="copper-picture-overlay"
          role="dialog"
          aria-label="Image"
        >
          <PictureStage
            url={zoom}
            label="Enlarged preview"
            onClose={() => enlarge("")}
          />
        </div>
      )}
    </section>
  );
}
