import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useReducer } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  normalizeSession,
  sessionReducer,
} from "@/features/tabs/session-reducer";
import { TabStrip, tabDropEdge } from "@/features/tabs/tab-strip";

describe("TabStrip", () => {
  it("picks the insert edge from the pointer midpoint", () => {
    const rect = { left: 40, width: 80 };
    expect(tabDropEdge(50, rect)).toBe("before");
    expect(tabDropEdge(110, rect)).toBe("after");
  });

  it("keeps an empty drag strip for the editor header", () => {
    const { container } = render(
      <TabStrip
        tabs={[]}
        onActivate={vi.fn()}
        onPin={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("tablist", { name: "Open notes" })).toBeVisible();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(container.querySelector(".copper-tab-strip")).toHaveAttribute(
      "data-copper-drag-region",
    );
  });

  it("renders a single italic preview and pins it on double-click", async () => {
    const user = userEvent.setup();
    const onActivate = vi.fn();
    const onPin = vi.fn();
    render(
      <TabStrip
        tabs={[{ id: "Notes/preview.md", label: "preview.md", preview: true }]}
        activeId="Notes/preview.md"
        onActivate={onActivate}
        onPin={onPin}
        onClose={vi.fn()}
      />,
    );

    const tab = screen.getByRole("tab", { name: /preview\.md/i });
    expect(tab).toHaveAttribute("data-preview", "true");
    await user.dblClick(tab);
    expect(onActivate).toHaveBeenCalled();
    expect(onPin).toHaveBeenCalledWith("Notes/preview.md");
  });

  it("closes with the middle button and tells same names apart", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onActivate = vi.fn();
    render(
      <TabStrip
        tabs={[{ id: "api/README.md", label: "README.md", detail: "api" }]}
        onActivate={onActivate}
        onPin={vi.fn()}
        onClose={onClose}
      />,
    );
    const tab = screen.getByRole("tab", { name: /README\.md in api/ });
    await user.pointer({ keys: "[MouseMiddle]", target: tab });
    expect(onClose).toHaveBeenCalledWith("api/README.md");
    expect(onActivate).not.toHaveBeenCalled();
  });

  it("activates from the keyboard and closes without pinning", async () => {
    const user = userEvent.setup();
    const onActivate = vi.fn();
    const onPin = vi.fn();
    const onClose = vi.fn();
    render(
      <TabStrip
        tabs={[
          { id: "a.md", label: "a.md", preview: false },
          { id: "b.md", label: "b.md", preview: true },
        ]}
        activeId="a.md"
        onActivate={onActivate}
        onPin={onPin}
        onClose={onClose}
      />,
    );

    const second = screen.getByRole("tab", { name: /b\.md/i });
    second.focus();
    await user.keyboard("{Enter}");
    expect(onActivate).toHaveBeenCalledWith("b.md");

    const close = second.querySelector<HTMLElement>("[data-tab-close]");
    if (!close) throw new Error("Close target was not rendered");
    await user.click(close);
    expect(onClose).toHaveBeenCalledWith("b.md");
    expect(onPin).not.toHaveBeenCalled();
  });

  it("keeps one header and keyboard focus when crossing a group", async () => {
    const user = userEvent.setup();
    const group = { name: "Trip", color: "blue" as const, collapsed: false };
    function Strip() {
      const [session, dispatch] = useReducer(
        sessionReducer,
        normalizeSession({
          tabs: [
            "x",
            { path: "a", preview: false, group },
            { path: "b", preview: false, group },
          ],
          activePath: "x",
        }),
      );
      return (
        <TabStrip
          tabs={session.tabs.map(({ path, group }) => ({
            id: path,
            label: path,
            group,
          }))}
          activeId={session.activePath}
          onActivate={vi.fn()}
          onPin={vi.fn()}
          onClose={vi.fn()}
          onReorder={(from, to) => dispatch({ type: "reorder", from, to })}
        />
      );
    }
    render(<Strip />);
    const [x, a, b] = screen.getAllByRole("tab");
    fireEvent.dragStart(x);
    fireEvent.drop(a);
    expect(screen.getAllByRole("tab")).toEqual([a, b, x]);
    expect(screen.getByRole("button", { name: /Trip/ })).toBeVisible();
    x.focus();
    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(screen.getAllByRole("tab")).toEqual([x, a, b]);
    expect(screen.getByRole("button", { name: /Trip/ })).toBeVisible();
    expect(x).toHaveFocus();
    expect(x).toHaveAttribute("aria-selected", "true");
  });

  it("reorders tabs with pointer drag and Alt+Arrow", async () => {
    const user = userEvent.setup();
    const onReorder = vi.fn();
    render(
      <TabStrip
        tabs={[
          { id: "a.md", label: "a.md" },
          { id: "b.md", label: "b.md" },
        ]}
        activeId="a.md"
        onActivate={vi.fn()}
        onPin={vi.fn()}
        onClose={vi.fn()}
        onReorder={onReorder}
      />,
    );

    const [first, second] = screen.getAllByRole("tab");
    fireEvent.dragStart(first);
    fireEvent.dragOver(second, { clientX: 8 });
    expect(second).toHaveAttribute("data-drop-edge");
    fireEvent.drop(second);
    expect(onReorder).toHaveBeenCalledWith(0, 1);
    expect(second).not.toHaveAttribute("data-drop-edge");

    second.focus();
    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(onReorder).toHaveBeenCalledWith(1, 0);
  });
});

