import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BacklinkButton } from "../features/backlinks/backlink-button";
import {
  requestNoteHeading,
  requestNoteLine,
} from "../features/editor/note-heading-requests";
import { trackReader } from "../features/editor/reading-location";
import { Reader } from "./reader";
import { renderDocument } from "./render";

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
  const [first, last] = screen.getAllByText(excerpt);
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
  const find = vi.fn((text: string) => {
    if (text !== "Needle" || target.closest("[hidden]")) return false;
    window.getSelection()?.selectAllChildren(target);
    return true;
  });
  vi.stubGlobal("find", find);
  try {
    fireEvent.click(screen.getByText("Find"));
    const input = screen.getByLabelText("Find in document");
    for (const value of ["Missing", "Needle"]) {
      fireEvent.change(input, { target: { value } });
      fireEvent.click(screen.getByText("Next"));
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
  } finally {
    window.getSelection()?.removeAllRanges();
    vi.unstubAllGlobals();
  }
});
