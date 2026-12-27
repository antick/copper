import { expect, it, vi } from "vitest";
import { buildNoteExport } from "@/features/export/note-export";

const todo = (path: string, line: number, text: string, done = false) => ({
  path,
  line,
  text,
  done,
});
vi.mock("@/lib/copper", () => ({
  copper: {
    search: {
      records: async () =>
        ["Me.md", "B.md", "A.md"].map((path) => ({ path, title: path })),
    },
    noteTodos: {
      list: async () => [
        todo("A.md", 1, "Alpha open"),
        todo("A.md", 2, "Alpha done", true),
        todo("B.md", 1, "Beta open"),
        todo("Me.md", 1, "Own open"),
        todo("Other.md", 1, "Other open"),
      ],
    },
  },
}));

const exported = async (query: string) => {
  const html = await buildNoteExport(
    "v",
    "Me.md",
    `\`\`\`query\n${query}\nshow: todos\n\`\`\``,
  );
  const page = new DOMParser().parseFromString(html, "text/html");
  return [...page.querySelectorAll("li")].map((item) =>
    item.textContent?.trim(),
  );
};

it("exports the to-dos that the list shows", async () => {
  expect(await exported("has:todo OR has:done")).toEqual([
    "Beta open",
    "Alpha open",
    "Alpha done",
  ]);
  expect(await exported("has:todo")).toEqual(["Beta open", "Alpha open"]);
  expect(await exported("has:done")).toEqual(["Alpha done"]);
});
