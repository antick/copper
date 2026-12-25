import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NOTE_RESTORED_EVENT } from "@/features/library/companion-note";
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
}));
const PAGE = "The cat sat. The cat ran.";
// pdf.js needs a real canvas, so the page and its text layer are drawn here.
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({
    promise: Promise.resolve(mocks.open).then(() => ({
      numPages: 2,
      getPage: async () => ({
        getTextContent: async () => ({ items: [{ str: PAGE }] }),
      }),
    })),
    destroy: async () => undefined,
  }),
}));
vi.mock("pdfjs-dist/web/pdf_viewer.mjs", () => ({
  EventBus: class {
    handlers = new Map<string, (event: unknown) => void>();
    on(name: string, handler: (event: unknown) => void) {
      this.handlers.set(name, handler);
    }
    dispatch(name: string, event: unknown) {
      this.handlers.get(name)?.(event);
    }
  },
  PDFFindController: class {},
  PDFLinkService: class {
    setViewer() {}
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
  window.addEventListener(NOTE_RESTORED_EVENT, restored, { once: true });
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
