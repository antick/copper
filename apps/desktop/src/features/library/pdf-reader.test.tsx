import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NOTE_MOVED_EVENT } from "@/features/editor/note-moved";
import { requestPdfPage } from "@/features/library/pdf-page-requests";
import { PdfReader } from "@/features/library/pdf-reader";

const mocks = vi.hoisted(() => ({
  note: null as string | null,
  contents: "",
  createNote: vi.fn(),
  save: vi.fn(),
  open: undefined as Promise<void> | undefined,
  viewer: undefined as
    | { currentPageNumber: number; currentScaleValue: string }
    | undefined,
  readBinary: vi.fn(),
  fs: undefined as ((event: unknown) => void) | undefined,
  resize: () => {},
  outline: null as unknown[] | null,
  getDocument: vi.fn(),
  goTo: vi.fn(),
  find: vi.fn(),
  renderPage: vi.fn(() => ({ promise: Promise.resolve() })),
  picture: vi.fn(async () => "attachments/area.png"),
  task: undefined as
    | {
        onPassword: (
          update: (password: string) => void,
          reason: number,
        ) => void;
      }
    | undefined,
}));
const PAGE = "The cat sat. The cat ran.";
// pdf.js needs a real canvas, so the page and its text layer are drawn here.
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  PasswordResponses: { NEED_PASSWORD: 1, INCORRECT_PASSWORD: 2 },
  getDocument: (options: unknown) => {
    mocks.getDocument(options);
    const task = {
      onPassword: undefined as unknown,
      promise: undefined as unknown,
      destroy: async () => undefined,
    };
    mocks.task = task as typeof mocks.task;
    task.promise = Promise.resolve(mocks.open).then(() => ({
      numPages: 2,
      getOutline: async () => mocks.outline,
      getDestination: async () => [{ num: 7 }],
      getPageIndex: async () => 1,
      getPage: async () => ({
        getTextContent: async () => ({ items: [{ str: PAGE }] }),
        getViewport: ({ scale }: { scale: number }) => ({
          width: 600 * scale,
          height: 800 * scale,
        }),
        render: mocks.renderPage,
      }),
    }));
    return task;
  },
}));
vi.mock("pdfjs-dist/web/pdf_viewer.mjs", () => ({
  EventBus: class {
    handlers = new Map<string, (event: unknown) => void>();
    on(name: string, handler: (event: unknown) => void) {
      this.handlers.set(name, handler);
    }
    dispatch(name: string, event: unknown) {
      if (name === "find") mocks.find(event);
      this.handlers.get(name)?.(event);
    }
  },
  PDFFindController: class {},
  PDFLinkService: class {
    setViewer() {}
    goToDestination = mocks.goTo;
    setDocument() {}
  },
  PDFViewer: class {
    viewer: HTMLElement;
    bus: { dispatch: (name: string, event: unknown) => void };
    pagesCount = 0;
    currentPageNumber = 1;
    currentScaleValue = "";
    constructor(options: {
      viewer: HTMLElement;
      eventBus: { dispatch: (name: string, event: unknown) => void };
    }) {
      this.viewer = options.viewer;
      this.bus = options.eventBus;
      mocks.viewer = this;
    }
    setDocument(pdf: unknown) {
      this.viewer.innerHTML = "";
      this.pagesCount = pdf ? 2 : 0;
      if (!pdf) return;
      this.viewer.innerHTML = [1, 2]
        .map(
          (page) =>
            `<div class="page" data-page-number="${page}"><div class="textLayer"><span>${PAGE}</span></div></div>`,
        )
        .join("");
      this.bus.dispatch("pagesinit", {});
    }
  },
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    library: {
      findNote: async () => mocks.note,
      createNote: mocks.createNote,
    },
    files: {
      read: async () => [mocks.contents, { hash: "h1" }],
      readBinary: mocks.readBinary,
      save: mocks.save,
      savePastedImage: mocks.picture,
      binaryMetadata: async () => ({ mimeType: "image/png", size: 1 }),
    },
    search: { indexFile: async () => undefined },
  },
}));

