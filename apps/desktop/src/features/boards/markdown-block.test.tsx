import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MarkdownBlock } from "@/features/boards/markdown-block";
import { takePdfPage } from "@/features/library/pdf-page-requests";

it("opens links to files, and never follows a link into the page", () => {
  const open = vi.fn();
  render(
    <MarkdownBlock
      vaultId="v"
      path="Notes/a.md"
      onOpenPath={open}
      source={
        "Text[^1] [heading](#plan) [note](../Work/b%20c.md#part) [pdf](p.pdf#page=3) [out](../../x.md) [web](https://example.com)\n\n[^1]: Note"
      }
    />,
  );
  // fireEvent returns false when the default action was prevented.
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("link", { name }));
  expect(click("[1]")).toBe(false);
  expect(click("heading")).toBe(false);
  expect(click("out")).toBe(false);
  expect(open).not.toHaveBeenCalled();
  expect(click("note")).toBe(false);
  expect(open).toHaveBeenLastCalledWith("Work/b c.md");
  expect(click("pdf")).toBe(false);
  expect(open).toHaveBeenLastCalledWith("Notes/p.pdf");
  expect(takePdfPage("v", "Notes/p.pdf")).toBe(3);
  // The preload script handles web links.
  expect(click("web")).toBe(true);
  expect(open).toHaveBeenCalledTimes(2);
});
