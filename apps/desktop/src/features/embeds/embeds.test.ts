import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type EmbedView, noteEmbed } from "@/features/embeds/embed-view";
import { notePart } from "@/features/embeds/note-part";
import { buildExportDocument } from "@/reader/export-document";
// An embed imports these when it first shows a file. Loading them with this test
// file keeps that work out of the time that a test waits for the embed.
import "@/features/embeds/file-embed";
import "@/features/embeds/react-view";

const mocks = vi.hoisted(() => ({ read: vi.fn(), tree: vi.fn() }));
vi.mock("@/lib/copper", () => ({
  copper: { properties: mocks, files: mocks },
}));

const NOTE = `# Harbor

Intro.

## Opening hours

Open from May. ^hours

- Ferry
  - The **night** ferry ^ferry

### Winter

Closed.

## Tickets

Ten euro.
`;

describe("part of a note", () => {
  it("cuts out a section with its smaller headings", () => {
    expect(notePart(NOTE, "Opening hours")).toMatch(
      /^## Opening hours[\s\S]*Closed\.\n$/,
    );
    expect(notePart(NOTE, "opening-hours")).toBe(
      notePart(NOTE, "Opening hours"),
    );
    expect(notePart(NOTE, "Tickets")).toBe("## Tickets\n\nTen euro.\n");
    expect(notePart(NOTE, "Missing")).toBeNull();
  });
  it("cuts out one paragraph", () => {
    expect(notePart(NOTE, "^hours")).toBe("Open from May. ^hours");
    expect(notePart(NOTE, "^ferry")).toBe("- The **night** ferry ^ferry");
    expect(notePart(NOTE, "^gone")).toBeNull();
  });
});

describe("embed", () => {
  let client: QueryClient;
  let files: Record<string, string>;
  const views: EmbedView[] = [];
  const open = vi.fn();
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    files = { "Harbor.md": NOTE };
    open.mockReset();
    mocks.read.mockImplementation(async (_vault: string, path: string) => {
      if (!(path in files)) throw new Error("gone");
      return { raw: "", body: files[path], values: {} };
    });
  });
  afterEach(() => {
    for (const view of views.splice(0)) view.destroy();
  });
  function embed(target: string, path = "Trip.md") {
    const view = noteEmbed(target, {
      vaultId: "v",
      path,
      client,
      resolve: async (note) => {
        const file = `${note}.md`;
        return file in files ? file : null;
      },
      file: async (_from, name) => (name === "Fares.pdf" ? name : undefined),
      open,
      image: async () => undefined,
    });
    views.push(view);
    document.body.replaceChildren(view.dom);
    return view.dom;
  }

  it("shows a section, leads to it and follows changes", async () => {
    const dom = embed("Harbor#Tickets");
    await vi.waitFor(() => expect(dom.textContent).toContain("Ten euro."));
    expect(dom.textContent).not.toContain("Intro");
    // Its headings are not part of the note around it.
    expect(dom.querySelector("h2")).toBeNull();
    expect(dom.querySelector('[role="heading"]')?.textContent).toBe("Tickets");
    expect(dom.querySelector("[id]")).toBeNull();
    dom.querySelector<HTMLElement>(".note-embed-source")?.click();
    expect(open).toHaveBeenCalledWith("Harbor.md", "Tickets");
    files["Harbor.md"] = NOTE.replace("Ten", "Twelve");
    await client.invalidateQueries({ queryKey: ["vault", "v", "notes"] });
    await vi.waitFor(() => expect(dom.textContent).toContain("Twelve euro."));
    files["Harbor.md"] = "# Harbor";
    await client.invalidateQueries({ queryKey: ["vault", "v", "notes"] });
    await vi.waitFor(() =>
      expect(dom.textContent).toContain("There is no heading “Tickets”"),
    );
  });

  it("follows a link to a file that is not a note", async () => {
    files["Harbor.md"] = "See [[Fares.pdf#page=3]]";
    const dom = embed("Harbor");
    await vi.waitFor(() => expect(dom.querySelector("a")).not.toBeNull());
    dom.querySelector("a")?.click();
    await vi.waitFor(() =>
      expect(open).toHaveBeenCalledWith("Fares.pdf", "page=3"),
    );
  });

  it("says when the note is missing", async () => {
    const dom = embed("Nowhere");
    await vi.waitFor(() =>
      expect(dom.textContent).toBe("There is no note named “Nowhere”."),
    );
  });

  it("shows a note with a name like that of another file", async () => {
    mocks.tree.mockResolvedValue({ name: "", path: "", children: [] });
    files["Node.js.md"] = "## Install\n\nWith a package.\n\n## Use\n\nRun it.";
    const dom = embed("Node.js#Install");
    await vi.waitFor(() => expect(dom.textContent).toContain("With a package"));
    expect(dom.textContent).not.toContain("Run it.");
    dom.querySelector<HTMLElement>(".note-embed-source")?.click();
    expect(open).toHaveBeenCalledWith("Node.js.md", "Install");
    const missing = embed("Vue.js");
    await vi.waitFor(() =>
      expect(missing.textContent).toBe("There is no file named “Vue.js”."),
    );
  });

  it("follows a note that goes away and comes back", async () => {
    const change = () =>
      client.invalidateQueries({ queryKey: ["vault", "v", "notes"] });
    const dom = embed("Harbor#Tickets");
    await vi.waitFor(() => expect(dom.textContent).toContain("Ten euro."));
    delete files["Harbor.md"];
    await change();
    await vi.waitFor(() =>
      expect(dom.textContent).toBe("There is no note named “Harbor”."),
    );
    files["Harbor.md"] = NOTE;
    await change();
    await vi.waitFor(() => expect(dom.textContent).toContain("Ten euro."));
    expect(dom.querySelector(".note-embed-source")?.textContent).toBe(
      "Harbor › Tickets",
    );
    mocks.read.mockRejectedValueOnce(new Error("locked"));
    await change();
    await vi.waitFor(() =>
      expect(dom.textContent).toContain("This note can’t be read."),
    );
  });

  it("keeps footnotes inside the embed", async () => {
    files["Harbor.md"] = "Open[^1]\n\n[^1]: From May";
    const dom = embed("Harbor");
    await vi.waitFor(() => expect(dom.textContent).toContain("From May"));
    expect(dom.querySelector(".footnote-ref")?.textContent).toBe("[1]");
    expect(dom.querySelector("a")).toBeNull();
  });

  it("does not repeat notes that show each other", async () => {
    files["A.md"] = "Text of A\n\n![[B]]";
    files["B.md"] = "Text of B\n\n![[A]]";
    const dom = embed("B", "A.md");
    await vi.waitFor(() =>
      expect(dom.querySelector(".note-embed-link")).toBeTruthy(),
    );
    expect(dom.textContent?.replace(/\s/g, "")).toBe("TextofBAB");
    expect(dom.querySelectorAll(".note-embed")).toHaveLength(1);
  });

  it("puts the text of notes into an export", async () => {
    const image = async () => undefined;
    const html = await buildExportDocument({
      title: "Trip",
      path: "Trip.md",
      source: "# Trip\n\n![[Harbor#^hours]]\n\n![[Gone]] ![[Harbor]]\n",
      image,
      note: async (name) =>
        name === "Harbor"
          ? { path: "Harbor.md", source: NOTE, image }
          : undefined,
    });
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("blockquote.embed")?.textContent?.trim()).toBe(
      "Open from May.",
    );
    // An embed in a line of text stays a name.
    expect(doc.querySelectorAll("blockquote.embed")).toHaveLength(1);
    expect(doc.body.textContent).toContain("Gone Harbor");
  });
});
