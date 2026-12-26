import {
  type ExportLook,
  noteTitle,
  wrapDocument,
} from "@/reader/export-document";

export interface SitePage {
  /** Path inside the folder of the website. */
  path: string;
  html: string;
}

/** A name that every web server and system can use. */
const safeName = (name: string) =>
  name
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}._ -]+/gu, " ")
    .trim()
    .replace(/\s+/g, "-") || "note";

/** Where each note goes, without two notes in one place. */
export function sitePaths(paths: readonly string[]): Map<string, string> {
  const taken = new Set(["index.html"]);
  return new Map(
    paths.map((path) => {
      const parts = path.split("/").slice(0, -1).map(safeName);
      const name = safeName(noteTitle(path));
      let page = "";
      for (let count = 1; !page || taken.has(page.toLowerCase()); count += 1)
        page = [...parts, `${name}${count > 1 ? `-${count}` : ""}.html`].join(
          "/",
        );
      taken.add(page.toLowerCase());
      return [path, page];
    }),
  );
}

/** The address of a page from another page, for any place of the website. */
export function pageLink(from: string, to: string): string {
  const up = from.split("/").length - 1;
  return `${"../".repeat(up)}${to.split("/").map(encodeURIComponent).join("/")}`;
}

const SITE_STYLES = `
.site { display: grid; grid-template-columns: 15rem minmax(0, 1fr); gap: 3rem; max-width: 68rem; margin: 0 auto; padding: 2rem 1.5rem; }
.site-pages { font: 14px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
.site-pages ul { list-style: none; margin: 0; padding: 0; }
.site-pages a { display: block; padding: 0.15em 0; text-decoration: none; }
.site-pages a[aria-current] { font-weight: 600; }
.site-pages .home { margin-bottom: 1em; font-weight: 600; }
@media (max-width: 48rem) { .site { display: block; } .site-pages { margin-bottom: 2rem; } }
@media print { .site { display: block; } .site-pages { display: none; } }
`;

/** One page for each note, with the same list of pages beside all of them. */
export function buildSite(
  title: string,
  notes: readonly { path: string; label: string; article: HTMLElement }[],
  look: ExportLook = "page",
): SitePage[] {
  const places = sitePaths(notes.map(({ path }) => path));
  const wrap = (page: string, name: string, article: HTMLElement) => {
    const site = document.createElement("div");
    site.className = "site";
    const nav = document.createElement("nav");
    nav.className = "site-pages";
    nav.setAttribute("aria-label", "Pages");
    const add = (parent: Element, text: string, to: string) => {
      const link = document.createElement("a");
      link.textContent = text;
      link.setAttribute("href", pageLink(page, to));
      if (to === page) link.setAttribute("aria-current", "page");
      parent.append(link);
      return link;
    };
    add(nav, title, "index.html").className = "home";
    const list = document.createElement("ul");
    for (const note of notes) {
      const item = document.createElement("li");
      add(item, note.label, places.get(note.path) ?? "");
      list.append(item);
    }
    nav.append(list);
    const main = document.createElement("main");
    main.append(article);
    site.append(nav, main);
    return {
      path: page,
      html: wrapDocument(name, site.outerHTML, look).replace(
        "</style>",
        `body { max-width: none; margin: 0; padding: 0; }${SITE_STYLES}</style>`,
      ),
    };
  };
  const home = document.createElement("article");
  const heading = document.createElement("h1");
  heading.textContent = title;
  const list = document.createElement("ul");
  for (const note of notes) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.textContent = note.label;
    link.setAttribute(
      "href",
      pageLink("index.html", places.get(note.path) ?? ""),
    );
    item.append(link);
    list.append(item);
  }
  home.append(heading, list);
  return [
    wrap("index.html", title, home),
    ...notes.map(({ path, label, article }) =>
      wrap(places.get(path) ?? "", label, article),
    ),
  ];
}
