import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { resolveNoteLink } from "../journal/journal-notes";
import { linkRangeAt } from "./extensions/link-clicks";
import { previewDom } from "./extensions/link-previews";
import { loadNotePreview } from "./load-note-preview";
import { takeNoteHeading } from "./note-heading-requests";
import { PinnedPreviews } from "./pinned-previews";
import { PREVIEW_PATH } from "./preview-path";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/copper", () => ({ copper: { properties: { read } } }));

afterEach(cleanup);

it("pins an independent copy, moves it, opens its heading beside the note and closes it", () => {
  const side = vi.fn();
  render(<PinnedPreviews vaultId="v" onOpenToSide={side} />);
  const body = document.createDocumentFragment();
  body.append("Passage");
  const preview = {
    title: "Notes",
    vaultId: "v",
    path: "Notes.md",
    heading: "Results",
    folder: "",
    body,
  };
  const tooltip = previewDom(preview, () => tooltip.remove());
  document.body.append(tooltip);
  fireEvent.click(screen.getByText("Pin preview"));
  expect(tooltip.isConnected).toBe(false);
  const pin = screen.getByLabelText("Pinned preview: Notes");
  expect(pin.textContent).toContain("Passage");
  fireEvent.keyDown(screen.getByLabelText("Move preview"), {
    key: "ArrowRight",
  });
  expect(pin.style.left).toBe("16px");
  fireEvent.click(screen.getByLabelText("Open to the side"));
  expect(side).toHaveBeenCalledWith("Notes.md");
  expect(takeNoteHeading("v", "Notes.md")).toBe("Results");
  fireEvent.click(screen.getByLabelText("Close preview"));
  expect(pin.isConnected).toBe(false);
  const other = previewDom({ ...preview, vaultId: "another" }, () => {});
  fireEvent.click(within(other).getByText("Pin preview"));
  expect(screen.queryByText("Passage")).toBeNull();
});

it.each([
  ["[[Costs\\|amounts]]", "Costs", undefined],
  ["[[Costs#budget-1\\|amounts]]", "Costs#budget-1", "budget-1"],
])(
  "pins and opens the destination of %s from table source",
  async (wiki, target, anchor) => {
    const row = `| Totals | ${wiki} |`;
    const range = linkRangeAt(row, row.indexOf("amounts"));
    if (!range) throw Error("Missing table link");
    expect(row.slice(range.from, range.to)).toBe(wiki);
    expect(range.link).toEqual({ kind: "wiki", target });
    const path = resolveNoteLink(
      [{ path: "Costs.md", title: "Costs" }],
      range.link.target,
    );
    if (!path) throw Error("Missing note");

    read.mockResolvedValueOnce({
      values: {},
      body: "# Costs\n## Budget\nFirst amount\n## Budget\nSecond amount",
    });
    const preview = await loadNotePreview(
      "v",
      path,
      range.link.target.split("#")[1],
    );
    const side = vi.fn();
    render(<PinnedPreviews vaultId="v" onOpenToSide={side} />);
    const tooltip = previewDom(preview, () => tooltip.remove());
    document.body.append(tooltip);
    fireEvent.click(screen.getByText("Pin preview"));
    const pin = screen.getByLabelText("Pinned preview: Costs");
    expect(pin).toHaveTextContent("Second amount");
    if (anchor) expect(pin).not.toHaveTextContent("First amount");
    else expect(pin).toHaveTextContent("First amount");
    fireEvent.click(within(pin).getByLabelText("Open to the side"));
    expect(side).toHaveBeenCalledWith("Costs.md");
    expect(takeNoteHeading("v", "Costs.md")).toBe(anchor);
  },
);

it("keeps the snapshot and heading through folder moves, rename and undo, then removes trashed pins", () => {
  const side = vi.fn();
  render(<PinnedPreviews vaultId="v" onOpenToSide={side} />);
  const body = document.createDocumentFragment();
  body.append("Original snapshot");
  const tooltip = previewDom(
    {
      vaultId: "v",
      path: "Work/Plan.md",
      folder: "Work",
      title: "Plan",
      heading: "costs",
      body,
    },
    () => tooltip.remove(),
  );
  document.body.append(tooltip);
  fireEvent.click(within(tooltip).getByText("Pin preview"));
  fireEvent.keyDown(screen.getByLabelText("Move preview"), {
    key: "ArrowRight",
  });
  function change(from: string, to?: string, vaultId = "v") {
    fireEvent(
      window,
      new CustomEvent(PREVIEW_PATH, { detail: { vaultId, from, to } }),
    );
  }
  function check(path: string) {
    const pin = screen.getByLabelText("Pinned preview: Plan");
    expect(pin).toHaveTextContent("Original snapshot");
    expect(pin.style.left).toBe("16px");
    fireEvent.click(within(pin).getByLabelText("Open to the side"));
    expect(side).toHaveBeenLastCalledWith(path);
    expect(takeNoteHeading("v", path)).toBe("costs");
  }
  change("Work", undefined, "other");
  change("Wor");
  change("Work", "Archive/Work");
  check("Archive/Work/Plan.md");
  change("Archive/Work/Plan.md", "Archive/Work/Costs.md");
  check("Archive/Work/Costs.md");
  change("Archive/Work/Costs.md", "Archive/Work/Plan.md");
  check("Archive/Work/Plan.md");
  change("Archive");
  expect(screen.queryByText("Original snapshot")).toBeNull();
});
