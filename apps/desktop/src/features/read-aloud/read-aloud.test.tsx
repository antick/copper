import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OUTLINE_EVENT } from "@/features/editor/outline-event";
import {
  readAloudNow,
  requestReadAloud,
  stopReading,
} from "@/features/read-aloud/player";
import { ReadAloudBar } from "@/features/read-aloud/read-aloud-bar";
import { ReadAloudTarget } from "@/features/read-aloud/read-aloud-target";
import { sentenceRange } from "@/features/read-aloud/sentence-mark";
import { spokenSentences } from "@/features/read-aloud/sentences";

class Utterance {
  voice?: { voiceURI: string };
  lang = "";
  rate = 1;
  onstart?: () => void;
  onend?: () => void;
  onerror?: () => void;
  constructor(public text: string) {}
}
const voice = (voiceURI: string, localService = true, lang = "en-US") => ({
  voiceURI,
  name: voiceURI,
  lang,
  localService,
  default: false,
});
let voices: ReturnType<typeof voice>[];
let spoken: Utterance[];
let engine: EventTarget & { cancel: () => void };
const last = () => spoken[spoken.length - 1];

beforeEach(() => {
  localStorage.clear();
  voices = [voice("cloud", false), voice("de", true, "de-DE"), voice("anna")];
  spoken = [];
  engine = Object.assign(new EventTarget(), {
    getVoices: () => voices,
    speak: vi.fn((utterance: Utterance) => {
      spoken.push(utterance);
      utterance.onstart?.();
    }),
    cancel: vi.fn(),
  });
  vi.stubGlobal("speechSynthesis", engine);
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
});
afterEach(() => {
  act(stopReading);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const NOTE = "# Shade\n\nLeaves cool the **air**. Roofs do not.\n\nThe end.\n";
function setup(doc = NOTE, reading = false) {
  const parent = document.createElement("div");
  document.body.append(parent);
  const view = new EditorView({
    state: EditorState.create({ doc }),
    parent,
  });
  const ui = (path: string | null, reads = reading) => (
    <TooltipProvider>
      {path ? (
        <ReadAloudTarget
          vaultId="v"
          path={path}
          view={view}
          reading={reads}
          focused
        />
      ) : null}
      <ReadAloudBar vaultId="v" />
    </TooltipProvider>
  );
  const { rerender } = render(ui("Shade.md"));
  return {
    view,
    close: () => rerender(ui(null)),
    read: (reads: boolean) => rerender(ui("Shade.md", reads)),
  };
}
const start = () => act(async () => void requestReadAloud());
const marked = (view: EditorView) =>
  [...view.dom.querySelectorAll(".copper-read-sentence")]
    .map((node) => node.textContent)
    .join("");

it("reads sentence after sentence and marks it without a change", async () => {
  const { view } = setup();
  await start();
  expect(last().text).toBe("Shade");
  // A voice of the system language, and never one from the internet.
  expect(last().voice?.voiceURI).toBe("anna");
  expect(
    screen.getAllByRole("option").map((option) => option.textContent),
  ).not.toContain("cloud (en-US)");
  act(() => last().onend?.());
  expect(last().text).toBe("Leaves cool the air.");
  expect(marked(view)).toBe("Leaves cool the **air**.");
  expect(view.state.doc.toString()).toBe(NOTE);
  await userEvent.click(screen.getByRole("button", { name: "Next sentence" }));
  expect(last().text).toBe("Roofs do not.");
  await userEvent.click(
    screen.getByRole("button", { name: "Previous sentence" }),
  );
  expect(last().text).toBe("Leaves cool the air.");
  act(() => last().onend?.());
  act(() => last().onend?.());
  expect(last().text).toBe("The end.");
  act(() => last().onend?.());
  // It is over, and nothing stays marked.
  expect(screen.queryByRole("region", { name: "Read aloud" })).toBeNull();
  expect(marked(view)).toBe("");
});

it("pauses, goes on and remembers speed and voice", async () => {
  setup();
  await start();
  const before = last();
  await userEvent.click(screen.getByRole("button", { name: "Pause" }));
  // The engine reports the end of what was canceled.
  act(() => before.onend?.());
  expect(spoken).toHaveLength(1);
  await userEvent.click(screen.getByRole("button", { name: "Play" }));
  expect(last().text).toBe("Shade");
  await userEvent.selectOptions(screen.getByLabelText("Speed"), "1.5");
  expect(last().rate).toBe(1.5);
  await userEvent.selectOptions(screen.getByLabelText("Voice"), "de");
  expect(last()).toMatchObject({ rate: 1.5, lang: "de-DE" });
  act(stopReading);
  await start();
  expect(last()).toMatchObject({ rate: 1.5, lang: "de-DE" });
});

it("starts at the selection", async () => {
  const { view } = setup();
  const at = NOTE.indexOf("Roofs");
  view.dispatch({ selection: { anchor: at, head: at + 5 } });
  await start();
  expect(last().text).toBe("Roofs do not.");
});

it("follows text that changes while it is read", async () => {
  const { view } = setup();
  await start();
  act(() => last().onend?.());
  view.dispatch({ changes: { from: 0, insert: "New line.\n\n" } });
  view.dom.dispatchEvent(new Event(OUTLINE_EVENT));
  await waitFor(() => expect(readAloudNow().index).toBe(2));
  expect(marked(view)).toBe("Leaves cool the **air**.");
  act(() => last().onend?.());
  expect(last().text).toBe("Roofs do not.");
});

it("goes on with the next sentence when the current one is deleted", async () => {
  const { view } = setup("Alpha one. Beta two. Gamma three. Delta four.\n");
  const replace = (from: string, to: string) => {
    const at = view.state.doc.toString().indexOf(from);
    view.dispatch({
      changes: { from: at, to: at + from.length, insert: to },
    });
    act(() => void view.dom.dispatchEvent(new Event(OUTLINE_EVENT)));
  };
  const said = () => spoken.map(({ text }) => text);
  await start();
  act(() => last().onend?.());
  replace("Beta two. ", "");
  await waitFor(() => expect(last().text).toBe("Gamma three."));
  expect(marked(view)).toBe("Gamma three.");
  // An edit of the sentence does not say it again, and skips nothing.
  replace("Alpha one. Gamma three.", "Gamma three edited.");
  await waitFor(() => expect(readAloudNow().index).toBe(0));
  expect(said()).toHaveLength(3);
  act(() => last().onend?.());
  expect(said()).toEqual([
    "Alpha one.",
    "Beta two.",
    "Gamma three.",
    "Delta four.",
  ]);
  replace(" Delta four.", "");
  await waitFor(() => expect(readAloudNow().phase).toBe("off"));
});

it("stays at its place when the same sentence stands elsewhere too", async () => {
  const { view } = setup("One. Notes. Two. Three. Notes. Four.\n");
  const said = () => spoken.map(({ text }) => text.replace(/\W/g, ""));
  const next = () => act(() => last().onend?.());
  const change = (from: number, to: number, insert: string) => {
    view.dispatch({ changes: { from, to, insert } });
    act(() => void view.dom.dispatchEvent(new Event(OUTLINE_EVENT)));
  };
  const now = () => {
    const { sentences, index } = readAloudNow();
    return `${index} of ${sentences.length}`;
  };
  await start();
  next();
  change(5, 11, "My notes.");
  await waitFor(() =>
    expect(readAloudNow().sentences[1].text).toBe("My notes."),
  );
  expect(now()).toBe("1 of 6");
  next();
  next();
  next();
  expect(said()).toEqual(["One", "Notes", "Two", "Three", "Notes"]);
  // The second one goes away while it is read.
  const at = view.state.doc.toString().lastIndexOf("Notes. ");
  change(at, at + 7, "");
  await waitFor(() => expect(said().at(-1)).toBe("Four"));
  expect(said()).toHaveLength(6);
  // Text above moves it, and text below does not.
  change(0, 0, "Notes. Four. ");
  await waitFor(() => expect(now()).toBe("6 of 7"));
  change(view.state.doc.length - 1, view.state.doc.length - 1, " Five.");
  await waitFor(() => expect(now()).toBe("6 of 8"));
  next();
  expect(said().at(-1)).toBe("Five");
});

it("goes on in the reading view and back in the editor", async () => {
  const { view, read } = setup();
  await start();
  read(true);
  expect(marked(view)).toBe("");
  act(() => last().onend?.());
  expect(last().text).toBe("Leaves cool the air.");
  act(() => last().onend?.());
  read(false);
  expect(marked(view)).toBe("Roofs do not.");
});

it("stops when the note closes", async () => {
  const { close } = setup();
  await start();
  close();
  expect(readAloudNow().phase).toBe("off");
  expect(engine.cancel).toHaveBeenCalled();
});

it("says how to add a voice when there is none", async () => {
  vi.useFakeTimers();
  voices = [voice("cloud", false)];
  setup();
  await start();
  expect(screen.getByText("Starting…")).toBeVisible();
  await act(() => vi.advanceTimersByTimeAsync(2_100));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "no voice that works without the internet",
  );
  expect(spoken).toEqual([]);
});

it("waits for voices that come late", async () => {
  const all = voices;
  voices = [];
  setup();
  await start();
  expect(spoken).toEqual([]);
  voices = all;
  await act(async () => void engine.dispatchEvent(new Event("voiceschanged")));
  expect(last().text).toBe("Shade");
});

it("says when a voice does not answer and tries again", async () => {
  setup();
  await start();
  act(() => last().onerror?.());
  expect(screen.getByRole("alert")).toHaveTextContent("doesn’t answer");
  await userEvent.click(screen.getByRole("button", { name: "Play" }));
  expect(spoken).toHaveLength(2);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("finds a sentence in the reading view between other elements", () => {
  const root = document.createElement("div");
  root.innerHTML =
    '<ul data-source-start="1" data-source-end="3"><li data-source-start="3" data-source-end="3"><p data-source-start="3" data-source-end="3">Leaves <b>cool</b> the <button>Copy</button><span class="katex">x2</span> air 🌳. Roofs do not.</p></li></ul>';
  const range = (text: string, line = 3, before = 0) =>
    sentenceRange(root, { text, line, before })?.cloneContents().textContent;
  expect(range("Roofs do not.")).toBe("Roofs do not");
  expect(range("Leaves cool the air 🌳.")).toContain("Leaves cool the");
  expect(range("Something else.")).toBeUndefined();
  expect(range("Roofs do not.", 9)).toBeUndefined();
});

it("marks the right one of short sentences that look alike", () => {
  const source = "Nobody came home. No. Did **she** call? No.\n";
  const root = document.createElement("div");
  root.innerHTML =
    '<p data-source-start="1" data-source-end="1">Nobody came home. No. Did <strong>she</strong> call? No.</p>';
  const starts = spokenSentences(source).map((sentence) => {
    const range = sentenceRange(root, sentence);
    const before = document.createRange();
    before.selectNodeContents(root);
    if (range) before.setEnd(range.startContainer, range.startOffset);
    return before.toString().length;
  });
  expect(starts).toEqual([0, 18, 22, 36]);
});
