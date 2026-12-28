import { expect, it } from "vitest";
import { propertyNameProblem } from "../../shared/property-names";
import { READING_PROPERTY } from "../../shared/reading-list";

it("keeps the property of the reading list, and lets others change", () => {
  expect(propertyNameProblem(READING_PROPERTY)).toBeDefined();
  expect(propertyNameProblem("mood")).toBeUndefined();
});
