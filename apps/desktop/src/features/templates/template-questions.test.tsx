import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import {
  fillAsking,
  TemplateQuestions,
} from "@/features/templates/template-questions";

it.each([
  ["{{ask:Mood=great|good,bad}}", "good"],
  ["{{ask:Mood=BAD|good,bad}}", "bad"],
  ["{{ask:Mood|good,bad}}", "good"],
  ["{{ask:Mood=great}}", "great"],
])("writes the answer that %s shows", async (template, answer) => {
  render(<TemplateQuestions />);
  const text = fillAsking(template, "T");
  expect(await screen.findByLabelText("Mood")).toHaveValue(answer);
  fireEvent.click(screen.getByRole("button", { name: "Use template" }));
  expect(await text).toBe(answer);
});
