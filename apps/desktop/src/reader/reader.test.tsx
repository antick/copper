import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BacklinkButton } from "../features/backlinks/backlink-button";
import {
  requestNoteHeading,
  requestNoteLine,
} from "../features/editor/note-heading-requests";
import { trackReader } from "../features/editor/reading-location";
import { MediaPlayer } from "../features/media/media-player";
import { playFrom } from "../features/media/media-time";
import { findMatches } from "./find";
import { Reader } from "./reader";
import { renderDocument } from "./render";
import { share } from "./share";

afterEach(cleanup);

function read(source: string) {
  return render(
    <Reader
      track={(scroll, reveal, source) =>
        trackReader("v", "test.md", scroll, reveal, source)
      }
      source={source}
      identity="test"
      name="test.md"
      image={async () => undefined}
      edit={vi.fn()}
      issue={vi.fn()}
      link={vi.fn()}
      reorder={vi.fn()}
    />,
  );
}

it("folds nested sections independently while keeping board columns inside their section", () => {
  read(
    "# Parent\nIntro\n## Child\nNested\n\n<!-- task-board -->\n# Doing\n- [ ] job\n<!-- /task-board -->\n\n# Next\nTail",
  );
  const child = screen.getByLabelText("Toggle section Child");
  const parent = screen.getByLabelText("Toggle section Parent");
  fireEvent.click(child);
  fireEvent.click(parent);
  expect(screen.getByText("Intro").closest("[hidden]")).toBeTruthy();
  expect(screen.getByText("Tail").closest("[hidden]")).toBeNull();
  fireEvent.click(parent);
  expect(screen.getByText("Intro").closest("[hidden]")).toBeNull();
  expect(screen.getByText("Doing").closest("[hidden]")).toBeTruthy();
  expect(screen.queryByLabelText("Toggle section Doing")).toBeNull();
  fireEvent.click(screen.getByText("Outline"));
  fireEvent.click(screen.getByText("Fold all"));
  expect(screen.getByText("Tail").closest("[hidden]")).toBeTruthy();
  fireEvent.click(screen.getByText("Expand all"));
  expect(screen.getByText("Doing").closest("[hidden]")).toBeNull();
});

it("opens the callout and the folded sections around a recording that plays", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  const { container } = read(
    "# Talks\n## Monday\n> [!note]- Talk\n> By Ann\n\n# Next\nTail",
  );
  const callout = screen.getByText("By Ann");
  render(<MediaPlayer vaultId="v" path="Talk.webm" />, {
    container: callout.appendChild(document.createElement("div")),
  });
  const player = container.querySelector("audio, video") as HTMLElement;
  const seen: boolean[] = [];
  player.scrollIntoView = () => {
    seen.push(!player.closest("[hidden], details:not([open])"));
  };
  for (const name of ["Monday", "Talks", "Next"])
    fireEvent.click(screen.getByLabelText(`Toggle section ${name}`));
  expect(player.closest("details")).not.toHaveAttribute("open");
  expect(playFrom("v", "Talk.webm", 5)).toBe(true);
  expect(player.closest("details")).toHaveAttribute("open");
  expect(player.closest("[hidden]")).toBeNull();
  expect(screen.getByText("Tail").closest("[hidden]")).toBeTruthy();
  await waitFor(() => expect(seen).toEqual([true]));
  vi.restoreAllMocks();
});

