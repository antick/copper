import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { previewDom } from "./extensions/link-previews";
import { loadNotePreview } from "./load-note-preview";
import { takeNoteHeading } from "./note-heading-requests";
import { PinnedPreviews } from "./pinned-previews";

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

it("loads and pins the second section and opens that same anchor beside the note", async () => {
  read.mockResolvedValueOnce({
    values: {},
    body: "# Costs\n## Budget\nFirst amount\n## Budget\nSecond amount",
  });
  const preview = await loadNotePreview("v", "Costs.md", "budget-1");
  const side = vi.fn();
  render(<PinnedPreviews vaultId="v" onOpenToSide={side} />);
  const tooltip = previewDom(preview, () => tooltip.remove());
  document.body.append(tooltip);
  fireEvent.click(screen.getByText("Pin preview"));
  const pin = screen.getByLabelText("Pinned preview: Costs");
  expect(pin).toHaveTextContent("Second amount");
  expect(pin).not.toHaveTextContent("First amount");
  fireEvent.click(within(pin).getByLabelText("Open to the side"));
  expect(side).toHaveBeenCalledWith("Costs.md");
  expect(takeNoteHeading("v", "Costs.md")).toBe("budget-1");
});
