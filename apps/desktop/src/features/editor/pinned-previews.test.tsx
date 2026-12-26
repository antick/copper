import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { previewDom } from "./extensions/link-previews";
import { takeNoteHeading } from "./note-heading-requests";
import { PinnedPreviews } from "./pinned-previews";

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
