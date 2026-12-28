import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { queryClient } from "@/app/query-client";
import { NoticeBar, showNotice } from "@/components/shell/notice";
import {
  requestNoteHeading,
  requestNoteLine,
} from "@/features/editor/note-heading-requests";
import { trackReader } from "@/features/editor/reading-location";
import { savePage } from "@/features/library/pdf-last-page";
import {
  changeReadingState,
  ReadingKeeper,
  readingFacts,
  readingMenuItems,
  useReadingItems,
} from "@/features/library/reading-list";
import { ReadingPage } from "@/features/library/reading-page";
import {
  followReading,
  readingPlace,
  renameReadingPlaces,
  saveReadingPlace,
} from "@/features/library/reading-place";
import { Reader } from "@/reader/reader";
import type { ReadingItem } from "../../../shared/reading-list";

const mocks = vi.hoisted(() => ({
  items: [] as ReadingItem[],
  update: vi.fn(),
  createNote: vi.fn(),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    library: {
      reading: async () => structuredClone(mocks.items),
      findNote: async () => null,
      createNote: mocks.createNote,
    },
    properties: { update: mocks.update },
    search: { indexFile: async () => undefined },
  },
}));

const pdf: ReadingItem = {
  kind: "pdf",
  path: "Library/guide.pdf",
  note: "Library/guide.md",
  title: "Field guide",
  state: "reading",
  pages: 24,
  mtimeNs: 1,
};
const page: ReadingItem = {
  kind: "page",
  path: "Library/shade.md",
  note: "Library/shade.md",
  title: "Shade",
  state: "reading",
  site: "example.org",
  words: 3300,
  mtimeNs: 2,
};
const unread: ReadingItem = {
  ...pdf,
  path: "Library/paper.pdf",
  note: "Library/paper.md",
  title: "Paper",
  state: "unread",
  pages: 48,
};

beforeEach(() => {
  localStorage.clear();
  queryClient.clear();
  vi.clearAllMocks();
  showNotice(null);
  mocks.items = [pdf, page, unread, { ...unread, note: "x.md", state: null }];
  mocks.update.mockImplementation(
    async (_vault: string, note: string, { reading }) => {
      mocks.items = mocks.items.map((item) =>
        item.note === note ? { ...item, state: reading ?? null } : item,
      );
      return ["", { hash: "h" }];
    },
  );
});

function show(node: React.ReactNode) {
  return render(
    <QueryClientProvider client={queryClient}>
      {node}
      <NoticeBar />
    </QueryClientProvider>,
  );
}

it("says how far the user got", () => {
  savePage("v", pdf.path, 8);
  saveReadingPlace("v", page.path, { part: 0.6, line: 40 });
  expect(readingFacts("v", pdf)).toBe("PDF · p. 8 of 24");
  expect(readingFacts("v", { ...pdf, pages: undefined })).toBe("PDF · p. 8");
  expect(readingFacts("v", page)).toBe("example.org · 6 min left");
  expect(readingFacts("v", unread)).toBe("PDF · 48 pages");
  expect(readingFacts("v", { ...page, state: "unread" })).toBe(
    "example.org · 15 min",
  );
});

it("shows what to go on with, opens it and changes its state", async () => {
  savePage("v", pdf.path, 8);
  saveReadingPlace("v", pdf.path, {});
  const onOpen = vi.fn();
  show(<ReadingPage vaultId="v" onOpen={onOpen} />);
  const now = await screen.findByRole("region", { name: "Continue reading" });
  const titles = within(now)
    .getAllByRole("listitem")
    .map((row) => row.querySelector("strong")?.textContent);
  // The one that was read last comes first.
  expect(titles).toEqual(["Field guide", "Shade"]);
  expect(within(now).getByText("33%")).toBeVisible();
  expect(
    within(screen.getByRole("region", { name: "Up next" })).getByText("Paper"),
  ).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: /^Field guide/ }));
  expect(onOpen).toHaveBeenCalledWith("Library/guide.pdf");

  await userEvent.click(
    screen.getByRole("button", { name: "Actions for Field guide" }),
  );
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Mark as done" }),
  );
  expect(mocks.update).toHaveBeenCalledWith("v", "Library/guide.md", {
    reading: "done",
  });
  expect(await screen.findByRole("button", { name: "Done 1" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(await screen.findByRole("button", { name: "Done 0" })).toBeVisible();

  await userEvent.click(
    screen.getByRole("button", { name: "Actions for Paper" }),
  );
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Remove from reading list" }),
  );
  expect(mocks.update).toHaveBeenLastCalledWith("v", "Library/paper.md", {
    reading: undefined,
  });
  expect(await screen.findByRole("button", { name: "Unread 0" })).toBeVisible();
});