async function setup() {
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <PdfReader vaultId="v" path="Library/paper.pdf" />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByLabelText("Page")).toBeEnabled());
  const scroll = container.querySelector(".copper-pdf-scroll") as Element;
  const text = (page: number) =>
    scroll.querySelector(`[data-page-number="${page}"] span`)
      ?.firstChild as Text;
  const select = (from: [number, number], to: [number, number]) => {
    window
      .getSelection()
      ?.setBaseAndExtent(text(from[0]), from[1], text(to[0]), to[1]);
    fireEvent.mouseUp(scroll);
  };
  return { select, user: userEvent.setup() };
}

vi.stubGlobal(
  "ResizeObserver",
  class {
    constructor(callback: () => void) {
      mocks.resize = callback;
    }
    observe() {}
    disconnect() {}
  },
);

beforeEach(() => {
  mocks.readBinary.mockReset().mockImplementation(async () => new Uint8Array());
  window.copperDesktop = {
    on: (_channel: string, handler: (event: unknown) => void) => {
      mocks.fs = handler;
      return () => undefined;
    },
  } as unknown as typeof window.copperDesktop;
  localStorage.clear();
  mocks.note = null;
  mocks.open = undefined;
  mocks.outline = null;
  mocks.contents = "# Paper\n";
  mocks.createNote.mockReset().mockImplementation(async () => {
    const restoredFrom = mocks.note ?? undefined;
    mocks.note = "Library/paper.md";
    return { notePath: mocks.note, restoredFrom };
  });
  mocks.save.mockReset().mockImplementation(async (_vault, _path, next) => {
    mocks.contents = next;
    return { hash: "h2" };
  });
});

it("saves a highlight with its comment to a new companion note", async () => {
  const { select, user } = await setup();
  // The second "The cat" on page 2.
  select([2, 13], [2, 20]);
  await user.click(await screen.findByRole("button", { name: "Add comment…" }));
  await user.type(screen.getByLabelText("Comment (optional)"), "Again");
  await user.click(screen.getByRole("button", { name: "Save highlight" }));
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent(
      "Highlight saved to paper.md",
    ),
  );
  expect(mocks.createNote).toHaveBeenCalledWith("v", "Library/paper.pdf");
  expect(mocks.save).toHaveBeenCalledWith(
    "v",
    "Library/paper.md",
    expect.stringMatching(
      /^# Paper\n[\s\S]*> The cat[\s\S]*paper\.pdf#page=2&n=2[\s\S]*Again/,
    ),
    "h1",
  );
  // The reader reads the saved note back into its list.
  await user.click(
    await screen.findByRole("button", { name: "Highlights (1)" }),
  );
  expect(
    screen.getByRole("button", { name: "The cat p. 2" }),
  ).toBeInTheDocument();
});

it.each([
  [
    "Cancel",
    (user: ReturnType<typeof userEvent.setup>) =>
      user.click(screen.getByRole("button", { name: "Cancel" })),
  ],
  [
    "Escape",
    (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}"),
  ],
])("drops a comment after %s", async (_name, cancel) => {
  const { select, user } = await setup();
  select([1, 0], [1, 7]);
  await user.click(await screen.findByRole("button", { name: "Add comment…" }));
  await user.type(screen.getByLabelText("Comment (optional)"), "Dropped");
  await cancel(user);
  select([2, 0], [2, 7]);
  await user.click(await screen.findByRole("button", { name: "Highlight" }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalled());
  expect(mocks.contents).toContain("> The cat");
  expect(mocks.contents).not.toContain("Dropped");
});

it("keeps the selection open when the note can't be saved", async () => {
  mocks.note = "Library/paper.md";
  mocks.save.mockRejectedValue(new Error("Changed on disk"));
  const { select, user } = await setup();
  select([1, 0], [1, 7]);
  await user.click(await screen.findByRole("button", { name: "Highlight" }));
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent(
      "Couldn’t save the highlight: Changed on disk",
    ),
  );
  expect(mocks.createNote).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Highlight" })).toBeEnabled();
});

