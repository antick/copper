import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { TaskDatePopover } from "@/features/tasks/task-ui";

const saved = vi.fn();
beforeEach(() => saved.mockReset());

function Host() {
  const [value, setValue] = useState("2027-01-04");
  return (
    <>
      <TaskDatePopover
        label="Due date"
        value={value}
        onChange={(next) => {
          saved(next);
          setValue(next);
        }}
      />
      <button type="button">Elsewhere</button>
    </>
  );
}
async function open() {
  render(<Host />);
  await userEvent.click(screen.getByRole("button", { name: "Due date" }));
  const field = document.querySelector<HTMLInputElement>("input[type=date]");
  if (!field) throw new Error("No date field");
  return {
    field,
    // What a browser reports after each key while someone types a date.
    type: (key: string, value: string) => {
      fireEvent.keyDown(field, { key });
      fireEvent.change(field, { target: { value } });
    },
  };
}

it("saves a day from the calendar at once", async () => {
  const { field } = await open();
  fireEvent.change(field, { target: { value: "2028-03-15" } });
  expect(saved.mock.calls).toEqual([["2028-03-15"]]);
});

it("saves a typed date once, with Enter", async () => {
  const { field, type } = await open();
  type("0", "");
  type("2", "0002-03-15");
  type("8", "2028-03-15");
  expect(saved).not.toHaveBeenCalled();
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.blur(field);
  expect(saved.mock.calls).toEqual([["2028-03-15"]]);
});

it("saves a typed date when a click closes the popover", async () => {
  const { field, type } = await open();
  type("8", "2028-03-15");
  fireEvent.pointerDown(document.body);
  await vi.waitFor(() => expect(field).not.toBeInTheDocument());
  expect(saved.mock.calls).toEqual([["2028-03-15"]]);
});

it("keeps the date after Escape or half a date", async () => {
  const { field, type } = await open();
  type("2", "0002-03-15");
  fireEvent.blur(field);
  expect(field).toHaveValue("2027-01-04");
  type("8", "2028-03-15");
  fireEvent.keyDown(field, { key: "Escape" });
  await vi.waitFor(() => expect(field).not.toBeInTheDocument());
  expect(saved).not.toHaveBeenCalled();
});

it("removes the date when the field is cleared and left", async () => {
  const { field, type } = await open();
  type("Backspace", "");
  expect(saved).not.toHaveBeenCalled();
  fireEvent.keyDown(field, { key: "Enter" });
  expect(saved.mock.calls).toEqual([[""]]);
});