it("starts a page again in the reading view when it is unread again", async () => {
  saveReadingPlace("v", page.path, { part: 0.6, line: 40 });
  localStorage.setItem(`read:v:${page.path}`, "400");
  show(<ReadingPage vaultId="v" onOpen={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Actions for Shade" }),
  );
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Mark as unread" }),
  );
  await waitFor(() =>
    expect(readingPlace("v", page.path)).toMatchObject({ part: 0, line: 1 }),
  );
  expect(localStorage.getItem(`read:v:${page.path}`)).toBeNull();
});

function fakeObservers() {
  const observers: (() => void)[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private run: () => void) {}
      observe = () => observers.push(this.run);
      unobserve = () => {};
      disconnect = () => {
        const at = observers.indexOf(this.run);
        if (at >= 0) observers.splice(at, 1);
      };
    },
  );
  return observers;
}

it.each([
  ["line", () => requestNoteLine("v", page.path, { line: 40, raw: "Text" })],
  ["heading", () => requestNoteHeading("v", page.path, "Water")],
])(
  "opens a page that is unread again at the %s that was asked for",
  async (_what, ask) => {
    const observers = fakeObservers();
    const scroll = document.createElement("div");
    let shown = 0;
    Object.defineProperty(scroll, "clientHeight", { get: () => shown });
    const stop = followReading("v", page.path, scroll);
    try {
      await act(() => changeReadingState(queryClient, "v", page, "unread"));
      expect(observers).toHaveLength(1);
      ask();
      scroll.scrollTop = 1500;
      shown = 200;
      for (const run of [...observers]) run();
      expect(scroll.scrollTop).toBe(1500);
    } finally {
      stop();
      vi.unstubAllGlobals();
    }
  },
);

it.each([
  ["under a page", 0],
  ["on screen", 200],
])(
  "starts a page again whose tab is %s, and can undo it",
  async (_where, height) => {
    const observers = fakeObservers();
    const scroll = document.createElement("div");
    scroll.innerHTML =
      '<p data-source-start="1"></p><p data-source-start="40"></p>';
    const back = vi.fn();
    (scroll.lastElementChild as HTMLElement).scrollIntoView = back;
    let shown = height;
    Object.defineProperty(scroll, "clientHeight", { get: () => shown });
    scroll.scrollTop = 700;
    const stop = followReading("v", page.path, scroll);
    const mark = () => changeReadingState(queryClient, "v", page, "unread");
    try {
      show(<p>Page</p>);
      saveReadingPlace("v", page.path, { part: 0.6, line: 40 });
      await act(mark);
      if (!height) {
        // A tab that is not drawn keeps its place until it shows.
        expect(scroll.scrollTop).toBe(700);
        shown = 200;
        for (const run of [...observers]) run();
        expect(observers).toEqual([]);
      }
      expect(scroll.scrollTop).toBe(0);
      await userEvent.click(screen.getByRole("button", { name: "Undo" }));
      await waitFor(() => expect(back).toHaveBeenCalled());
      expect(readingPlace("v", page.path)).toMatchObject({ line: 40 });
    } finally {
      stop();
      vi.unstubAllGlobals();
    }
  },
);