it("shows an archived note's highlights and restores it to add one", async () => {
  mocks.note = "Archive/Library/paper.md";
  mocks.contents =
    "# Paper\n\n## Highlights\n\n> cat ran\n> [p. 1](paper.pdf#page=1)\n";
  const restored = vi.fn();
  window.addEventListener(NOTE_MOVED_EVENT, restored, { once: true });
  const { select, user } = await setup();
  await screen.findByRole("button", { name: "Highlights (1)" });
  expect(screen.getByRole("button", { name: "Restore note" })).toBeEnabled();
  select([1, 0], [1, 7]);
  await user.click(await screen.findByRole("button", { name: "Highlight" }));
  await screen.findByRole("button", { name: "Highlights (2)" });
  expect(screen.getByRole("status")).toHaveTextContent(
    "Highlight saved to paper.md, which was restored from Archive",
  );
  expect(mocks.save.mock.lastCall?.[1]).toBe("Library/paper.md");
  expect(restored.mock.lastCall?.[0].detail).toEqual({
    vaultId: "v",
    from: "Archive/Library/paper.md",
    to: "Library/paper.md",
  });
  expect(screen.getByRole("button", { name: "Open note" })).toBeEnabled();
});

it("reads the PDF again when it changes, and says when it is gone", async () => {
  await setup();
  const viewer = () => mocks.viewer as NonNullable<typeof mocks.viewer>;
  expect(viewer().currentScaleValue).toBe("page-width");
  viewer().currentPageNumber = 2;
  viewer().currentScaleValue = "1.5";
  mocks.fs?.({ type: "modified", path: "Library/other.pdf" });
  mocks.fs?.({ type: "modified", path: "Library/paper.pdf" });
  mocks.fs?.({ type: "modified", path: "Library/paper.pdf" });
  await waitFor(() => expect(mocks.readBinary).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByLabelText("Page")).toBeEnabled());
  const place = { currentPageNumber: 2, currentScaleValue: "1.5" };
  expect(viewer()).toMatchObject(place);

  mocks.readBinary.mockRejectedValueOnce(
    new Error("Vault file does not exist"),
  );
  mocks.fs?.({ type: "removed", path: "Library/paper.pdf" });
  expect(await screen.findByRole("alert")).toHaveTextContent("does not exist");
  expect(
    screen.getByRole("button", { name: "Open in system viewer" }),
  ).toBeInTheDocument();

  mocks.fs?.({ type: "created", path: "Library/paper.pdf" });
  await waitFor(() => expect(screen.getByLabelText("Page")).toBeEnabled());
  expect(viewer()).toMatchObject(place);
});

it("refuses a selection across pages", async () => {
  const { select } = await setup();
  select([1, 0], [2, 7]);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Select text on one page",
  );
});

it("opens at a page asked for while the PDF is still loading", async () => {
  let finish: () => void = () => undefined;
  mocks.open = new Promise((resolve) => {
    finish = resolve;
  });
  const ready = setup();
  await screen.findByText("Opening paper.pdf…");
  requestPdfPage({ vaultId: "v", path: "Library/paper.pdf", page: 2 });
  expect(mocks.viewer?.currentPageNumber).toBe(1);
  finish();
  await ready;
  expect(mocks.viewer?.currentPageNumber).toBe(2);
  requestPdfPage({ vaultId: "v", path: "Library/paper.pdf", page: 1 });
  expect(mocks.viewer?.currentPageNumber).toBe(1);
});

