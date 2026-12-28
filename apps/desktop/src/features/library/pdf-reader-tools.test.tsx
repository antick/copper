import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestPdfPage } from "@/features/library/pdf-page-requests";
import { PdfReader } from "@/features/library/pdf-reader";
import { SettingsProvider } from "@/features/settings/settings-provider";

type Handler = (event: unknown) => void;
interface FakeViewer {
  currentPageNumber: number;
  currentScaleValue: string;
  container: HTMLElement;
  bus: { dispatch: Handler2 };
}
type Handler2 = (name: string, event: unknown) => void;

const mocks = vi.hoisted(() => ({
  contents: "",
  save: vi.fn(),
  saveSettings: vi.fn(),
  settings: {} as Record<string, unknown>,
  viewers: [] as unknown[],
  numPages: 4,
  scale: 1,
  annotations: [] as unknown[],
  cancel: vi.fn(),
  drawing: undefined as Promise<void> | undefined,
  changed: (_event: { type: string; path: string }) => {},
}));
const viewer = (index = 0) => mocks.viewers[index] as FakeViewer;

/** Two columns on pages 1 and 2, a scan on page 3 and one line on page 4. */
const lines = (page: number) => {
  const line = (str: string, left: number, top: number) => ({
    str,
    dir: "ltr",
    width: 240,
    height: 10,
    fontName: "f",
    transform: [10, 0, 0, 10, left, 800 - top],
  });
  if (page === 3) return [];
  if (page === 4) return [line("last", 50, 100)];
  return [100, 120, 140].flatMap((top, row) => [
    line(`left ${row} of ${page}`, 50, top),
    line(`right ${row} of ${page}`, 320, top),
  ]);
};

vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  PasswordResponses: { NEED_PASSWORD: 1, INCORRECT_PASSWORD: 2 },
  getDocument: () => ({
    destroy: async () => undefined,
    promise: Promise.resolve({
      numPages: mocks.numPages,
      getOutline: async () => [
        { title: "Results", dest: "results", items: [] },
      ],
      getDestination: async (name: string) =>
        name === "results" ? [1, { name: "XYZ" }, 50, 700, null] : null,
      getPageIndex: async () => 1,
      getPage: async (number: number) => ({
        getTextContent: async () => ({ items: lines(number) }),
        getAnnotations: async () => mocks.annotations,
        getViewport: ({ scale }: { scale: number }) => ({
          width: 600 * scale,
          height: 800 * scale,
          transform: [scale, 0, 0, -scale, 0, 800 * scale],
          convertToViewportPoint: (x: number, y: number) => [
            x * scale,
            (800 - y) * scale,
          ],
        }),
        render: () => ({
          promise: mocks.drawing ?? Promise.resolve(),
          cancel: mocks.cancel,
        }),
      }),
    }),
  }),
}));
vi.mock("pdfjs-dist/web/pdf_viewer.mjs", () => {
  class EventBus {
    handlers = new Map<string, Handler[]>();
    on(name: string, handler: Handler) {
      this.handlers.set(name, [...(this.handlers.get(name) ?? []), handler]);
    }
    dispatch(name: string, event: unknown) {
      for (const handler of this.handlers.get(name) ?? []) handler(event);
    }
  }
  return {
    EventBus,
    PDFFindController: class {
      constructor({
        eventBus,
        linkService,
      }: {
        eventBus: EventBus;
        linkService: { viewer: FakeViewer };
      }) {
        // "pool" is on page 4, and nothing else is found.
        eventBus.on("find", (event) => {
          const found = (event as { query: string }).query === "pool";
          eventBus.dispatch("updatefindcontrolstate", {
            state: found ? 0 : 1,
            matchesCount: { current: Number(found), total: Number(found) },
          });
          if (found) linkService.viewer.currentPageNumber = 4;
        });
      }
    },
    PDFLinkService: class {
      viewer!: FakeViewer;
      history?: { pushCurrentPosition: () => void };
      setViewer(shown: FakeViewer) {
        this.viewer = shown;
      }
      setHistory(history: { pushCurrentPosition: () => void }) {
        this.history = history;
      }
      setDocument() {}
      async goToDestination(target: unknown) {
        this.history?.pushCurrentPosition();
        this.viewer.currentPageNumber = target === "results" ? 2 : 4;
      }
    },
    PDFViewer: class {
      container: HTMLElement;
      viewer: HTMLElement;
      bus: EventBus;
      pagesCount = 0;
      currentScaleValue = "";
      currentScale = 1;
      page = 1;
      constructor(options: {
        container: HTMLElement;
        viewer: HTMLElement;
        eventBus: EventBus;
      }) {
        this.container = options.container;
        this.viewer = options.viewer;
        this.bus = options.eventBus;
        mocks.viewers.push(this);
        // Pages are 1,000 pixels high and the view shows 500 of them.
        const top = () => this.container.scrollTop;
        const { container } = this;
        container.getBoundingClientRect = () =>
          ({ left: 0, top: 0, width: 800, height: 500 }) as DOMRect;
        this.viewer.getBoundingClientRect = () =>
          ({ left: 0, top: -top(), width: 800, height: 4000 }) as DOMRect;
      }
      get currentPageNumber() {
        return this.page;
      }
      set currentPageNumber(page: number) {
        // As the real viewer, it does not tell about the page it is on.
        if (page === this.page) return;
        this.page = page;
        this.container.scrollTop = (page - 1) * 1000 * mocks.scale;
        this.bus.dispatch("pagechanging", { pageNumber: page });
      }
      setDocument(pdf: { numPages: number } | null) {
        this.viewer.innerHTML = "";
        this.pagesCount = pdf?.numPages ?? 0;
        if (!pdf) {
          // As the real viewer, it starts again at the first page.
          this.page = 1;
          this.container.scrollTop = 0;
          return;
        }
        for (let page = 1; page <= pdf.numPages; page += 1) {
          const element = document.createElement("div");
          element.className = "page";
          element.dataset.pageNumber = String(page);
          element.innerHTML = `<canvas></canvas><div class="textLayer"><span>text of page ${page}</span></div>`;
          const { container } = this;
          element.getBoundingClientRect = () =>
            ({
              left: 0,
              top: (page - 1) * 1000 * mocks.scale - container.scrollTop,
              width: 800,
              height: 1000 * mocks.scale,
            }) as DOMRect;
          this.viewer.append(element);
        }
        this.bus.dispatch("pagesinit", {});
      }
    },
  };
});
vi.mock("@/lib/copper/events", async (original) => ({
  ...(await original<object>()),
  subscribeToVaultFs: (handler: typeof mocks.changed) => {
    mocks.changed = handler;
    return () => undefined;
  },
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    library: {
      findNote: async () => "Library/paper.md",
      createNote: vi.fn(),
    },
    files: {
      read: async () => [mocks.contents, { hash: "h1" }],
      readBinary: async () => new Uint8Array(),
      save: mocks.save,
    },
    search: { indexFile: async () => undefined },
    settings: {
      load: async () => mocks.settings,
      save: mocks.saveSettings,
    },
  },
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

beforeEach(() => {
  localStorage.clear();
  mocks.viewers = [];
  mocks.scale = 1;
  mocks.annotations = [];
  mocks.cancel.mockReset();
  mocks.drawing = undefined;
  mocks.settings = {};
  mocks.contents = "# Paper\n";
  mocks.save.mockReset().mockImplementation(async (_vault, _path, next) => {
    mocks.contents = next;
    return { hash: "h2" };
  });
  mocks.saveSettings.mockReset().mockImplementation(async (next) => {
    mocks.settings = next;
  });
  // There is no canvas here, so no page has photos.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  HTMLElement.prototype.scrollIntoView = () => undefined;
  HTMLElement.prototype.hasPointerCapture = () => false;
});

const button = (name: string | RegExp, index = 0) =>
  screen.getAllByRole("button", { name })[index];
const pageField = (index = 0) =>
  screen.getAllByLabelText("Page")[index] as HTMLInputElement;

async function setup() {
  const { container, unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsProvider>
        <PdfReader vaultId="v" path="Library/paper.pdf" />
      </SettingsProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByLabelText("Page")).toBeEnabled());
  await waitFor(() => expect(button("Contents")).toBeEnabled());
  return { container, unmount, user: userEvent.setup() };
}
const scrollTo = (top: number, index = 0) => {
  viewer(index).container.scrollTop = top;
  fireEvent.scroll(viewer(index).container);
};
/** Adds a link to a page, as pdf.js draws it. */
function addLink(id: string, href: string, page = 1) {
  const layer = document.createElement("div");
  layer.className = "annotationLayer";
  layer.innerHTML = `<section class="linkAnnotation" data-annotation-id="${id}"><a href="${href}">link</a></section>`;
  document.querySelector(`[data-page-number="${page}"]`)?.append(layer);
  return layer.querySelector("a") as HTMLAnchorElement;
}

describe("reading ruler", () => {
  const note = () =>
    [...document.querySelectorAll(".copper-pdf-pane > .sr-only")].at(-1)
      ?.textContent;
  const mark = () =>
    document.querySelector<HTMLElement>(".copper-pdf-ruler-line");
  const down = async (user: ReturnType<typeof userEvent.setup>, times = 1) => {
    for (let count = 0; count < times; count += 1)
      await user.keyboard("{ArrowDown}");
  };

  it("goes down one column, then the next, and on to the next page", async () => {
    const { user } = await setup();
    await user.click(button("Reading ruler"));
    await waitFor(() => expect(note()).toBe("Line 1 of 6, page 1"));
    expect(document.querySelectorAll(".copper-pdf-ruler-shade")).toHaveLength(
      5,
    );
    await down(user, 2);
    await waitFor(() => expect(note()).toBe("Line 3 of 6, page 1"));
    const left = Number.parseFloat(mark()?.style.left ?? "");
    const top = Number.parseFloat(mark()?.style.top ?? "");
    await user.click(button("Line down"));
    await waitFor(() => expect(note()).toBe("Line 4 of 6, page 1"));
    // The first line of the right column is higher and further right.
    expect(Number.parseFloat(mark()?.style.left ?? "")).toBeGreaterThan(left);
    expect(Number.parseFloat(mark()?.style.top ?? "")).toBeLessThan(top);
    await down(user, 3);
    await waitFor(() => expect(note()).toBe("Line 1 of 6, page 2"));
    expect(mark()?.closest(".page")).toHaveAttribute("data-page-number", "2");
    expect(viewer().container.scrollTop).toBeGreaterThan(700);
    await user.click(button("Line up"));
    await waitFor(() => expect(note()).toBe("Line 6 of 6, page 1"));
  });

  it("dims later pages, and nothing after Escape", async () => {
    const { user } = await setup();
    await user.click(button("Reading ruler"));
    await waitFor(() => expect(mark()).not.toBeNull());
    const later = () =>
      [...document.querySelectorAll<HTMLElement>(".copper-pdf-later")].map(
        (page) => page.dataset.pageNumber,
      );
    expect(later()).toEqual(["2", "3", "4"]);
    await user.keyboard("{Escape}");
    expect(mark()).toBeNull();
    expect(later()).toEqual([]);
    expect(button("Reading ruler")).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: "Line down" })).toBeNull();
  });

  it("says that a scanned page has no text and leaves it readable", async () => {
    const { user } = await setup();
    act(() => {
      viewer().currentPageNumber = 3;
    });
    await user.click(button("Reading ruler"));
    await waitFor(() =>
      expect(note()).toBe("Page 3 has no text for the ruler."),
    );
    expect(document.querySelector(".copper-pdf-hint")).toBeVisible();
    expect(mark()).toBeNull();
    expect(document.querySelector(".copper-pdf-later")).toBeNull();
    // It still goes on to the pages around it.
    await down(user);
    await waitFor(() => expect(note()).toBe("Line 1 of 1, page 4"));
    await down(user);
    await waitFor(() => expect(note()).toBe("This is the last line."));
    await user.keyboard("{ArrowUp}");
    await waitFor(() =>
      expect(note()).toBe("Page 3 has no text for the ruler."),
    );
  });

  it("goes on at the same page after the PDF changed on disk", async () => {
    const { user } = await setup();
    act(() => {
      viewer().currentPageNumber = 2;
    });
    await user.click(button("Reading ruler"));
    await waitFor(() => expect(note()).toBe("Line 1 of 6, page 2"));
    act(() => mocks.changed({ type: "modified", path: "Library/paper.pdf" }));
    await waitFor(() => expect(pageField()).toBeDisabled());
    await waitFor(() => expect(pageField()).toBeEnabled());
    await waitFor(() => expect(note()).toBe("Line 1 of 6, page 2"));
    expect(mark()?.closest(".page")).toHaveAttribute("data-page-number", "2");
    expect(
      [...document.querySelectorAll<HTMLElement>(".copper-pdf-later")].map(
        (page) => page.dataset.pageNumber,
      ),
    ).toEqual(["3", "4"]);
  });

  it("stays on its line after a new zoom drew the page again", async () => {
    const { user } = await setup();
    await user.click(button("Reading ruler"));
    await down(user);
    await waitFor(() => expect(note()).toBe("Line 2 of 6, page 1"));
    const top = mark()?.style.top;
    mark()?.closest(".copper-pdf-ruler")?.remove();
    mocks.scale = 2;
    act(() => viewer().bus.dispatch("scalechanging", { scale: 2 }));
    expect(mark()?.style.top).toBe(top);
    act(() => viewer().bus.dispatch("pagerendered", { pageNumber: 1 }));
    expect(document.querySelectorAll(".copper-pdf-ruler")).toHaveLength(1);
  });

  it("starts at the text on screen after the user went elsewhere", async () => {
    const { user } = await setup();
    await user.click(button("Reading ruler"));
    await waitFor(() => expect(note()).toBe("Line 1 of 6, page 1"));
    act(() => {
      viewer().currentPageNumber = 2;
    });
    await down(user);
    await waitFor(() => expect(note()).toBe("Line 1 of 6, page 2"));
  });

  it("goes on where only the empty end of a page is on screen", async () => {
    const { user } = await setup();
    await user.click(button("Reading ruler"));
    await waitFor(() => expect(note()).toBe("Line 1 of 6, page 1"));
    scrollTo(400);
    await user.keyboard("{ArrowUp}");
    await waitFor(() => expect(note()).toBe("Line 6 of 6, page 1"));
    scrollTo(400);
    await down(user);
    await waitFor(() => expect(note()).toBe("Line 1 of 6, page 2"));
    expect(viewer().container.scrollTop).toBeGreaterThan(400);
  });

  it("leaves the arrow keys to fields", async () => {
    const { user } = await setup();
    await user.click(button("Reading ruler"));
    await waitFor(() => expect(note()).toBe("Line 1 of 6, page 1"));
    await user.click(screen.getByLabelText("Find in PDF"));
    await user.keyboard("{ArrowDown}{Escape}");
    expect(note()).toBe("Line 1 of 6, page 1");
    expect(button("Reading ruler")).toHaveAttribute("aria-pressed", "true");
  });
});