it("says when a state can’t be saved", async () => {
  mocks.update.mockRejectedValue(new Error("The file is read-only"));
  show(<ReadingPage vaultId="v" onOpen={vi.fn()} />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Actions for Shade" }),
  );
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Mark as done" }),
  );
  expect(await screen.findByText(/The file is read-only/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Reading 2" })).toBeVisible();
});

it("shows the place that was asked for once a page no longer covers the reading view", () => {
  const observers = fakeObservers();
  const tab = document.createElement("div");
  tab.hidden = true;
  tab.innerHTML = "<div><h2>Water</h2></div>";
  const scroll = tab.firstElementChild as HTMLElement;
  const jumped = vi.fn();
  (scroll.firstElementChild as HTMLElement).scrollIntoView = jumped;
  const stop = trackReader("v", page.path, scroll, vi.fn(), "## Water\n");
  try {
    requestNoteHeading("v", page.path, "Water");
    expect(jumped).not.toHaveBeenCalled();
    tab.hidden = false;
    for (const run of [...observers]) run();
    expect(jumped).toHaveBeenCalledOnce();
    expect(observers).toEqual([]);
  } finally {
    stop();
    vi.unstubAllGlobals();
  }
});

it("explains an empty list", async () => {
  mocks.items = [{ ...pdf, state: null }];
  show(<ReadingPage vaultId="v" onOpen={vi.fn()} />);
  expect(await screen.findByText(/that you add to the Library/)).toBeVisible();
});

it("marks an unread item as reading when it opens, and only then", async () => {
  show(<ReadingKeeper vaultId="v" path="Library/paper.pdf" />);
  await waitFor(() =>
    expect(mocks.update).toHaveBeenCalledWith("v", "Library/paper.md", {
      reading: "reading",
    }),
  );
  expect(readingPlace("v", "Library/paper.pdf")?.when).toBeGreaterThan(0);
  // The user can change it back while the PDF is still open.
  mocks.items = [unread];
  await act(() => queryClient.invalidateQueries());
  expect(mocks.update).toHaveBeenCalledTimes(1);
});

it("reads an item again that was marked as unread after it closed", async () => {
  const at = (path: string) => (
    <QueryClientProvider client={queryClient}>
      <ReadingKeeper vaultId="v" path={path} />
    </QueryClientProvider>
  );
  const { rerender } = render(at(unread.path));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
  rerender(at("Other.md"));
  mocks.items = [unread];
  await act(() => queryClient.invalidateQueries());
  rerender(at(unread.path));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(2));
});

it("leaves done items and those that are not on the list alone", async () => {
  mocks.items = [
    { ...pdf, state: "done" },
    { ...unread, state: null },
  ];
  show(
    <>
      <ReadingKeeper vaultId="v" path={pdf.path} />
      <ReadingKeeper vaultId="v" path={unread.path} />
      <ReadingKeeper vaultId="v" path="Other.md" />
    </>,
  );
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  expect(mocks.update).not.toHaveBeenCalled();
});

it("keeps the place in a clipped page and goes back to it", async () => {
  const scroll = document.createElement("div");
  scroll.innerHTML = [1, 5, 9]
    .map((line) => `<p data-source-start="${line}">Text</p>`)
    .join("");
  document.body.append(scroll);
  Object.defineProperties(scroll, {
    scrollHeight: { value: 1000 },
    clientHeight: { value: 200 },
  });
  const [first, second, third] = scroll.querySelectorAll("p");
  first.getBoundingClientRect = () => ({ bottom: -10 }) as DOMRect;
  second.getBoundingClientRect = () => ({ bottom: 30 }) as DOMRect;
  const stop = followReading("v", page.path, scroll);
  const view = show(<ReadingKeeper vaultId="v" path={page.path} />);
  await waitFor(() => expect(readingPlace("v", page.path)).not.toBeNull());
  scroll.scrollTop = 400;
  scroll.dispatchEvent(new Event("scroll"));
  await waitFor(() =>
    expect(readingPlace("v", page.path)).toMatchObject({ part: 0.5, line: 5 }),
  );
  stop();
  view.unmount();

  // It opens again.
  scroll.scrollTop = 0;
  const shown = vi.fn();
  second.scrollIntoView = shown;
  third.scrollIntoView = vi.fn();
  const stopAgain = followReading("v", page.path, scroll);
  show(<ReadingKeeper vaultId="v" path={page.path} />);
  await waitFor(() => expect(shown).toHaveBeenCalled());
  expect(third.scrollIntoView).not.toHaveBeenCalled();
  stopAgain();
  scroll.remove();
});