it("marks the words of a search until the user looks for others", async () => {
  requestPdfPage({
    vaultId: "v",
    path: "Library/paper.pdf",
    page: 2,
    words: ["cat", "sat down"],
  });
  await setup();
  expect(mocks.viewer?.currentPageNumber).toBe(2);
  const find = screen.getByLabelText("Find in PDF");
  expect(find).toHaveValue("cat sat down");
  expect(mocks.find).toHaveBeenLastCalledWith(
    expect.objectContaining({ query: ["cat", "sat down"], type: "" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Next match" }));
  expect(mocks.find).toHaveBeenLastCalledWith(
    expect.objectContaining({ query: ["cat", "sat down"], type: "again" }),
  );
  await userEvent.type(find, "s");
  expect(mocks.find).toHaveBeenLastCalledWith(
    expect.objectContaining({ query: "cat sat downs" }),
  );
  // Another result of the same PDF while it is open.
  act(() =>
    requestPdfPage({
      vaultId: "v",
      path: "Library/paper.pdf",
      page: 1,
      words: ["ran"],
    }),
  );
  expect(mocks.viewer?.currentPageNumber).toBe(1);
  expect(find).toHaveValue("ran");
});

it("keeps the page as wide as the reader until the user zooms", async () => {
  await setup();
  let scale = "page-width";
  const set = vi.fn((value: string) => {
    scale = value;
  });
  Object.defineProperty(mocks.viewer, "currentScaleValue", {
    get: () => scale,
    set,
  });
  mocks.resize();
  expect(set).toHaveBeenCalledWith("page-width");
  scale = "1.2";
  mocks.resize();
  expect(set).toHaveBeenCalledTimes(1);
});

it("lists the contents, marks the chapter and opens a place", async () => {
  mocks.outline = [
    { title: "Intro", dest: [0], items: [] },
    {
      title: "Results",
      dest: "results",
      items: [{ title: "Table", dest: "table", items: [] }],
    },
    { title: "Nowhere", dest: null, items: [] },
  ];
  const { user } = await setup();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Contents" })).toBeEnabled(),
  );
  await user.click(screen.getByRole("button", { name: "Contents" }));
  expect(screen.getByRole("button", { name: /Intro/ })).toHaveAttribute(
    "aria-current",
    "true",
  );
  expect(screen.getByRole("button", { name: "Nowhere" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: /Results/ }));
  expect(mocks.goTo).toHaveBeenCalledWith("results");
});

it("says that a PDF has no contents, and fits the whole page", async () => {
  const { user } = await setup();
  const contents = screen.getByRole("button", { name: "Contents" });
  expect(contents).toBeDisabled();
  expect(contents).toHaveAttribute("title", "This PDF has no contents");
  await user.click(screen.getByRole("button", { name: "Fit page" }));
  expect(mocks.viewer?.currentScaleValue).toBe("page-fit");
});

it("asks for a password until it is right and keeps it in memory", async () => {
  let open: () => void = () => undefined;
  mocks.open = new Promise((resolve) => {
    open = resolve;
  });
  const ready = setup();
  await screen.findByText("Opening paper.pdf…");
  await waitFor(() => expect(mocks.task?.onPassword).toBeTypeOf("function"));
  const update = vi.fn();
  act(() => mocks.task?.onPassword(update, 1));
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Password"), "wrong{Enter}");
  expect(update).toHaveBeenLastCalledWith("wrong");
  act(() => mocks.task?.onPassword(update, 2));
  expect(screen.getByRole("alert")).toHaveTextContent("wrong");
  await user.type(screen.getByLabelText("Password"), "right{Enter}");
  open();
  await ready;
  expect(JSON.stringify(localStorage)).not.toContain("right");
  // A changed file is read again without another question.
  mocks.fs?.({ type: "modified", path: "Library/paper.pdf" });
  await waitFor(() =>
    expect(mocks.getDocument).toHaveBeenLastCalledWith(
      expect.objectContaining({ password: "right" }),
    ),
  );
});

it("saves a box on a page as a picture with a link", async () => {
  mocks.note = "Library/paper.md";
  mocks.save.mockImplementation(async (_vault, _path, contents: string) => {
    mocks.contents = contents;
    return { hash: "h2" };
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
    done(new Blob(["x"], { type: "image/png" })),
  );
  const { user } = await setup();
  await user.click(screen.getByRole("button", { name: "Highlight an area" }));
  const page = document.querySelector('[data-page-number="2"]') as HTMLElement;
  vi.spyOn(page, "getBoundingClientRect").mockReturnValue({
    left: 100,
    top: 0,
    width: 500,
    height: 1000,
  } as DOMRect);
  document.elementsFromPoint = () => [page];
  const layer = document.querySelector(".copper-pdf-box-layer") as Element;
  const at = (type: string, clientX: number, clientY: number) =>
    fireEvent(
      layer,
      new MouseEvent(type, { bubbles: true, clientX, clientY, button: 0 }),
    );
  at("pointerdown", 200, 100);
  at("pointermove", 400, 300);
  // The box ends at the side of the page.
  at("pointerup", 900, 300);
  await user.click(await screen.findByRole("button", { name: "Save picture" }));
  await waitFor(() =>
    expect(mocks.contents).toContain(
      "> ![Page 2 of paper.pdf](attachments/area.png)\n> [p. 2](paper.pdf#page=2&area=200,100,800,200)",
    ),
  );
  expect(mocks.renderPage).toHaveBeenCalled();
  expect(
    await screen.findByRole("button", { name: "Highlights (1)" }),
  ).toBeVisible();
  await waitFor(() =>
    expect(page.querySelector(".copper-pdf-area")).toHaveStyle({ left: "20%" }),
  );
});
