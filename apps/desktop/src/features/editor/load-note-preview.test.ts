import { beforeEach, expect, it, vi } from "vitest";
import { loadNotePreview } from "@/features/editor/load-note-preview";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/copper", () => ({ copper: { properties: { read } } }));
beforeEach(() => read.mockReset());

it("shows the title once and loads nothing", async () => {
  read.mockResolvedValue({
    values: {},
    body: "# Garden plan\n\nPlant [beans](beans.md) ![x](https://example.com/x.png)",
  });
  const preview = await loadNotePreview("v", "Home/garden.md");
  expect(preview).toMatchObject({ title: "Garden plan", folder: "Home" });
  expect(preview.body.querySelector("h1, img, a[href], [id]")).toBeNull();
  expect(preview.body.textContent).toContain("Plant beans");
});

it("starts at the heading a link names", async () => {
  read.mockResolvedValue({
    values: { title: "Plan" },
    body: "First\n\n## Next steps\n\nThen",
  });
  const preview = await loadNotePreview("v", "plan.md", "next-steps");
  expect(preview.title).toBe("Plan");
  expect(preview.body.textContent).not.toContain("First");
  expect(preview.body.textContent).toContain("Then");
});

it("says when a note is empty", async () => {
  read.mockResolvedValue({ values: {}, body: "" });
  const preview = await loadNotePreview("v", "a.md");
  expect(preview.body.textContent).toBe("This note is empty.");
});

it("skips a board column when matching a section by name", async () => {
  read.mockResolvedValue({
    values: {},
    body: "<!-- task-board -->\n## Done\n- [x] Example\n<!-- /task-board -->\n\n## Done\nReport",
  });
  const preview = await loadNotePreview("v", "plan.md", "Done");
  expect(preview.body.textContent).toContain("Report");
  expect(preview.body.textContent).not.toContain("Example");
});

it.each(["Budget", "Budget:rocket:"])(
  "locates a repeated heading after %s beyond the preview window and retains the title",
  async (first) => {
    read.mockResolvedValue({
      values: {},
      body:
        `# Accounts\r\n\r\n## ${first}\r\nFirst amount\r\n\r\n` +
        "x".repeat(10000) +
        "\r\n\r\n## Budget\r\nSecond amount",
    });
    const preview = await loadNotePreview("v", "plan.md", "budget-1");
    expect(preview.title).toBe("Accounts");
    expect(preview.body.textContent).toContain("Second amount");
    expect(preview.body.textContent).not.toContain("First amount");
  },
);

it.each([0, 10000])(
  "uses the same copied math heading IDs with %i padding",
  async (size) => {
    read.mockResolvedValue({
      values: {},
      body: `## Rate $x$\nFirst\n\n${"a".repeat(size)}\n\n## Rate x\nSecond`,
    });
    const preview = await loadNotePreview("v", "Rates.md", "rate-x-1");
    expect(preview.body.textContent).toContain("Second");
    expect(preview.body.textContent).not.toContain("First");
  },
);

it.each([0, 10000])(
  "finds visible names and skips equations with %i padding",
  async (size) => {
    const prefix = `${"a".repeat(size)}\n\n`;
    read.mockResolvedValue({
      values: {},
      body:
        prefix +
        "## [Budget](prices.md)\nFirst\n\n## Budget\nSecond\n\n$$x$$\n---\n\nBefore equation target\n\n## x\nAfter target",
    });
    expect(
      (await loadNotePreview("v", "Plan.md", "Budget")).body.textContent,
    ).toContain("First");
    const preview = await loadNotePreview("v", "Plan.md", "x");
    expect(preview.body.textContent).toContain("After target");
    expect(preview.body.textContent).not.toContain("Before equation target");
  },
);