it("keeps the place of a page in the reading view after it closes", async () => {
  const open = () =>
    render(
      <Reader
        identity={`v:${page.path}`}
        name="shade.md"
        source={"One\n\nTwo\n\nThree\n"}
        edit={vi.fn()}
        link={vi.fn()}
        issue={vi.fn()}
        reorder={vi.fn()}
        image={async () => undefined}
        track={(scroll, reveal, source) =>
          trackReader("v", page.path, scroll, reveal, source)
        }
      />,
    );
  const scrollOf = ({ container }: ReturnType<typeof open>) =>
    container.querySelector<HTMLElement>(".read-scroll") as HTMLElement;
  const keeper = show(<ReadingKeeper vaultId="v" path={page.path} />);
  await waitFor(() => expect(readingPlace("v", page.path)).not.toBeNull());
  const first = open();
  const scroll = scrollOf(first);
  Object.defineProperties(scroll, {
    scrollHeight: { value: 1000 },
    clientHeight: { value: 200 },
  });
  scroll.scrollTop = 400;
  scroll.dispatchEvent(new Event("scroll"));
  await waitFor(() =>
    expect(readingPlace("v", page.path)).toMatchObject({ part: 0.5 }),
  );
  first.unmount();
  keeper.unmount();
  expect(readingPlace("v", page.path)).toMatchObject({ part: 0.5 });

  // Both places are there when it opens again.
  show(<ReadingKeeper vaultId="v" path={page.path} />);
  expect(scrollOf(open()).scrollTop).toBe(400);
  expect(readingPlace("v", page.path)).toMatchObject({ part: 0.5 });
});

it("follows a renamed folder and survives damaged storage", () => {
  saveReadingPlace("v", "A/one.md", { part: 0.2, line: 7 });
  saveReadingPlace("v", "AB.md", { part: 0.3, line: 2 });
  renameReadingPlaces("v", "A", "B/C");
  expect(readingPlace("v", "B/C/one.md")).toMatchObject({ line: 7 });
  expect(readingPlace("v", "A/one.md")).toBeNull();
  expect(readingPlace("v", "AB.md")).toMatchObject({ line: 2 });
  localStorage.setItem("reading-place:v:bad.md", "{");
  expect(readingPlace("v", "bad.md")).toBeNull();
  localStorage.setItem("reading-place:v:odd.md", '{"part":7,"line":"x"}');
  expect(readingPlace("v", "odd.md")).toEqual({ part: 1, line: 1, when: 0 });
});

it("offers what fits in the menu of a file", async () => {
  function Load() {
    return <>{useReadingItems("v").isSuccess ? "loaded" : ""}</>;
  }
  show(<Load />);
  await screen.findByText("loaded");
  const labels = (path: string) =>
    readingMenuItems("v", path).map(({ label }) => label);
  expect(labels("Library/guide.pdf")).toEqual([
    "Mark as done",
    "Mark as unread",
    "Remove from reading list",
  ]);
  // The companion note stands for its PDF.
  expect(labels("Library/guide.md")).toHaveLength(3);
  expect(labels("Any.md")).toEqual([]);
  expect(labels("Archive/old.pdf")).toEqual([]);
  expect(labels("old.pdf")).toEqual(["Add to reading list"]);

  // A PDF without a note gets one, and goes on where the user was.
  savePage("v", "old.pdf", 3);
  mocks.createNote.mockResolvedValue({
    pdfPath: "old.pdf",
    notePath: "old.md",
  });
  readingMenuItems("v", "old.pdf")[0].run();
  await waitFor(() =>
    expect(mocks.update).toHaveBeenCalledWith("v", "old.md", {
      reading: "reading",
    }),
  );
});
