import { EditorView } from "@codemirror/view";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { linkRangeAt } from "@/features/editor/extensions/link-clicks";
import { findHeading } from "@/features/editor/extensions/note-headings";
import { SECTION_JUMP } from "@/features/editor/reading-location";
import {
  getAppShellMocks,
  renderShell,
  resetAppShellMocks,
} from "./app-shell-test-harness";

it.each(["Enter", "double-click"])(
  "returns to the previous position after a search within the active note via %s",
  async (method) => {
    resetAppShellMocks();
    const user = userEvent.setup();
    getAppShellMocks().noteText = "At the start\n\nNear the footbridge";
    getAppShellMocks().searchHits = [
      {
        path: "Inbox/copper.md",
        title: "Trail guide",
        snippet: "Near the footbridge",
        tags: [],
        mtimeNs: 1,
      },
    ];
    renderShell({ realEditor: true });
    await user.click(await screen.findByText("Copper MVP"));
    const host = await screen.findByTestId("copper-editor");
    const editor = host.querySelector<HTMLElement>(".cm-editor");
    const view = editor && EditorView.findFromDOM(editor);
    if (!view) throw Error("Missing editor");
    view.scrollDOM.scrollTop = 236;
    await user.click(screen.getByRole("button", { name: "Search Vault" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Search Vault" }),
    );
    await user.type(dialog.getByRole("textbox"), "footbridge");
    await dialog.findByText("Trail guide");
    let jumps = 0;
    const countJump = () => {
      jumps++;
    };
    window.addEventListener(SECTION_JUMP, countJump);
    try {
      if (method === "Enter") await user.keyboard("{Enter}");
      else await user.dblClick(dialog.getByText("Trail guide"));
    } finally {
      window.removeEventListener(SECTION_JUMP, countJump);
    }
    expect(jumps).toBe(1);
    if (method === "double-click")
      expect(screen.getByRole("tab", { name: /copper.md/i })).toHaveAttribute(
        "data-preview",
        "false",
      );
    expect(
      view.state.sliceDoc(
        view.state.selection.main.from,
        view.state.selection.main.to,
      ),
    ).toBe("footbridge");
    view.scrollDOM.scrollTop = 800;
    const back = screen.getByRole("button", { name: "Back" });
    expect(back).toBeEnabled();
    await user.click(back);
    await waitFor(() => expect(view.scrollDOM.scrollTop).toBe(236));
    await user.click(screen.getByRole("button", { name: "Forward" }));
    await waitFor(() => expect(view.scrollDOM.scrollTop).toBe(800));
  },
);

it("counts formatted headings and hyphenated references at the resolved outline entry", async () => {
  resetAppShellMocks();
  const mocks = getAppShellMocks();
  mocks.noteText = "## Next *Steps*\nTry this";
  mocks.backlinks = [
    {
      sourcePath: "Guide.md",
      targetRaw: "Copper",
      targetHeading: "next-steps",
    },
  ];
  renderShell({ realEditor: true });
  await userEvent.setup().click(await screen.findByText("Copper MVP"));
  expect(
    await screen.findByLabelText("1 reference to Next *Steps*"),
  ).toHaveTextContent("1");
});

it.each(["Budget", "_Budget_", "[Budget](prices.md)"])(
  "counts and opens the second occurrence of %s",
  async (label) => {
    resetAppShellMocks();
    const mocks = getAppShellMocks();
    mocks.noteText = `## ${label}\nFirst\n## ${label}\nSecond`;
    mocks.backlinks = [
      {
        sourcePath: "Guide.md",
        targetRaw: "Copper",
        targetHeading: "budget-1",
      },
    ];
    renderShell({ realEditor: true });
    const user = userEvent.setup();
    await user.click(await screen.findByText("Copper MVP"));
    const outline = await screen.findByRole("navigation", {
      name: "Note outline",
    });
    const entries = within(outline).getAllByRole("listitem");
    expect(
      within(entries[1]).getByLabelText(`1 reference to ${label}`),
    ).toHaveTextContent("1");
    expect(
      within(entries[0]).queryByLabelText(`1 reference to ${label}`),
    ).toBeNull();
    await user.click(within(entries[1]).getByRole("button", { name: label }));
    const host = await screen.findByTestId("copper-editor");
    const editor = host.querySelector<HTMLElement>(".cm-editor");
    const view = editor && EditorView.findFromDOM(editor);
    if (!view) throw Error("Missing editor");
    expect(view.state.selection.main.head).toBe(view.state.doc.line(3).to);
  },
);

it("assigns reference-style heading counts using definitions below the headings", async () => {
  resetAppShellMocks();
  const mocks = getAppShellMocks();
  mocks.noteText = "## [Budget][price]\n## Budget\n\n[price]: prices.md";
  mocks.backlinks = [
    "budget",
    "Budget",
    "budget-1",
    "budget-1",
    "budget-1",
  ].map((targetHeading, i) => ({
    sourcePath: `Guide${i}.md`,
    targetRaw: "Copper",
    targetHeading,
  }));
  renderShell({ realEditor: true });
  await userEvent.setup().click(await screen.findByText("Copper MVP"));
  const outline = await screen.findByRole("navigation", {
    name: "Note outline",
  });
  expect(
    within(outline).getByLabelText("2 references to [Budget][price]"),
  ).toHaveTextContent("2");
  expect(
    within(outline).getByLabelText("3 references to Budget"),
  ).toHaveTextContent("3");
});

it.each(["copper", "Inbox/copper", null])(
  "copies the selected Budget occurrence from the editor menu (indexed name: %s)",
  async (indexed) => {
    resetAppShellMocks();
    const user = userEvent.setup();
    const mocks = getAppShellMocks();
    mocks.noteText = "## [Budget](prices.md)\nFirst\n\n## Budget\nSecond";
    if (indexed)
      mocks.suggestLinks.mockResolvedValueOnce([
        {
          path: "Inbox/copper.md",
          title: "Copper MVP",
          heading: "Budget",
          link: `${indexed}#Budget`,
        },
      ]);
    renderShell({ realEditor: true });
    await user.click(await screen.findByText("Copper MVP"));
    const host = await screen.findByTestId("copper-editor");
    const editor = host.querySelector<HTMLElement>(".cm-editor");
    const view = editor && EditorView.findFromDOM(editor);
    if (!view) throw Error("Missing editor");
    const line = view.state.doc.line(4);
    const coords = vi.spyOn(view, "posAtCoords").mockReturnValue(line.to);
    try {
      fireEvent.contextMenu(view.contentDOM);
    } finally {
      coords.mockRestore();
    }
    await user.click(await screen.findByText("Copy link to this heading"));
    const copied = await navigator.clipboard.readText();
    expect(copied).toBe(`[[${indexed ?? "Inbox/copper"}#budget-1]]`);
    const link = linkRangeAt(copied, 4)?.link;
    expect(
      findHeading(view.state, link?.target.split("#")[1] ?? "")?.from,
    ).toBe(line.from);
  },
);

it.each([0, 180])(
  "counts and selects the second identical citation with alias length %i",
  async (size) => {
    resetAppShellMocks();
    const mocks = getAppShellMocks();
    const citation = size
      ? `[[copper#budget|${"a".repeat(size)}]]`
      : "[[copper#budget]]";
    const prefix = size ? "x".repeat(90) : "See ";
    const excerpt = `${prefix}${citation} and ${prefix}${citation}`;
    mocks.noteText = `## Budget\n${excerpt}`;
    mocks.backlinks = [excerpt.indexOf("[["), excerpt.lastIndexOf("[[")].map(
      (column) => ({
        sourcePath: "Inbox/copper.md",
        targetRaw: "copper",
        targetHeading: "budget",
        line: 2,
        column,
        citation,
        excerpt: size ? excerpt.slice(0, 260) : excerpt,
      }),
    );
    renderShell({ realEditor: true });
    const user = userEvent.setup();
    await user.click(await screen.findByText("Copper MVP"));
    await user.click(await screen.findByLabelText("2 references to Budget"));
    const refs = within(
      await screen.findByLabelText("References to Budget"),
    ).getAllByRole("button");
    expect(refs[1].querySelector("mark")?.textContent).toBe(
      citation.slice(0, 170),
    );
    await user.click(refs[1]);
    const host = await screen.findByTestId("copper-editor");
    const editor = host.querySelector<HTMLElement>(".cm-editor");
    const view = editor && EditorView.findFromDOM(editor);
    if (!view) throw Error("Missing editor");
    const { from, to } = view.state.selection.main;
    expect(from).toBe(mocks.noteText.lastIndexOf("[["));
    expect(view.state.sliceDoc(from, to)).toBe(citation);
  },
);
