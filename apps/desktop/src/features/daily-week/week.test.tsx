import { EditorView } from "@codemirror/view";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { queryClient } from "@/app/query-client";
import { NoticeBar } from "@/components/shell/notice";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addUnsavedDay } from "@/features/daily-week/unsaved-days";
import { WeekPane } from "@/features/daily-week/week-pane";
import {
  clearDocumentDraft,
  documentDraftKey,
} from "@/features/editor/document-drafts";
import { TemplateQuestions } from "@/features/templates/template-questions";
import { flushOpenDocuments } from "@/lib/copper/events";

const settings = vi.hoisted(() => ({
  dailyFolder: "Daily",
  dailyName: "YYYY-MM-DD",
  dailyTemplate: "",
}));
vi.mock("@/features/settings/settings-provider", async () => {
  const { defaultSettings } = await vi.importActual<
    typeof import("@/lib/copper/settings")
  >("@/lib/copper/settings");
  return { useSettings: () => ({ ...defaultSettings, ...settings }) };
});

type Invoke = (
  command: string,
  args: Record<string, string>,
) => Promise<unknown>;
const vaultId = "a".repeat(64);
const files = new Map<string, string>();
let made: string[] = [];
/** Holds each new file back until it is called. */
let release: (() => void) | undefined;
let hold = false;
let broken = "";
/** Reads of a new note that still work. The editor waits for the next one. */
let reads = Number.POSITIVE_INFINITY;

const missing = () =>
  Object.assign(new Error("The file no longer exists"), { code: "not_found" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 10, 5) });
  queryClient.clear();
  localStorage.clear();
  files.clear();
  made = [];
  release = undefined;
  hold = false;
  broken = "";
  reads = Number.POSITIVE_INFINITY;
  Object.assign(settings, { dailyName: "YYYY-MM-DD", dailyTemplate: "" });
  window.copperDesktop = {
    on: () => () => undefined,
    invoke: async (command: string, args: Record<string, string>) => {
      const path = args.path ?? "";
      const revision = () => ({ path, hash: files.get(path) });
      if (command === "read_file") {
        if (!files.has(path)) throw missing();
        if (made.includes(path) && --reads < 0)
          return new Promise(() => undefined);
        return [files.get(path), revision()];
      }
      if (command === "create_file") {
        if (hold)
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        if (broken) throw new Error(broken);
        if (files.has(path)) throw new Error("File already exists");
        files.set(path, args.contents ?? "");
        made.push(path);
        return path;
      }
      if (command === "save_file") {
        if (args.expectedHash !== files.get(path))
          throw Object.assign(new Error("conflict"), { code: "conflict" });
        files.set(path, args.contents ?? "");
        return revision();
      }
      return [];
    },
  } as unknown as typeof window.copperDesktop;
});
afterEach(() => vi.useRealTimers());

const show = (onOpen = vi.fn()) =>
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WeekPane vaultId={vaultId} livePreview={false} onOpen={onOpen} />
        <TemplateQuestions />
      </TooltipProvider>
    </QueryClientProvider>,
  );
const keptText = () => Object.values({ ...localStorage }).join();
/** Text of Thursday that is kept, as an earlier start left it. */
const PATH = "Daily/2026-12-31.md";
const later = (text = "Important words", path = PATH) =>
  act(() => addUnsavedDay(vaultId, path, { text, start: "" }));
const listed = (path = PATH) => screen.findByRole("article", { name: path });
const listField = async () =>
  within(await listed()).getByRole("textbox", { name: /^Unsaved text for/ });
const saveIt = async (path = PATH) =>
  fireEvent.click(
    within(await listed(path)).getByRole("button", { name: "Save the note" }),
  );
const nothingLeft = () =>
  waitFor(() => {
    expect(screen.queryByRole("article")).toBeNull();
    expect(keptText()).toBe("");
  });
const dayOf = (name: string) => screen.getByRole("region", { name });
const fieldOf = (name: string) =>
  within(dayOf(name)).findByRole("textbox", { name });
const write = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } });

it("goes through weeks over a year end without adding a file", async () => {
  show();
  expect(
    await screen.findByRole("heading", { name: "Dec 27 – Jan 2, 2027" }),
  ).toBeVisible();
  const days = screen
    .getAllByRole("region")
    .map((item) => item.getAttribute("aria-label"));
  expect(days).toContain("Sunday, December 27");
  expect(days).toContain("Saturday, January 2");
  expect(dayOf("Wednesday, December 30")).toHaveAttribute(
    "aria-current",
    "date",
  );
  expect(screen.getByRole("button", { name: "This week" })).toBeDisabled();
  await fieldOf("Friday, January 1");
  fireEvent.click(screen.getByRole("button", { name: "Next week" }));
  const field = await fieldOf("Monday, January 4");
  field.focus();
  write(field, "   ");
  fireEvent.blur(field);
  fireEvent.click(screen.getByRole("button", { name: "This week" }));
  await fieldOf("Friday, January 1");
  expect(made).toEqual([]);
});

