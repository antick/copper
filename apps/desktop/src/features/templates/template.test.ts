import { expect, it } from "vitest";
import {
  fillTemplate,
  formatTemplateDate,
  templateName,
  templatePaths,
} from "@/features/templates/template";

const now = new Date(2026, 11, 5, 9, 7);

it("fills in the title, date and time", () => {
  expect(
    fillTemplate(
      "{{title}} {{date}} {{ time }} {{DATE:dddd D MMMM YYYY}} {{other}}",
      { title: "Trip $& plan", now },
    ),
  ).toBe("Trip $& plan 2026-12-05 09:07 Saturday 5 December 2026 {{other}}");
});

it("keeps text in square brackets", () => {
  expect(formatTemplateDate(now, "[Day] DD MMM, HH:mm")).toBe(
    "Day 05 Dec, 09:07",
  );
});

it("lists only Markdown files in the templates folder", () => {
  const paths = templatePaths(
    ["Templates/b.md", "Templates/a/c.md", "Templates.md", "Templates/x.pdf"],
    "Templates",
  );
  expect(paths.map((path) => templateName(path, "Templates"))).toEqual([
    "a/c",
    "b",
  ]);
});