describe("TabStrip drops from another strip", () => {
  function transfer(type: string, id: string) {
    const data = new Map([[type, id]]);
    return {
      getData: (key: string) => data.get(key) ?? "",
      setData: (key: string, value: string) => data.set(key, value),
      types: [...data.keys()],
    };
  }

  it("inserts a tab from another strip beside the target tab or at the end", () => {
    const onDropTab = vi.fn();
    const onReorder = vi.fn();
    render(
      <TabStrip
        tabs={[
          { id: "a.md", label: "a.md" },
          { id: "b.md", label: "b.md" },
        ]}
        onActivate={vi.fn()}
        onPin={vi.fn()}
        onClose={vi.fn()}
        onReorder={onReorder}
        dragType="application/x-test-tab"
        onDropTab={onDropTab}
      />,
    );
    const [first] = screen.getAllByRole("tab");
    const dataTransfer = transfer("application/x-test-tab", "z.md");
    fireEvent.dragOver(first, { dataTransfer });
    // jsdom gives drag events no pointer position, so this lands after the tab.
    fireEvent.drop(first, { dataTransfer });
    expect(onDropTab).toHaveBeenCalledWith("z.md", 1);
    fireEvent.drop(screen.getByRole("tablist"), { dataTransfer });
    expect(onDropTab).toHaveBeenLastCalledWith("z.md", 2);
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("ignores drags of other kinds", () => {
    const onDropTab = vi.fn();
    render(
      <TabStrip
        tabs={[{ id: "a.md", label: "a.md" }]}
        onActivate={vi.fn()}
        onPin={vi.fn()}
        onClose={vi.fn()}
        dragType="application/x-test-tab"
        onDropTab={onDropTab}
      />,
    );
    const dataTransfer = transfer("text/plain", "z.md");
    fireEvent.drop(screen.getByRole("tab"), { dataTransfer });
    expect(onDropTab).not.toHaveBeenCalled();
  });
});

describe("TabStrip after a tab leaves for another strip", () => {
  it("treats the next drop from another strip as a move, not a reorder", async () => {
    const type = "application/x-test-tab";
    const first = { onDropTab: vi.fn(), onReorder: vi.fn() };
    const second = { onDropTab: vi.fn(), onReorder: vi.fn() };
    const common = { onActivate: vi.fn(), onPin: vi.fn(), onClose: vi.fn() };
    const strips = (left: string[], right: string[]) => (
      <>
        <TabStrip
          ariaLabel="Left"
          tabs={left.map((id) => ({ id, label: id }))}
          dragType={type}
          {...common}
          {...first}
        />
        <TabStrip
          ariaLabel="Right"
          tabs={right.map((id) => ({ id, label: id }))}
          dragType={type}
          {...common}
          {...second}
        />
      </>
    );
    const { rerender } = render(strips(["a.md", "b.md"], ["z.md"]));
    const data = new Map<string, string>();
    const dataTransfer = {
      getData: (key: string) => data.get(key) ?? "",
      setData: (key: string, value: string) => data.set(key, value),
      get types() {
        return [...data.keys()];
      },
    };
    const left = () => screen.getByRole("tablist", { name: "Left" });
    const right = () => screen.getByRole("tablist", { name: "Right" });
    fireEvent.dragStart(within(left()).getByRole("tab", { name: /a\.md/ }), {
      dataTransfer,
    });
    // The right strip's tab takes the drop and stops it from bubbling.
    fireEvent.drop(within(right()).getByRole("tab"), { dataTransfer });
    expect(second.onDropTab).toHaveBeenCalledWith("a.md", 1);
    // The tab leaves the left strip, so its dragend never reaches React.
    rerender(strips(["b.md"], ["z.md", "a.md"]));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const incoming = new Map([[type, "z.md"]]);
    fireEvent.drop(within(left()).getByRole("tab"), {
      dataTransfer: {
        getData: (key: string) => incoming.get(key) ?? "",
        types: [type],
      },
    });
    expect(first.onReorder).not.toHaveBeenCalled();
    expect(first.onDropTab).toHaveBeenCalledWith("z.md", 1);
  });
});