describe("dark pages", () => {
  it("keeps the choice for every PDF", async () => {
    const { user, container } = await setup();
    expect(container.querySelector("[data-dark-pages]")).toBeNull();
    await user.click(button("Dark pages"));
    await waitFor(() =>
      expect(mocks.saveSettings).toHaveBeenCalledWith(
        expect.objectContaining({ darkPdfPages: true }),
      ),
    );
    expect(container.querySelector("[data-dark-pages]")).not.toBeNull();
    expect(button("Dark pages")).toHaveAttribute("aria-pressed", "true");
    // The pages that are already drawn learn where their photos are.
    await waitFor(() =>
      expect(
        document
          .querySelector<HTMLElement>(".page")
          ?.style.getPropertyValue("--copper-pdf-photos"),
      ).toContain("linear-gradient"),
    );
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("goes back and says so when the choice can't be saved", async () => {
    mocks.saveSettings.mockRejectedValue(new Error("full"));
    const { user, container } = await setup();
    await user.click(button("Dark pages"));
    expect(
      await screen.findAllByText("Couldn’t save the choice for dark pages."),
    ).not.toHaveLength(0);
    await waitFor(() =>
      expect(container.querySelector("[data-dark-pages]")).toBeNull(),
    );
  });
});

describe("back and forward", () => {
  it("returns to the position before a contents entry, and forward again", async () => {
    const { user } = await setup();
    expect(button("Back in this PDF")).toBeDisabled();
    scrollTo(300);
    await user.click(button("Contents"));
    await user.click(button(/Results/));
    expect(pageField()).toHaveValue("2");
    await user.click(button("Back to page 1"));
    expect(viewer().container.scrollTop).toBe(300);
    expect(pageField()).toHaveValue("1");
    expect(button("Back in this PDF")).toBeDisabled();
    await user.click(button("Forward to page 2"));
    expect(viewer().container.scrollTop).toBe(1000);
  });

  it("does the same with the keys, also from the page field", async () => {
    const { user } = await setup();
    await user.clear(pageField());
    await user.type(pageField(), "4{Enter}");
    expect(viewer().currentPageNumber).toBe(4);
    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(viewer().currentPageNumber).toBe(1);
    await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
    expect(viewer().currentPageNumber).toBe(4);
  });

  it("takes all matches of a search as one jump, and no match as none", async () => {
    const { user } = await setup();
    scrollTo(200);
    const field = screen.getByLabelText("Find in PDF");
    await user.type(field, "po");
    expect(button("Back in this PDF")).toBeDisabled();
    await user.type(field, "ol{Enter}{Enter}");
    expect(viewer().currentPageNumber).toBe(4);
    await user.click(button("Back to page 1"));
    expect(viewer().container.scrollTop).toBe(200);
    expect(button("Back in this PDF")).toBeDisabled();
  });

  it("remembers jumps from highlights and from links in notes", async () => {
    mocks.contents =
      "# Paper\n\n> text of page 2\n> [p. 2](paper.pdf#page=2)\n";
    const { user } = await setup();
    await user.click(
      await screen.findByRole("button", { name: "Highlights (1)" }),
    );
    await user.click(button(/^text of page 2/));
    act(() =>
      requestPdfPage({ vaultId: "v", path: "Library/paper.pdf", page: 4 }),
    );
    await user.click(button("Back to page 2"));
    await user.click(button("Back to page 1"));
    expect(viewer().currentPageNumber).toBe(1);
  });

  it("does not take scrolling or a wrong page as a jump", async () => {
    const { user } = await setup();
    scrollTo(1500);
    act(() => viewer().bus.dispatch("pagechanging", { pageNumber: 2 }));
    await user.clear(pageField());
    await user.type(pageField(), "x{Enter}");
    expect(pageField()).toHaveValue("2");
    expect(button("Back in this PDF")).toBeDisabled();
  });
});

describe("two places", () => {
  it("opens beside, with a page and a history of its own", async () => {
    const { user } = await setup();
    scrollTo(300);
    await user.click(button("Second place"));
    await waitFor(() => expect(mocks.viewers).toHaveLength(2));
    expect(screen.getByRole("region", { name: "Reading" })).toBeVisible();
    // It starts at the same place.
    await waitFor(() => expect(viewer(1).container.scrollTop).toBe(300));
    await user.clear(pageField(1));
    await user.type(pageField(1), "4{Enter}");
    expect(viewer(1).currentPageNumber).toBe(4);
    expect(viewer(0).container.scrollTop).toBe(300);
    const reference = screen.getByRole("region", { name: "Reference" });
    expect(
      within(reference).getByRole("button", { name: "Back to page 1" }),
    ).toBeEnabled();
    expect(button("Back in this PDF")).toBeDisabled();
    // The next start of the reader is where the first side was.
    expect(localStorage.getItem("pdf:v:Library/paper.pdf")).not.toBe("4");
  });

  it("sends the contents to the side in use and closes again", async () => {
    const { user } = await setup();
    await user.click(button("Second place"));
    await waitFor(() => expect(mocks.viewers).toHaveLength(2));
    await user.click(pageField(1));
    await user.click(button("Contents"));
    // The button is in the first side, so that one is in use now.
    await user.click(pageField(1));
    await user.click(button(/Results/));
    expect(viewer(1).currentPageNumber).toBe(2);
    expect(viewer(0).currentPageNumber).toBe(1);
    await user.click(button("Close second place"));
    expect(screen.getAllByLabelText("Page")).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Pages" })).toHaveFocus();
    await user.click(button(/Results/));
    expect(viewer(0).currentPageNumber).toBe(2);
  });

  it("marks the chapter of the second place when it opens again", async () => {
    const { user } = await setup();
    await user.click(button("Contents"));
    await user.click(button("Second place"));
    await waitFor(() => expect(mocks.viewers).toHaveLength(2));
    await user.click(pageField(1));
    const chapter = () => button(/Results/).getAttribute("aria-current");
    await user.clear(pageField(1));
    await user.type(pageField(1), "4{Enter}");
    expect(chapter()).not.toBeNull();
    await user.click(button("Close second place"));
    await user.click(button("Second place"));
    await waitFor(() => expect(mocks.viewers).toHaveLength(3));
    await user.click(pageField(1));
    expect(chapter()).toBeNull();
  });

  it("has a divider that the keyboard moves", async () => {
    const { user } = await setup();
    await user.click(button("Second place"));
    const divider = screen.getByRole("separator", {
      name: "Resize the two places",
    });
    expect(divider).toHaveAttribute("aria-valuenow", "50");
    divider.focus();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(Number(divider.getAttribute("aria-valuenow"))).toBeLessThan(50);
  });
});

describe("link previews", () => {
  const preview = () => document.querySelector(".copper-pdf-preview");

  beforeEach(() => {
    mocks.annotations = [
      { id: "a", dest: "results" },
      { id: "b", url: "https://example.com/tides" },
      { id: "c", dest: "nowhere" },
    ];
  });

  it("shows the place after a rest, and the page does not move", async () => {
    const { user } = await setup();
    const link = addLink("a", "#results");
    await user.hover(link);
    expect(preview()).toBeNull();
    expect(
      await screen.findByRole("img", { name: "Part of page 2" }),
    ).toBeInTheDocument();
    expect(viewer().container.scrollTop).toBe(0);
    await user.click(button("Go to page"));
    expect(preview()).toBeNull();
    expect(viewer().currentPageNumber).toBe(2);
    expect(button("Back to page 1")).toBeEnabled();
  });

  it("opens the place beside and leaves this side alone", async () => {
    const { user } = await setup();
    scrollTo(150);
    await user.hover(addLink("a", "#results"));
    await user.click(
      await screen.findByRole("button", { name: "Open beside" }),
    );
    await waitFor(() => expect(viewer(1).currentPageNumber).toBe(2));
    expect(viewer(0).container.scrollTop).toBe(150);
    // The place where it opened is not a jump.
    await waitFor(() => expect(button("Back in this PDF", 1)).toBeDisabled());
  });

  it("opens at the link again after the second place was closed", async () => {
    const { user } = await setup();
    await user.click(button("Second place"));
    await waitFor(() => expect(mocks.viewers).toHaveLength(2));
    await user.clear(pageField(1));
    await user.type(pageField(1), "4{Enter}");
    await user.click(button("Close second place"));
    await user.hover(addLink("a", "#results"));
    await user.click(
      await screen.findByRole("button", { name: "Open beside" }),
    );
    await waitFor(() => expect(mocks.viewers).toHaveLength(3));
    await waitFor(() => expect(viewer(2).currentPageNumber).toBe(2));
  });

  it("works from the keyboard: Tab to the actions, Escape to the link", async () => {
    const { user } = await setup();
    const link = addLink("a", "#results");
    act(() => link.focus());
    await screen.findByRole("button", { name: "Go to page" });
    await user.tab();
    expect(button("Go to page")).toHaveFocus();
    await user.tab({ shift: true });
    expect(link).toHaveFocus();
    await user.tab();
    await user.keyboard("{Escape}");
    expect(preview()).toBeNull();
    expect(link).toHaveFocus();
  });

  it("shows the address of a web link as text", async () => {
    const { user } = await setup();
    await user.hover(addLink("b", "https://example.com/tides"));
    expect(
      await screen.findByText("https://example.com/tides"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go to page" })).toBeNull();
    // An address that is only written on the page has no entry in the file.
    await user.hover(addLink("inferred_1", "https://example.com/written"));
    expect(
      await screen.findByText("https://example.com/written"),
    ).toBeInTheDocument();
  });

  it("stops drawing when it closes", async () => {
    mocks.drawing = new Promise(() => undefined);
    const { user } = await setup();
    await user.hover(addLink("a", "#results"));
    await screen.findByRole("img", { name: "Part of page 2" });
    expect(mocks.cancel).not.toHaveBeenCalled();
    scrollTo(20);
    await waitFor(() => expect(mocks.cancel).toHaveBeenCalled());
    expect(preview()).toBeNull();
  });

  it("keeps its actions when the picture fails, and skips dead links", async () => {
    mocks.drawing = Promise.reject(new Error("broken"));
    mocks.drawing.catch(() => undefined);
    const { user } = await setup();
    await user.hover(addLink("a", "#results"));
    expect(
      await screen.findByText("This part of the page could not be drawn."),
    ).toBeInTheDocument();
    expect(button("Go to page")).toBeEnabled();
    const dead = addLink("c", "#nowhere");
    await user.hover(dead);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(preview()).toBeNull();
  });

  it("does not open for a pointer that only passes", async () => {
    const { user } = await setup();
    const link = addLink("a", "#results");
    await user.hover(link);
    await user.unhover(link);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(preview()).toBeNull();
  });
});

describe("colors", () => {
  const TWO =
    "# Paper\n\n> text of page 1\n> [p. 1](paper.pdf#page=1)\n\n> page 2\n> [p. 2](paper.pdf#page=2&color=blue)\n";

  it("saves a highlight in the chosen color and offers it again", async () => {
    const { user } = await setup();
    const text = document.querySelector(".textLayer span")?.firstChild as Text;
    const select = () => {
      window.getSelection()?.setBaseAndExtent(text, 0, text, 4);
      fireEvent.mouseUp(viewer().container);
    };
    select();
    await user.click(await screen.findByRole("radio", { name: "Green" }));
    await user.click(button("Highlight"));
    await waitFor(() =>
      expect(mocks.contents).toContain(
        "> text\n> [p. 1](paper.pdf#page=1&color=green)",
      ),
    );
    select();
    expect(await screen.findByRole("radio", { name: "Green" })).toBeChecked();
  });

  it("changes the color later and touches nothing else in the note", async () => {
    mocks.contents = TWO;
    const { user } = await setup();
    await user.click(
      await screen.findByRole("button", { name: "Highlights (2)" }),
    );
    await user.click(button("Color: Yellow"));
    await user.click(
      await screen.findByRole("menuitemradio", { name: "Pink" }),
    );
    await waitFor(() => expect(mocks.save).toHaveBeenCalled());
    expect(mocks.contents).toBe(TWO.replace("#page=1)", "#page=1&color=pink)"));
    expect(
      await screen.findByRole("button", { name: "Color: Pink" }),
    ).toBeEnabled();
  });

  it("says why a color can't be changed", async () => {
    mocks.contents = TWO;
    mocks.save.mockRejectedValue(new Error("Changed on disk"));
    const { user } = await setup();
    await user.click(
      await screen.findByRole("button", { name: "Highlights (2)" }),
    );
    await user.click(button("Color: Blue"));
    await user.click(
      await screen.findByRole("menuitemradio", { name: "Green" }),
    );
    expect(
      await screen.findAllByText("Couldn’t change the color: Changed on disk"),
    ).not.toHaveLength(0);
    expect(mocks.contents).toBe(TWO);
  });

  it("filters the list by color", async () => {
    mocks.contents = TWO;
    const { user } = await setup();
    await user.click(
      await screen.findByRole("button", { name: "Highlights (2)" }),
    );
    const list = screen.getByRole("complementary", { name: "Highlights" });
    expect(button("Green (0)")).toBeDisabled();
    await user.click(button("Yellow (1)"));
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("page 2")).toBeInTheDocument();
    await user.click(button("Blue (1)"));
    expect(list).toHaveTextContent("No highlights in these colors.");
    await user.click(button("Yellow (1)"));
    expect(within(list).getByText("text of page 1")).toBeInTheDocument();
  });
});

it("leads to the place in use after a color was changed", async () => {
  mocks.contents = "# Paper\n\n> text of page 2\n> [p. 2](paper.pdf#page=2)\n";
  const { user } = await setup();
  await user.click(button("Second place"));
  await waitFor(() => expect(mocks.viewers).toHaveLength(2));
  await user.click(
    await screen.findByRole("button", { name: "Highlights (1)" }),
  );
  await user.click(pageField(1));
  await user.click(button("Color: Yellow"));
  await user.click(await screen.findByRole("menuitemradio", { name: "Pink" }));
  await screen.findByRole("button", { name: "Color: Pink" });
  await user.click(button(/^text of page 2/));
  expect(viewer(1).currentPageNumber).toBe(2);
  expect(viewer(0).currentPageNumber).toBe(1);
});
