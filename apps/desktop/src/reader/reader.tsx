import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { renderedHeading } from "../features/editor/heading-resolver";
import { equationPeeks } from "./equations";
import type { ExportFormat } from "./export-document";
import {
  diagram,
  moveSection,
  renderDocument,
  type SectionSwap,
} from "./render";
import { sectionFolds } from "./sections";
import { share } from "./share";
import "./reader.css";

const defaults = { font: "Inter Variable", size: 17, line: 1.7, width: 780 };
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
}: {
  track?: (
    scroll: HTMLElement,
    reveal: (node: HTMLElement) => void,
    source: string,
  ) => () => void;
  beforeJump?: () => void;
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
  const [organize, organizing] = useState(false);
  function move(from: number, to: number) {
    const updated = moveSection(source, from, to, reorder);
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
  const [zoom, enlarge] = useState("");
  const callbacks = useRef({ image, link, track, beforeJump });
  callbacks.current = { image, link, track, beforeJump };
  const jump = useCallback(
    (id: string, initial = false, link?: HTMLAnchorElement) => {
      const root = article.current;
      if (!root || !id) return;
      // Footnotes and note headings can both be named fn1 or fnref1.
      const selector = link?.closest(".footnote-ref")
        ? ".footnote-item"
        : link?.classList.contains("footnote-backref")
          ? ".footnote-ref a"
          : "[id]";
      const node =
        [...root.querySelectorAll(selector)].find((node) => node.id === id) ??
        renderedHeading(
          root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"),
          id,
        );
      if (!node) return;
      if (!initial) callbacks.current.beforeJump?.();
      folds.current?.reveal(node);
      node.scrollIntoView({ block: "start" });
      if (
        node instanceof HTMLElement &&
        node.classList.contains("katex-block")
      ) {
        node.tabIndex = -1;
        node.focus({ preventScroll: true });
      }
    },
    [],
  );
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
  useLayoutEffect(() => {
    const root = article.current,
      scroll = scroller.current;
    if (!root || !scroll) return;
    const key = `read:${identity}`;
    let live = true;
    const urls: string[] = [];
    let hidePeek: (() => void) | undefined;
    try {
      const { fragment, headings } = renderDocument(source, {
        sourceLines: !!callbacks.current.track,
      });
      root.replaceChildren(fragment);
      index(headings);
      count({
        words: root.textContent?.match(/\S+/g)?.length ?? 0,
        paragraphs: root.querySelectorAll("p").length,
      });
      folds.current = sectionFolds(root);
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
          })
          .catch(() => {
            img.title = "Image unavailable";
          });
      }
      for (const code of root.querySelectorAll("pre > code")) {
        if (code.classList.contains("language-mermaid"))
          void diagram(code).catch(() => {
            code.setAttribute("title", "Unable to render diagram");
          });
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Copy";
        button.onclick = () =>
          void navigator.clipboard
            .writeText(code.textContent ?? "")
            .then(() => report("Code copied"))
            .catch((e) => report(String(e)));
        code.before(button);
      }
      for (const a of root.querySelectorAll("a")) {
        a.onclick = (e) => {
          e.preventDefault();
          const href = a.getAttribute("href");
          if (!href) return;
          if (href.startsWith("#"))
            jump(decodeURIComponent(href.slice(1)), false, a);
          else if (/^https?:/i.test(href)) {
            if (window.viewer) void window.viewer.request("external", "", href);
          } else callbacks.current.link(href);
        };
      }
    } catch (error) {
      root.textContent = source;
      report(String(error));
    }
    scroll.scrollTop = Number(localStorage.getItem(key) ?? 0);
    if (anchor) jump(anchor, true);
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
      folds.current = null;
      live = false;
      scroll.removeEventListener("scroll", update);
      localStorage.setItem(key, String(scroll.scrollTop));
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [source, identity, anchor, jump]);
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
                min={[13, 1.2, 500][i]}
                max={[28, 2.2, 1200][i]}
                step={[1, 0.1, 20][i]}
                value={prefs[key]}
                onChange={(e) =>
                  set({ ...prefs, [key]: Number(e.target.value) })
                }
              />
            </label>
          ))}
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
            (
              window as unknown as Window & {
                find: (
                  text: string,
                  match: boolean,
                  back: boolean,
                  wrap: boolean,
                ) => boolean;
              }
            ).find(query, false, false, true);
          }}
        >
          <input
            autoFocus
            aria-label="Find in document"
            type="search"
            value={query}
            onChange={(e) => find(e.target.value)}
          />
          <button type="submit">Next</button>
          <button type="button" onClick={() => find(undefined)}>
            Close
          </button>
        </form>
      )}
      <div className="read-body">
        {outline && (
          <nav aria-label="Document outline">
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
          <article
            ref={article}
            style={{
              fontFamily: prefs.font,
              fontSize: prefs.size,
              lineHeight: prefs.line,
              maxWidth: prefs.width,
            }}
          />
        </div>
      </div>
      {zoom && (
        <button
          type="button"
          className="read-zoom"
          aria-label="Close image"
          onClick={() => enlarge("")}
        >
          <img src={zoom} alt="Enlarged preview" />
        </button>
      )}
    </section>
  );
}
