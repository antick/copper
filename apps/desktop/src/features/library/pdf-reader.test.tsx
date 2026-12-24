import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PdfReader } from "@/features/library/pdf-reader";

const mocks = vi.hoisted(() => ({
  note: null as string | null,
  contents: "",
  createNote: vi.fn(),
  save: vi.fn(),
}));
const PAGE = "The cat sat. The cat ran.";
// pdf.js needs a real canvas, so the page and its text layer are drawn here.
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({
    promise: Promise.resolve({
      numPages: 2,
      getPage: async () => ({
        getTextContent: async () => ({ items: [{ str: PAGE }] }),
      }),
    }),
    destroy: async () => undefined,
  }),
}));
vi.mock("pdfjs-dist/web/pdf_viewer.mjs", () => ({
  EventBus: class {
    on() {}
    dispatch() {}
  },
  PDFFindController: class {},
  PDFLinkService: class {
    setViewer() {}
    setDocument() {}
  },
  PDFViewer: class {
    viewer: HTMLElement;
    constructor(options: { viewer: HTMLElement }) {
      this.viewer = options.viewer;
    }
    setDocument() {
      this.viewer.innerHTML = [1, 2]
        .map(
          (page) =>
            `<div class="page" data-page-number="${page}"><div class="textLayer"><span>${PAGE}</span></div></div>`,
        )
        .join("");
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
      readBinary: async () => new Uint8Array(),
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

beforeEach(() => {
  localStorage.clear();
  mocks.note = null;
  mocks.contents = "# Paper\n";
  mocks.createNote
    .mockReset()
    .mockResolvedValue({ notePath: "Library/paper.md" });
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

it("refuses a selection across pages", async () => {
  const { select } = await setup();
  select([1, 0], [2, 7]);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Select text on one page",
  );
});
