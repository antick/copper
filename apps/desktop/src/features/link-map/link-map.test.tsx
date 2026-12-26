import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createLayout } from "@/features/link-map/layout";
import { filterMap, LinkMapPane } from "@/features/link-map/link-map-pane";
import { NoteMap, ringPlaces } from "@/features/link-map/note-map";
import type { LinkMap } from "../../../shared/link-map";

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/lib/copper", () => ({ copper: { linkMap: mocks } }));

const node = (title: string, kind: "note" | "board" = "note") => ({
  path: `${title}.${kind === "note" ? "md" : "canvas"}`,
  title,
  kind,
});
const MAP: LinkMap = {
  nodes: [
    node("Trip"),
    node("Harbor"),
    node("Budget"),
    node("Alone"),
    node("Plan", "board"),
  ],
  links: [
    [0, 1],
    [0, 2],
    [2, 4],
  ],
};
const show = (element: ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>{element}</TooltipProvider>
    </QueryClientProvider>,
  );
beforeEach(() => mocks.load.mockResolvedValue(MAP));

describe("layout", () => {
  it("rests with linked notes near each other and none on top", () => {
    const links = Array.from(
      { length: 60 },
      (_, index) => [index % 6, index + 6] as const,
    );
    const layout = createLayout(80, links);
    let steps = 0;
    while (layout.step() && steps < 1000) steps++;
    expect(steps).toBeLessThan(400);
    const distance = (a: number, b: number) =>
      Math.hypot(layout.x[a] - layout.x[b], layout.y[a] - layout.y[b]);
    const linked =
      links.reduce((sum, [a, b]) => sum + distance(a, b), 0) / links.length;
    const others =
      links.reduce(
        (sum, [a], index) => sum + distance(a, 6 + ((index + 3) % 60)),
        0,
      ) / links.length;
    expect(linked).toBeLessThan(others);
    for (let a = 0; a < 80; a++) {
      expect(Number.isFinite(layout.x[a])).toBe(true);
      for (let b = a + 1; b < 80; b++)
        expect(distance(a, b)).toBeGreaterThan(4);
    }
  });
  it("keeps places on rings apart", () => {
    for (const count of [1, 8, 20]) {
      const places = ringPlaces(count).map(
        ({ left, top }) => `${left.toFixed(1)},${top.toFixed(1)}`,
      );
      expect(new Set(places).size).toBe(count);
    }
  });
});

describe("map of the Vault", () => {
  it("leaves out notes without links and boards", () => {
    expect(
      filterMap(MAP, { alone: false, boards: false }).nodes.map(
        ({ title }) => title,
      ),
    ).toEqual(["Trip", "Harbor", "Budget"]);
    expect(filterMap(MAP, { alone: true, boards: false })).toMatchObject({
      links: [
        [0, 1],
        [0, 2],
      ],
    });
  });
  it("finds and opens notes with the keyboard", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    show(<LinkMapPane vaultId="v" onOpen={onOpen} />);
    const list = await screen.findByRole("navigation", {
      name: "Notes on the map",
    });
    expect(within(list).getAllByRole("button")).toHaveLength(5);
    await user.type(screen.getByLabelText("Find on the map"), "har");
    expect(within(list).getAllByRole("button")).toHaveLength(1);
    within(list).getByRole("button").focus();
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledWith("Harbor.md");
  });
});

describe("map around a note", () => {
  it("moves a chosen note to the middle and opens the middle", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    show(
      <NoteMap vaultId="v" path="Trip.md" onOpen={onOpen} onClose={vi.fn()} />,
    );
    await user.click(
      await screen.findByRole("button", { name: "Show links of Budget" }),
    );
    expect(
      screen.getByRole("button", { name: "Show links of Plan" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Budget" }));
    expect(onOpen).toHaveBeenCalledWith("Budget.md");
  });
  it("says when a note has no links", async () => {
    show(
      <NoteMap
        vaultId="v"
        path="Alone.md"
        onOpen={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByText(/has no links yet/)).toBeVisible();
  });
});
