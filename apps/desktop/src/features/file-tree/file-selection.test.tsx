import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  FileSelectionBar,
  useFileSelection,
} from "@/features/file-tree/file-selection";

const FILES = ["a.md", "b.md", "c.pdf", "d.md"];
const asked = vi.fn();
const listen = (event: Event) =>
  asked(event.type, (event as CustomEvent).detail);

function List({ files = FILES, open = "a.md" }) {
  const selection = useFileSelection(files, open);
  return (
    <TooltipProvider>
      {files.map((path) => (
        <button
          key={path}
          type="button"
          aria-pressed={selection.chosen.has(path)}
          onClick={(event) => {
            if (!selection.pick(event, path)) asked("open", path);
          }}
        >
          {path}
        </button>
      ))}
      <FileSelectionBar {...selection} />
    </TooltipProvider>
  );
}
const chosen = () =>
  FILES.filter(
    (name) =>
      screen.getByRole("button", { name }).getAttribute("aria-pressed") ===
      "true",
  );

afterEach(() => asked.mockReset());

it("selects single files and ranges, and acts on all of them", async () => {
  const names = ["move-files", "remove-files"].map(
    (n) => `copper:request-${n}`,
  );
  for (const name of names) window.addEventListener(name, listen);
  const user = userEvent.setup();
  render(<List />);
  await user.click(screen.getByText("a.md"));
  expect(asked).toHaveBeenLastCalledWith("open", "a.md");
  expect(chosen()).toEqual([]);

  await user.keyboard("{Control>}");
  await user.click(screen.getByText("c.pdf"));
  await user.keyboard("{/Control}");
  // The open file takes part.
  expect(chosen()).toEqual(["a.md", "c.pdf"]);
  await user.click(screen.getByRole("button", { name: "Move to…" }));
  expect(asked).toHaveBeenLastCalledWith("copper:request-move-files", {
    paths: ["a.md", "c.pdf"],
  });

  await user.keyboard("{Shift>}");
  await user.click(screen.getByText("d.md"));
  await user.keyboard("{/Shift}");
  expect(chosen()).toEqual(["c.pdf", "d.md"]);
  await user.click(screen.getByRole("button", { name: "Archive" }));
  expect(asked).toHaveBeenLastCalledWith("copper:request-remove-files", {
    paths: ["d.md"],
    to: "archive",
  });
  expect(chosen()).toEqual([]);
  for (const name of names) window.removeEventListener(name, listen);
});

it("starts a range at a file that is in the list", async () => {
  const user = userEvent.setup();
  const all = ["In/x.md", ...FILES];
  const { rerender } = render(<List files={all} open="In/x.md" />);
  await user.click(screen.getByText("In/x.md"));
  // The folder of the clicked file closes.
  rerender(<List open="In/x.md" />);
  await user.keyboard("{Shift>}");
  await user.click(screen.getByText("d.md"));
  expect(chosen()).toEqual(["d.md"]);
  rerender(<List open="c.pdf" />);
  await user.click(screen.getByText("d.md"));
  await user.keyboard("{/Shift}");
  expect(chosen()).toEqual(["c.pdf", "d.md"]);
});