it("peeks at a forward reference and reveals a folded equation when jumping", () => {
  const { container } = read(
    "See \\eqref{eq:energy}\n\n# Parent\n## Child\n$$x$$\n\n$$\nE=mc^2 \\label{eq:energy}\n$$",
  );
  const target = container.querySelector<HTMLElement>("#equation-2");
  if (!target) throw Error("Missing numbered equation");
  target.scrollIntoView = vi.fn();
  fireEvent.click(screen.getByLabelText("Toggle section Child"));
  fireEvent.click(screen.getByLabelText("Toggle section Parent"));
  const ref = screen.getByRole("link", { name: "Jump to equation (2)" });
  fireEvent.focus(ref);
  expect(container.querySelector(".equation-peek .katex")).toBeTruthy();
  fireEvent.blur(ref);
  expect(container.querySelector(".equation-peek")).toBeNull();
  fireEvent.mouseEnter(ref);
  expect(container.querySelector(".equation-peek")).toBeTruthy();
  fireEvent.click(ref);
  expect(target.closest("[hidden]")).toBeNull();
  expect(target.scrollIntoView).toHaveBeenCalled();
  expect(document.activeElement).toBe(target);
  expect(container.querySelector(".equation-peek")).toBeNull();
});

it("leaves ambiguous, missing and code references alone and avoids heading collisions", () => {
  const { fragment } = renderDocument(
    "# Equation 1\n\n$$x \\label{x}$$\n\n$$y \\label{x}$$\n\n$$z \\label{z}$$\n\n\\ref{x} \\ref{missing} `\\ref{z}` $\\eqref{z}$",
  );
  expect(fragment.querySelectorAll(".equation-ref")).toHaveLength(1);
  expect(fragment.querySelector(".equation-ref")?.textContent).toBe("(3)");
  expect(fragment.querySelector("code")?.textContent).toBe("\\ref{z}");
  expect(fragment.querySelectorAll("#equation-1")).toHaveLength(1);
  expect(fragment.textContent).toContain("\\ref{x} \\ref{missing}");
});

it("opens the indexed occurrence of a labelled wiki link inside a folded section", () => {
  const excerpt = "See [[Guide#Ridge|walk]]";
  read(["# Earlier", excerpt, "# Later", "## Nested", excerpt].join("\n"));
  const [first, last] = screen
    .getAllByRole("link", { name: "walk" })
    .map((link) => link.closest("p") as HTMLElement);
  first.scrollIntoView = vi.fn();
  last.scrollIntoView = vi.fn();
  fireEvent.click(screen.getByLabelText("Toggle section Later"));
  expect(last).not.toBeVisible();
  render(
    <BacklinkButton
      vaultId="v"
      link={{
        sourcePath: "test.md",
        targetRaw: "Guide",
        targetHeading: "Ridge",
        line: 5,
        excerpt,
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /test.*walk/i }));
  expect(first.scrollIntoView).not.toHaveBeenCalled();
  expect(last).toBeVisible();
  expect(last.scrollIntoView).toHaveBeenCalled();
});

it("follows copied ids and exact heading names without matching earlier prefixes", () => {
  const { container } = read(
    "# Planning\nEarlier\n# Plan\nDetails\n## Next Steps\nLater\n## Next Steps\nLast",
  );
  for (const [name, id] of [
    ["Plan", "plan"],
    ["next-steps", "next-steps"],
    ["next-steps-1", "next-steps-1"],
    ["NEXT-STEPS", "next-steps"],
  ]) {
    const target = container.querySelector<HTMLElement>(`#${id}`);
    if (!target) throw Error(`Missing heading ${id}`);
    target.scrollIntoView = vi.fn();
    requestNoteHeading("v", "test.md", name);
    expect(target.scrollIntoView).toHaveBeenCalledOnce();
  }
});

it.each([
  "## Budget:rocket:",
  "## [Budget][price]",
  "> ## Budget",
  "Budget\n------",
])("follows both copied IDs after %s", (first) => {
  const { container } = read(`${first}\n\n## Budget\n\n[price]: prices.md`);
  const headings = container.querySelectorAll("article h2");
  expect([...headings].map((h) => h.id)).toEqual(["budget", "budget-1"]);
  for (const heading of headings) {
    heading.scrollIntoView = vi.fn();
    requestNoteHeading("v", "test.md", heading.id);
    expect(heading.scrollIntoView).toHaveBeenCalledOnce();
  }
});