it("has seven days in the week of a clock change", async () => {
  vi.setSystemTime(new Date(2027, 2, 30, 12));
  show();
  await screen.findByRole("heading", { name: "Mar 28 – Apr 3" });
  expect(document.querySelectorAll(".copper-week-days > section")).toHaveLength(
    7,
  );
  fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
  await screen.findByRole("heading", { name: "Mar 21 – Mar 27" });
});

it("shows the notes that are there in editors", async () => {
  files.set("Daily/2026-12-28.md", "Monday text");
  const onOpen = vi.fn();
  show(onOpen);
  const monday = dayOf("Monday, December 28");
  expect(await within(monday).findByText("Monday text")).toBeVisible();
  fireEvent.click(
    within(monday).getByRole("button", { name: /Open the note of/ }),
  );
  expect(onOpen).toHaveBeenCalledWith("Daily/2026-12-28.md");
});

it("makes the note of an empty day from the template, with every letter", async () => {
  settings.dailyTemplate = "Templates/Day.md";
  files.set("Templates/Day.md", "# {{date:dddd}} {{time}}\n");
  hold = true;
  show();
  const field = await fieldOf("Thursday, December 31");
  field.focus();
  write(field, "H");
  await waitFor(() => expect(release).toBeDefined());
  // More letters while the file is made.
  write(field, "Hello");
  hold = false;
  act(() => release?.());
  await waitFor(() => expect(field).not.toBeInTheDocument());
  const editor = dayOf("Thursday, December 31").querySelector(".cm-content");
  expect(editor).toHaveTextContent("# Thursday 10:05Hello");
  expect(editor).toHaveFocus();
  await act(() => flushOpenDocuments(vaultId));
  expect(files.get("Daily/2026-12-31.md")).toBe("# Thursday 10:05\nHello");
  expect(made).toEqual(["Daily/2026-12-31.md"]);
});

it("saves the last letters when the page closes at once", async () => {
  hold = true;
  const { unmount } = show();
  const field = await fieldOf("Thursday, December 31");
  write(field, "H");
  await waitFor(() => expect(release).toBeDefined());
  write(field, "Hello");
  unmount();
  release?.();
  await waitFor(() => expect(files.get("Daily/2026-12-31.md")).toBe("Hello"));
});

it("saves the last letters when the page closes before the editor is ready", async () => {
  reads = 1;
  const { unmount } = show();
  const field = await fieldOf("Thursday, December 31");
  write(field, "H");
  await waitFor(() => expect(reads).toBeLessThan(0));
  write(field, "Hello");
  unmount();
  await waitFor(() => expect(files.get("Daily/2026-12-31.md")).toBe("Hello"));
});

it("does not repeat the text when only reading it back failed", async () => {
  show();
  const field = await fieldOf("Thursday, December 31");
  field.focus();
  const desktop = window.copperDesktop as { invoke: Invoke };
  const { invoke } = desktop;
  desktop.invoke = async (command, args) => {
    if (command === "read_file" && files.has(args.path ?? ""))
      throw new Error("The drive is away");
    return invoke(command, args);
  };
  write(field, "Hello");
  // The list has the text and the cursor, and the user goes on there.
  const text = await listField();
  expect(text).toHaveValue("Hello");
  expect(text).toHaveFocus();
  write(text, "Hello world");
  desktop.invoke = invoke;
  await saveIt();
  await nothingLeft();
  expect(files.get(PATH)).toBe("Hello world");
});

