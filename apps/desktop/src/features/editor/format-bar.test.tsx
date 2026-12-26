import type { EditorView } from "@codemirror/view";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  createCopperEditor,
  setCopperEditorReadOnly,
} from "@/features/editor/create-editor";
import { FormatBar } from "@/features/editor/format-bar";
import { normalizeSettings } from "@/lib/copper/settings";

let view: EditorView;
afterEach(() => {
  view.destroy();
  document.body.replaceChildren();
});
function show(doc: string, from = 0, to = from) {
  view = createCopperEditor({ parent: document.body, doc });
  view.dispatch({ selection: { anchor: from, head: to } });
  render(
    <TooltipProvider>
      <FormatBar view={view} />
    </TooltipProvider>,
  );
}
const text = () => view.state.doc.toString();
const button = (name: string) => screen.getByRole("button", { name });
const select = (from: number, to = from) =>
  act(() => view.dispatch({ selection: { anchor: from, head: to } }));

describe("format bar", () => {
  it("formats the selection, keeps it, and takes the format away again", async () => {
    show("one two", 4, 7);
    await userEvent.click(button("Bold"));
    expect(text()).toBe("one **two**");
    expect(button("Bold")).toHaveAttribute("aria-pressed", "true");
    expect(view.hasFocus).toBe(true);
    await userEvent.click(button("Bold"));
    expect(text()).toBe("one two");
    expect(button("Bold")).toHaveAttribute("aria-pressed", "false");
  });

  it("follows the cursor", () => {
    show("plain\n- [ ] do *this*\n```\n- code\n```");
    expect(button("Task")).toHaveAttribute("aria-pressed", "false");
    select(16);
    expect(button("Task")).toHaveAttribute("aria-pressed", "true");
    expect(button("Bullet list")).toHaveAttribute("aria-pressed", "false");
    expect(button("Italic")).toHaveAttribute("aria-pressed", "true");
    select(text().indexOf("- code") + 3);
    expect(button("Bullet list")).toHaveAttribute("aria-pressed", "false");
  });

  it("changes the text style from its menu", async () => {
    show("Title");
    await userEvent.click(button("Text style: Text"));
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: /Heading 2/ }),
    );
    expect(text()).toBe("## Title");
    expect(button("Text style: Heading 2")).toBeInTheDocument();
  });

  it("adds a table apart from the text around it", async () => {
    show("Above\nBelow", 2);
    await userEvent.click(button("Table"));
    expect(text()).toBe(
      "Above\n\n| Column | Column |\n| --- | --- |\n|  |  |\n\nBelow",
    );
    // The first title is selected, ready to be typed over.
    expect(document.activeElement?.tagName).toBe("TH");
    expect(window.getSelection()?.toString()).toBe("Column");
    await userEvent.click(button("Bold"));
    expect(text()).toContain("| **Column** | Column |");
  });

  it("is one stop for Tab, with arrow keys inside and Escape back", async () => {
    show("x");
    const user = userEvent.setup();
    const buttons = screen.getAllByRole("button");
    expect(buttons.filter((item) => item.tabIndex === 0)).toHaveLength(1);
    act(() => buttons[0]?.focus());
    await user.keyboard("{ArrowRight}");
    expect(button("Task")).toHaveFocus();
    await user.keyboard("{Home}{ArrowLeft}");
    expect(button("Table")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(view.hasFocus).toBe(true);
  });

  it("leaves a locked note alone", async () => {
    show("one", 0, 3);
    act(() => setCopperEditorReadOnly(view, true));
    await userEvent.click(button("Bold"));
    await userEvent.click(button("Table"));
    expect(text()).toBe("one");
  });
});

it("is on unless it was turned off", () => {
  expect(normalizeSettings({}).formatBar).toBe(true);
  expect(normalizeSettings({ formatBar: false }).formatBar).toBe(false);
});