it("keeps board columns out of section IDs and named jumps", () => {
  const { container } = read(
    "<!-- task-board -->\n## Done\n- [x] Example\n<!-- /task-board -->\n\n## Done\nFirst\n## Done\nSecond",
  );
  const [column, first, second] = container.querySelectorAll("article h2");
  expect([column.id, first.id, second.id]).toEqual([
    "done-2",
    "done",
    "done-1",
  ]);
  first.scrollIntoView = vi.fn();
  second.scrollIntoView = vi.fn();
  for (const target of ["Done", "done", "done-1"])
    requestNoteHeading("v", "test.md", target);
  expect(first.scrollIntoView).toHaveBeenCalledTimes(2);
  expect(second.scrollIntoView).toHaveBeenCalledOnce();
});

it.each([
  ["copy", "~~~\nconsole.log(42)\n~~~\n\nCopy this paragraph", "p"],
  ["quantity", "| Quantity | Price |\n|---|---|\n| 1 | 2 |", "th"],
  [
    "budget plan",
    "| Budget | Budget plan |\n|---|---|\n| 1 | 2 |",
    "th:nth-child(2)",
  ],
  [
    "budget plan",
    "| A | B |\n|---|---|\n| Budget | **Budget** plan |",
    "td:nth-child(2)",
  ],
  [
    "absent price",
    "| Quantity | Price |\n|---|---|\n| 1 | 2 |",
    "th:nth-child(2)",
  ],
  ["revenue", "$$x$$\n\n$$\ny = 3 \\label{eq:revenue}\n$$", "#equation-2"],
  ["bananas apples", "Apples here.\n\nBananas here.", "p:last-child"],
])(
  "reveals the source match for %s inside a folded section",
  (raw, body, selector) => {
    const { container } = read(`# Fruit\n\n${body}`);
    const target = container.querySelector<HTMLElement>(`article ${selector}`);
    if (!target) throw Error("Missing search target");
    target.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByLabelText("Toggle section Fruit"));
    requestNoteLine("v", "test.md", { line: 0, raw, partial: true });
    expect(target.closest("[hidden]")).toBeNull();
    expect(target.scrollIntoView).toHaveBeenCalledOnce();
  },
);

it("keeps equation source positions out of untracked documents", () => {
  const { fragment } = renderDocument("$$x \\label{eq:energy}$$");
  const equation = fragment.querySelector("#equation-1");
  if (!equation) throw Error("Missing equation");
  expect(equation.hasAttribute("data-source-start")).toBe(false);
  expect(equation.hasAttribute("data-source-end")).toBe(false);
});

it("assigns IDs before rendering inline math", () => {
  const { fragment, headings } = renderDocument("## Rate $x$\n\n## Rate x");
  expect(fragment.querySelector(".katex")).toBeTruthy();
  expect(headings.map((h) => h.id)).toEqual(["rate-x", "rate-x-1"]);
});

it("leaves the Vault search shortcut to the shell while keeping local Find", () => {
  read("# Plan");
  const search = new KeyboardEvent("keydown", {
    key: "f",
    ctrlKey: true,
    shiftKey: true,
    cancelable: true,
  });
  fireEvent(window, search);
  expect(search.defaultPrevented).toBe(false);
  expect(screen.queryByLabelText("Find in document")).toBeNull();
  fireEvent.keyDown(window, { key: "f", ctrlKey: true });
  expect(screen.getByLabelText("Find in document")).toBeVisible();
});

it("follows visible labels and skips display math before dividers", () => {
  const { container } = read(
    "## [Budget](prices.md)\nFirst\n\n## Budget\nSecond\n\n$$x$$\n---\n\n## x\nDetails",
  );
  const headings = [...container.querySelectorAll("article h2")];
  expect(headings.map((h) => h.id)).toEqual(["budget", "budget-1", "x"]);
  for (const [i, name] of ["Budget", "budget-1", "x"].entries()) {
    const target = headings[i];
    target.scrollIntoView = vi.fn();
    requestNoteHeading("v", "test.md", name);
    expect(target.scrollIntoView).toHaveBeenCalledOnce();
  }
});

