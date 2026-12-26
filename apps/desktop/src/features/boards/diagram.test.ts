import { describe, expect, it } from "vitest";
import {
  type CanvasDocument,
  newId,
  parseCanvas,
} from "@/features/boards/json-canvas";
import {
  type Diagram,
  diagramBoard,
  outlineDiagram,
  parseDiagram,
} from "../../../shared/diagram";

const board = (diagram: Diagram) => parseCanvas(diagramBoard(diagram, newId));
function overlaps({ nodes }: CanvasDocument) {
  return nodes.some((a, index) =>
    nodes
      .slice(index + 1)
      .some(
        (b) =>
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height,
      ),
  );
}

describe("outlines", () => {
  it("joins nested items to the one above them", () => {
    const outline = outlineDiagram(
      "---\nlist:\n  - no\n---\n# Trip\n\n- Travel\n  - [ ] Train\n    1. Seat\n  - Taxi\n\n```\n- code\n```\n",
      "Trip",
    );
    expect(outline?.nodes.map(({ text }) => text)).toEqual([
      "Travel",
      "Train",
      "Seat",
      "Taxi",
    ]);
    expect(outline?.edges).toEqual([
      { from: "item-1", to: "item-2" },
      { from: "item-2", to: "item-3" },
      { from: "item-1", to: "item-4" },
    ]);
  });

  it("puts the title before several lists", () => {
    const outline = outlineDiagram(
      "- A\n\t- B\n\nText\n\n  - C\n\n---\n",
      "Plan",
    );
    expect(outline?.nodes[0]).toEqual({ id: "title", text: "Plan" });
    expect(outline?.edges).toHaveLength(3);
  });

  it("reads a note that starts with a divider", () => {
    expect(outlineDiagram("---\nText\n\n- A\n", "T")?.nodes).toHaveLength(1);
  });

  it("says when there is no list or too much of it", () => {
    expect(outlineDiagram("Just text\n\n---\n* * *", "A")).toBeNull();
    expect(() => outlineDiagram("- a\n".repeat(200), "A")).toThrow("200 cards");
  });
});

describe("layout", () => {
  it("follows the arrows to the right without overlaps", () => {
    const { nodes, edges } = board({
      nodes: [
        { id: "a", text: "Start", shape: "ellipse" },
        { id: "b", text: "Ready?", shape: "diamond" },
        { id: "c", text: "A long text ".repeat(20) },
        { id: "d", text: "End" },
      ],
      edges: [
        { from: "a", to: "b" },
        { from: "b", to: "c", label: "no" },
        { from: "b", to: "d", label: "yes" },
        { from: "c", to: "b" },
        { from: "a", to: "d" },
      ],
    });
    const [a, b, c, d] = nodes;
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
    expect(b.x).toBeLessThan(d.x);
    expect(b).toMatchObject({ copperShape: "diamond" });
    expect(edges[1]).toMatchObject({ label: "no", toEnd: "arrow" });
    expect(edges[3]).toMatchObject({ fromSide: "bottom", toSide: "bottom" });
    expect(overlaps({ nodes, edges })).toBe(false);
  });

  it("never overlaps in a large or tangled diagram", () => {
    const nodes = Array.from({ length: 150 }, (_, n) => ({
      id: `${n}`,
      text: "x".repeat((n * 37) % 300) || "x",
      shape: (["rectangle", "ellipse", "diamond"] as const)[n % 3],
    }));
    const edges = Array.from({ length: 400 }, (_, n) => ({
      from: `${(n * 7) % 150}`,
      to: `${(n * 13 + 1) % 150}`,
    })).filter(({ from, to }) => from !== to);
    expect(overlaps(board({ nodes, edges }))).toBe(false);
    const wide = { id: "w", text: "y".repeat(500), shape: "diamond" as const };
    expect(
      overlaps(
        board({
          nodes: [wide, ...nodes.slice(0, 3)],
          edges: [
            { from: "w", to: "0" },
            { from: "0", to: "1" },
            { from: "0", to: "2" },
          ],
        }),
      ),
    ).toBe(false);
  });
});

describe("lists of boxes", () => {
  it("reads JSON with words around it", () => {
    expect(
      parseDiagram(
        'Here:\n```json\n{"nodes":[{"id":"a","text":" A "},{"id":"b","text":"B","shape":"ellipse"}],"edges":[{"from":"a","to":"b","label":""}]}\n```',
      ),
    ).toEqual({
      nodes: [
        { id: "a", text: "A" },
        { id: "b", text: "B", shape: "ellipse" },
      ],
      edges: [{ from: "a", to: "b" }],
    });
  });

  it.each([
    "no",
    "{}",
    '{"nodes":[]}',
    '{"nodes":[{"id":"a"}]}',
    '{"nodes":[{"id":"a","text":"A"},{"id":"a","text":"B"}]}',
    '{"nodes":[{"id":"a","text":"A","shape":"star"}]}',
    '{"nodes":[{"id":"a","text":"A"}],"edges":[{"from":"a","to":"b"}]}',
    '{"nodes":[{"id":"a","text":"A"}],"edges":[{"from":"a","to":"a"}]}',
  ])("refuses %s", (source) => expect(() => parseDiagram(source)).toThrow());
});