it("saves and discards text whose day is not on the page", async () => {
  broken = "The disk is full";
  const { unmount } = show();
  write(await fieldOf("Thursday, December 31"), "Important words");
  await screen.findByRole("alert");
  unmount();
  // The notes get other names in Settings.
  settings.dailyName = "DD-MM-YYYY";
  show();
  expect(await listField()).toHaveValue("Important words");
  await saveIt();
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("The disk is full"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  await nothingLeft();
  await expect(flushOpenDocuments(vaultId)).resolves.toBeUndefined();
  later();
  broken = "";
  await saveIt();
  await nothingLeft();
  expect(files.get(PATH)).toBe("Important words");
});

it("saves each of two texts", async () => {
  const other = "Daily/2026-12-30.md";
  later("One");
  later("Two", other);
  files.set(other, "There");
  show();
  await saveIt();
  await waitFor(() => expect(files.get(PATH)).toBe("One"));
  await expect(flushOpenDocuments(vaultId)).rejects.toThrow("2026-12-30");
  await saveIt(other);
  await nothingLeft();
  expect(files.get(other)).toBe("There\nTwo");
});

it("shows the text also when its note can't be read", async () => {
  broken = "The disk is full";
  show();
  write(await fieldOf("Thursday, December 31"), "Important words");
  await screen.findByRole("alert");
  const desktop = window.copperDesktop as { invoke: Invoke };
  const { invoke } = desktop;
  desktop.invoke = async (command, args) => {
    if (command === "read_file") throw new Error("The drive is away");
    return invoke(command, args);
  };
  await act(() => queryClient.invalidateQueries());
  await within(dayOf("Thursday, December 31")).findByText(/drive is away/);
  expect(await listField()).toHaveValue("Important words");
});

it("keeps edits that are not saved when another program deletes the note", async () => {
  files.set(PATH, "Old");
  show();
  const day = dayOf("Thursday, December 31");
  await within(day).findByText("Old");
  const view = EditorView.findFromDOM(
    day.querySelector(".cm-editor") as HTMLElement,
  );
  files.delete(PATH);
  act(() => view?.dispatch({ changes: { from: 3, insert: " typed" } }));
  await act(() => queryClient.invalidateQueries());
  expect(day.querySelector(".copper-week-new")).toBeNull();
  expect(day).toHaveTextContent("Old typed");
  // Without the draft, the day begins again.
  act(() => clearDocumentDraft(documentDraftKey(vaultId, PATH)));
  expect(await fieldOf("Thursday, December 31")).toHaveValue("");
});

it("brings discarded text back and saves it below a new note", async () => {
  later();
  show();
  render(<NoticeBar />);
  fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
  await nothingLeft();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(await listField()).toHaveValue("Important words");
  const field = await fieldOf("Thursday, December 31");
  write(field, "New");
  await waitFor(() => expect(field).not.toBeInTheDocument());
  await saveIt();
  await nothingLeft();
  expect(files.get(PATH)).toBe("New\nImportant words");
});

it("joins two texts of a day that can't be saved", async () => {
  later();
  show();
  const field = await fieldOf("Thursday, December 31");
  broken = "The disk is full";
  write(field, "New");
  await screen.findByRole("alert");
  expect(await listField()).toHaveValue("Important words\nNew");
  expect(await fieldOf("Thursday, December 31")).toHaveValue("");
  broken = "";
  await saveIt();
  await nothingLeft();
  expect(files.get(PATH)).toBe("Important words\nNew");
});

it("saves text once also when the page opens again during a slow save", async () => {
  hold = true;
  later();
  const { unmount } = show();
  await saveIt();
  await waitFor(() => expect(release).toBeDefined());
  unmount();
  show();
  expect(
    within(await listed()).getByRole("button", { name: "Save the note" }),
  ).toBeDisabled();
  hold = false;
  act(() => release?.());
  await nothingLeft();
  expect(files.get(PATH)).toBe("Important words");
});

it("keeps other text when more text of the day comes during a save", async () => {
  later("B");
  files.set(PATH, "From my phone");
  show();
  const desktop = window.copperDesktop as { invoke: Invoke };
  const { invoke } = desktop;
  let go: (() => void) | undefined;
  desktop.invoke = async (command, args) => {
    if (command === "save_file")
      await new Promise<void>((resolve) => {
        go = resolve;
      });
    return invoke(command, args);
  };
  await saveIt();
  await waitFor(() => expect(go).toBeDefined());
  later("C");
  desktop.invoke = invoke;
  act(() => go?.());
  await waitFor(() => expect(files.get(PATH)).toBe("From my phone\nB"));
  // Only what is not in the note yet is left.
  await waitFor(async () => expect(await listField()).toHaveValue("C"));
  await saveIt();
  await nothingLeft();
  expect(files.get(PATH)).toBe("From my phone\nB\nC");
});

it("lets the user write again when the note of a day goes away", async () => {
  show();
  const field = await fieldOf("Thursday, December 31");
  write(field, "Hello");
  await waitFor(() => expect(field).not.toBeInTheDocument());
  await act(() => flushOpenDocuments(vaultId));
  files.delete(PATH);
  await act(() => queryClient.invalidateQueries());
  const again = await fieldOf("Thursday, December 31");
  expect(again).toHaveValue("");
  write(again, "Once more");
  await waitFor(() => expect(files.get(PATH)).toBe("Once more"));
});

it("shows the note of the day beside its unsaved text", async () => {
  later();
  files.set(PATH, "Real note");
  show();
  expect(
    await within(dayOf("Thursday, December 31")).findByText("Real note"),
  ).toBeVisible();
  // Text that is cleared is nothing to save.
  write(await listField(), "");
  await nothingLeft();
  expect(files.get(PATH)).toBe("Real note");
});

it("keeps the text when the window closes during the first save", async () => {
  hold = true;
  const { unmount } = show();
  const field = await fieldOf("Thursday, December 31");
  write(field, "He");
  await waitFor(() => expect(release).toBeDefined());
  write(field, "Hello");
  window.dispatchEvent(new Event("pagehide"));
  expect(keptText()).toContain("Hello");
  unmount();
  queryClient.clear();
  // The note was made with the first letters.
  files.set(PATH, "He");
  show();
  await saveIt();
  await nothingLeft();
  expect(files.get(PATH)).toBe("Hello");
});

it("adds to a note that another program made in the meantime", async () => {
  show();
  const field = await fieldOf("Thursday, December 31");
  files.set("Daily/2026-12-31.md", "From my phone");
  write(field, "Hi");
  await waitFor(() =>
    expect(files.get("Daily/2026-12-31.md")).toBe("From my phone\nHi"),
  );
  expect(made).toEqual([]);
});

it("keeps every letter with a template from Windows", async () => {
  settings.dailyTemplate = "Templates/Day.md";
  files.set("Templates/Day.md", "# Day\r\n\r\n## Notes\r\n");
  hold = true;
  show();
  const field = await fieldOf("Thursday, December 31");
  field.focus();
  write(field, "H");
  await waitFor(() => expect(release).toBeDefined());
  write(field, "Hello world");
  hold = false;
  act(() => release?.());
  await waitFor(() => expect(field).not.toBeInTheDocument());
  await act(() => flushOpenDocuments(vaultId));
  expect(files.get("Daily/2026-12-31.md")?.replaceAll("\r", "")).toBe(
    "# Day\n\n## Notes\nHello world",
  );
});

it("keeps the text of a failed save over a restart, and says so", async () => {
  broken = "The disk is full";
  const { unmount } = show();
  write(await fieldOf("Thursday, December 31"), "Important words");
  await screen.findByRole("alert");
  await expect(flushOpenDocuments(vaultId)).rejects.toThrow(
    "“Daily/2026-12-31.md” is not saved yet",
  );
  await expect(flushOpenDocuments("b".repeat(64))).resolves.toBeUndefined();
  unmount();
  expect(keptText()).toContain("Important words");
  // The browser storage outlives an update.
  await expect(flushOpenDocuments()).resolves.toBeUndefined();
});

it("keeps the text when the last save on leaving fails", async () => {
  reads = 1;
  const { unmount } = show();
  const field = await fieldOf("Thursday, December 31");
  write(field, "H");
  await waitFor(() => expect(reads).toBeLessThan(0));
  write(field, "Hello world");
  files.set("Daily/2026-12-31.md", "H from my phone");
  unmount();
  await waitFor(() => expect(keptText()).toContain("Hello world"));
  reads = Number.POSITIVE_INFINITY;
  show();
  expect(await listField()).toHaveValue("Hello world");
  await saveIt();
  await nothingLeft();
  expect(files.get(PATH)).toBe("H from my phone\nHello world");
});

it("waits with the editor until composed letters are whole", async () => {
  hold = true;
  show();
  const field = await fieldOf("Thursday, December 31");
  field.focus();
  write(field, "日");
  await waitFor(() => expect(release).toBeDefined());
  fireEvent.compositionStart(field);
  write(field, "日ほ");
  hold = false;
  act(() => release?.());
  await waitFor(() =>
    expect(
      dayOf("Thursday, December 31").querySelector(".cm-content"),
    ).not.toBeNull(),
  );
  // The field stays while the word is not finished.
  expect(field).toBeInTheDocument();
  write(field, "日本");
  fireEvent.compositionEnd(field);
  await waitFor(() => expect(field).not.toBeInTheDocument());
  await act(() => flushOpenDocuments(vaultId));
  expect(files.get("Daily/2026-12-31.md")).toBe("日本");
});

it("keeps the text when the questions of the template are closed", async () => {
  settings.dailyTemplate = "Templates/Day.md";
  files.set("Templates/Day.md", "{{ask:Mood}}\n");
  show();
  const field = await fieldOf("Thursday, December 31");
  write(field, "Hello");
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  expect(await screen.findByText(/not saved yet/)).toBeVisible();
  expect(await listField()).toHaveValue("Hello");
  expect(made).toEqual([]);
});

it("shows a note once when its name has no day in it", async () => {
  settings.dailyName = "[Month] YYYY-MM";
  files.set("Daily/Month 2026-12.md", "All of December");
  files.set("Daily/Month 2027-01.md", "All of January");
  show();
  await screen.findByText("All of December");
  await screen.findByText("All of January");
  expect(document.querySelectorAll(".cm-editor")).toHaveLength(2);
  expect(screen.getAllByText(/same note as the day before/)).toHaveLength(5);
});