it("reveals a folded heading when a local Markdown link uses its visible name", () => {
  const { container } = read(
    "[Go to budget](#Budget)\n\n# Parent\n## [Budget](prices.md)\nFirst\n\n## Budget\nSecond",
  );
  const heading = container.querySelector<HTMLElement>("#budget");
  if (!heading) throw Error("Missing budget heading");
  heading.scrollIntoView = vi.fn();
  fireEvent.click(screen.getByLabelText("Toggle section Parent"));
  expect(heading.closest("[hidden]")).toBeTruthy();
  fireEvent.click(screen.getByRole("link", { name: "Go to budget" }));
  expect(heading.closest("[hidden]")).toBeNull();
  expect(heading.scrollIntoView).toHaveBeenCalledOnce();
});

it.each(["FN1", "fn_1"])(
  "prioritizes an exact footnote anchor over heading %s",
  (label) => {
    const { container } = read(
      `See note[^a].\n\n## ${label}\nBody\n\n[^a]: Details`,
    );
    const ref = container.querySelector<HTMLAnchorElement>(".footnote-ref a");
    const footnote = container.querySelector<HTMLElement>("li.footnote-item");
    if (!ref || !footnote) throw Error("Missing footnote");
    footnote.scrollIntoView = vi.fn();
    fireEvent.click(ref);
    expect(footnote.scrollIntoView).toHaveBeenCalledOnce();
  },
);

it.each(["FN1", "FNREF1"])(
  "navigates the outline to %s even with footnotes",
  (label) => {
    const { container } = read(
      "See note[^a].\n\n## FNREF1\nBody\n\n## FN1\nMore\n\n[^a]: Details",
    );
    const heading = container.querySelector<HTMLElement>(
      `article h2#${label.toLowerCase()}`,
    );
    if (!heading) throw Error("Missing heading");
    heading.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByText("Outline"));
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(heading.scrollIntoView).toHaveBeenCalledOnce();
    const ids = [...container.querySelectorAll("article [id]")].map(
      (n) => n.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
  },
);

it("Find reveals nested matches and restores unrelated folds even on a miss", () => {
  read("# Parent\n## Child\nNeedle\n# Other\nUnrelated");
  fireEvent.click(screen.getByText("Outline"));
  fireEvent.click(screen.getByText("Fold all"));
  const target = screen.getByText("Needle");
  const other = screen.getByText("Unrelated");
  fireEvent.click(screen.getByText("Find"));
  const input = screen.getByLabelText("Find in document");
  for (const value of ["Missing", "Needle"]) {
    fireEvent.change(input, { target: { value } });
    expect(target).not.toBeVisible();
    fireEvent.submit(input);
    expect(other).not.toBeVisible();
    if (value === "Missing") expect(target).not.toBeVisible();
  }
  expect(target).toBeVisible();
  expect(screen.getByLabelText("Toggle section Parent")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  expect(screen.getByLabelText("Toggle section Child")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

const reader = (source: string, props = {}) => (
  <Reader
    source={source}
    identity="live"
    name="live.md"
    image={async () => undefined}
    edit={vi.fn()}
    issue={vi.fn()}
    link={vi.fn()}
    reorder={vi.fn()}
    {...props}
  />
);

it("counts matches and goes both ways, ignoring case and accents", () => {
  read("# Café\n\nA cafe by the CAFÉ.\n\n`caf` é");
  fireEvent.click(screen.getByText("Find"));
  const input = screen.getByLabelText("Find in document");
  fireEvent.change(input, { target: { value: "cafe" } });
  expect(screen.getByText("3 matches")).toBeVisible();
  fireEvent.submit(input);
  fireEvent.submit(input);
  expect(screen.getByText("2 of 3")).toBeVisible();
  fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
  fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
  expect(screen.getByText("3 of 3")).toBeVisible();
  fireEvent.change(input, { target: { value: "tea" } });
  expect(screen.getByText("No matches")).toBeVisible();
});

it("opens wiki links and follows links inside the note", () => {
  const wiki = vi.fn();
  render(
    reader("[[Trips/Lisbon#Costs|the costs]] [[#End]]\n\n# End", { wiki }),
  );
  fireEvent.click(screen.getByRole("link", { name: "the costs" }));
  expect(wiki).toHaveBeenCalledWith("Trips/Lisbon#Costs");
  const end = document.querySelector<HTMLElement>("#end");
  if (!end) throw Error("Missing heading");
  end.scrollIntoView = vi.fn();
  fireEvent.click(screen.getByRole("link", { name: "End" }));
  expect(end.scrollIntoView).toHaveBeenCalled();
  expect(wiki).toHaveBeenCalledOnce();
});

it("marks only what changed outside and keeps closed sections closed", () => {
  vi.useFakeTimers();
  try {
    const { rerender, container } = render(
      reader("# One\n\nFirst\n\n# Two\n\nSecond\n\nThird"),
    );
    const changed = () =>
      [...container.querySelectorAll(".reader-changed")].map(
        (node) => node.textContent,
      );
    expect(changed()).toEqual([]);
    fireEvent.click(screen.getByLabelText("Toggle section One"));
    rerender(reader("Intro\n\n# One\n\nFirst\n\n# Two\n\nSecond!\n\nThird"));
    expect(changed()).toEqual(["Intro", "Second!"]);
    expect(screen.getByText("First")).not.toBeVisible();
    act(() => vi.runAllTimers());
    expect(changed()).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

it("moves to one change off screen but not to several", () => {
  const { rerender, container } = render(reader("One\n\nTwo\n\nThree\n\nFour"));
  const scroll = container.querySelector<HTMLElement>(".read-scroll");
  if (!scroll) throw Error("Missing scroller");
  Object.defineProperty(scroll, "clientHeight", { value: 300 });
  const rects = vi
    .spyOn(Element.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: Element) {
      if (this === scroll) return new DOMRect(0, 0, 100, 300);
      const at = [...(this.parentElement?.children ?? [])].indexOf(this);
      return new DOMRect(0, at * 400 - scroll.scrollTop, 100, 40);
    });
  try {
    rerender(reader("One\n\nTwo\n\nThree\n\nFour!"));
    expect(scroll.scrollTop).toBe(1100);
    expect(screen.getByText("Updated. Moved to the change.")).toBeVisible();
    scroll.scrollTop = 0;
    rerender(reader("One\n\nTwo?\n\nThree\n\nFour?"));
    expect(scroll.scrollTop).toBe(0);
    rerender(reader("New\n\nOne\n\nTwo?\n\nThree\n\nFour?"));
    // The paragraph being read stays where it was.
    expect(scroll.scrollTop).toBe(400);
    // An edit above it is shown.
    rerender(reader("New!\n\nOne\n\nTwo?\n\nThree\n\nFour?"));
    expect(scroll.scrollTop).toBe(-100);
  } finally {
    rects.mockRestore();
  }
});

it("changes the text size with the keyboard and moves in the outline", () => {
  localStorage.removeItem("reading");
  const { container } = render(reader("# One\n\n# Two\n\n# Three"));
  const article = container.querySelector("article");
  fireEvent.keyDown(window, { key: "+", ctrlKey: true });
  expect(article?.style.fontSize).toBe("18px");
  expect(screen.getByRole("status")).toHaveTextContent("Text size 106%");
  fireEvent.keyDown(window, { key: "0", ctrlKey: true });
  expect(article?.style.fontSize).toBe("17px");
  for (const node of container.querySelectorAll<HTMLElement>("article h1"))
    node.scrollIntoView = vi.fn();
  fireEvent.click(screen.getByText("Outline"));
  const one = screen.getByRole("button", { name: "One" });
  one.focus();
  fireEvent.keyDown(one, { key: "ArrowDown" });
  expect(screen.getByRole("button", { name: "Two" })).toHaveFocus();
  expect(
    container.querySelector<HTMLElement>("#two")?.scrollIntoView,
  ).toHaveBeenCalled();
});

it("draws a diagram, shows its code and explains a mistake", async () => {
  render(
    reader(
      "~~~mermaid\nflowchart LR\nA-->B\n~~~\n\n~~~mermaid\nflowchart LR\n  Draft -->\n~~~",
    ),
  );
  const image = await screen.findByAltText(/^Diagram: flowchart LR\s+A-->B/);
  await waitFor(() => expect(image).toBeVisible());
  expect(image.getAttribute("src")).toMatch(/^data:image\/svg/);
  fireEvent.click(screen.getByRole("button", { name: "Show code" }));
  expect(image).not.toBeVisible();
  expect(screen.getByText(/A-->B/)).toBeVisible();
  expect(
    await screen.findByText(/Can’t draw this diagram. Line 2:/),
  ).toBeVisible();
  expect(screen.getByText(/Draft -->/)).toBeVisible();
});

it("finds the code of a diagram only while it shows", async () => {
  render(
    reader("Harbor\n\n~~~mermaid\nflowchart LR\nHarbor-->Hotel\n~~~\n\nHarbor"),
  );
  const image = await screen.findByAltText(/^Diagram:/);
  await waitFor(() => expect(image).toBeVisible());
  fireEvent.keyDown(window, { key: "f", ctrlKey: true });
  fireEvent.change(screen.getByLabelText("Find in document"), {
    target: { value: "harbor" },
  });
  expect(await screen.findByText("2 matches")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Show code" }));
  expect(await screen.findByText("3 matches")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Show diagram" }));
  expect(await screen.findByText("2 matches")).toBeVisible();
});

it("numbers code lines without putting numbers in copies", async () => {
  const { container } = render(reader("~~~js\nlet a\nlet b\n~~~"));
  expect(container.querySelector(".reader-lines")?.textContent).toBe("1\n2");
  const writeText = vi.fn(async (_text: string) => undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  try {
    fireEvent.click(screen.getByLabelText("Copy code"));
    expect(writeText).toHaveBeenLastCalledWith("let a\nlet b\n");
    const article = container.querySelector("article");
    if (!article) throw Error("Missing article");
    await share("Plain text", article, "a.md", "");
    expect(writeText.mock.lastCall?.join().trim()).toBe("let a\nlet b");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("lists the properties of a single file and remembers when they are closed", () => {
  const source = "---\ntitle: Trip\ntags: [a, b]\n---\nText";
  const { unmount } = render(reader(source, { showProperties: true }));
  expect(screen.getByText("Trip")).toBeVisible();
  expect(screen.getByText("b")).toBeVisible();
  const details = screen.getByText("Properties").closest("details");
  if (!details) throw Error("Missing properties");
  details.open = false;
  fireEvent(details, new Event("toggle"));
  unmount();
  render(reader(source, { showProperties: true }));
  expect(screen.getByText("Properties").closest("details")?.open).toBe(false);
  localStorage.removeItem("reading-properties");
});

it("finds words across several spaces as the page shows them", () => {
  const root = document.createElement("div");
  root.append(
    renderDocument("It ends.  Next one.\nLast\n\n~~~\na  b\n~~~").fragment,
  );
  const found = (query: string) =>
    findMatches(root, query).map((range) => range.toString());
  expect(found("ends. next")).toEqual(["ends.  Next"]);
  expect(found("ends.  next")).toEqual(["ends.  Next"]);
  expect(found("one. last")).toEqual(["one.\nLast"]);
  expect(found("it")).toEqual(["It"]);
  // Code shows every space.
  expect(found("a b")).toEqual([]);
  expect(found("a  b")).toEqual(["a  b"]);
});
