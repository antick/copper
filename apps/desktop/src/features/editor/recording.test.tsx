import { Blob as NodeBlob } from "node:buffer";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NoticeBar } from "@/components/shell/notice";
import { TooltipProvider } from "@/components/ui/tooltip";
import { moveRecording, requestRecording } from "@/features/editor/recording";
import { RecordingBar, RecordingTarget } from "@/features/editor/recording-bar";

class Recorder {
  static last: Recorder;
  state = "inactive";
  ondataavailable?: (event: { data: Blob }) => void;
  onstop?: () => void;
  constructor() {
    Recorder.last = this;
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["end"]) });
    this.onstop?.();
  }
  pause() {
    this.state = "paused";
  }
  resume() {
    this.state = "recording";
  }
}
const setRecording = vi.fn();
let finish: () => void = vi.fn();
const track = { stop: vi.fn() };
const disk = new Map<string, string>();
let full = false;
const notes = new Map<string, string>();
const invoke = vi.fn(async (command: string, args: Record<string, unknown>) => {
  const path = String(args.path ?? "");
  const text = () => atob(String(args.data));
  if (command === "start_recording") {
    if (full) throw new Error("No space left");
    disk.set("attachments/r.webm", text());
    return "attachments/r.webm";
  }
  if (command === "append_recording") {
    if (full) throw new Error("No space left");
    disk.set(path, `${disk.get(path)}${text()}`);
  }
  if (command === "end_recording" && !args.keep) disk.delete(path);
  if (command === "read_file") return [notes.get(path), { path, hash: "1" }];
  if (command === "save_file") {
    notes.set(path, String(args.contents));
    return { path, hash: "2" };
  }
  return null;
});

beforeEach(() => {
  vi.stubGlobal("MediaRecorder", Recorder);
  // The one of the test browser can’t be read.
  vi.stubGlobal("Blob", NodeBlob);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [track] }) },
  });
  window.copperDesktop = {
    invoke,
    setRecording,
    on: (channel: string, run: () => void) => {
      if (channel === "recording:finish") finish = run;
      return () => undefined;
    },
  } as unknown as typeof window.copperDesktop;
  disk.clear();
  notes.clear();
  full = false;
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

const views = ["Plan.md", "Other.md"].map((path) => ({ path, view: editor() }));
function editor() {
  const view = new EditorView({ state: EditorState.create({ doc: "Text " }) });
  document.body.append(view.dom);
  view.dispatch({ selection: { anchor: 5 } });
  return view;
}
const client = new QueryClient();
const window_ = (
  focused: string,
  open = ["Plan.md", "Other.md"],
  vault = "v",
) => (
  <QueryClientProvider client={client}>
    <TooltipProvider>
      {views
        .filter(({ path }) => open.includes(path))
        .map(({ path, view }) => (
          <RecordingTarget
            key={path}
            vaultId="v"
            path={path}
            view={view}
            focused={path === focused}
          />
        ))}
      <RecordingBar vaultId={vault} />
      <NoticeBar />
    </TooltipProvider>
  </QueryClientProvider>
);
const say = async (text: string) => {
  await act(async () => {
    Recorder.last.ondataavailable?.({ data: new Blob([text]) });
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
};
async function begin() {
  act(requestRecording);
  await screen.findByRole("region", { name: "Recording" });
}
const stop = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "Stop and put it in the note" }),
  );
const gone = () =>
  waitFor(() =>
    expect(screen.queryByRole("region", { name: "Recording" })).toBeNull(),
  );
const textOf = (at: number) => views[at]?.view.state.doc.toString();

it("goes on while another pane has the focus, and ends in its own note", async () => {
  const { rerender } = render(window_("Plan.md"));
  await begin();
  await say("a");
  expect(disk.get("attachments/r.webm")).toBe("a");
  rerender(window_("Other.md"));
  for (const letter of "bcdef") await say(letter);
  // It is on disk while it still runs.
  expect(disk.get("attachments/r.webm")).toBe("abcde");
  expect(track.stop).not.toHaveBeenCalled();
  stop();
  await gone();
  expect(disk.get("attachments/r.webm")).toBe("abcdefend");
  expect(textOf(0)).toBe("Text ![[attachments/r.webm]]");
  expect(textOf(1)).toBe("Text ");
  expect(track.stop).toHaveBeenCalled();
});

it("writes the link into a note that was closed meanwhile", async () => {
  notes.set("Plan.md", "Start\n");
  const { rerender } = render(window_("Plan.md"));
  await begin();
  await say("a");
  rerender(window_("Other.md", ["Other.md"]));
  stop();
  await gone();
  expect(notes.get("Plan.md")).toBe("Start\n\n![[attachments/r.webm]]\n");
});

it("follows its note to another name and folder", async () => {
  const { rerender } = render(window_("Plan.md"));
  await begin();
  await say("a");
  act(() => {
    moveRecording("v", "Other.md", "Wrong.md");
    moveRecording("w", "Plan.md", "Wrong.md");
    moveRecording("v", "Plan.md", "Work/Meeting.md");
    moveRecording("v", "Work", "Done");
  });
  expect(screen.getByText("Meeting")).toBeVisible();
  notes.set("Done/Meeting.md", "Start\n");
  rerender(window_("Other.md", ["Other.md"]));
  stop();
  await gone();
  expect([...notes]).toEqual([
    ["Done/Meeting.md", "Start\n\n![[attachments/r.webm]]\n"],
  ]);
});

it("keeps the sound when writing fails for a while", async () => {
  render(window_("Plan.md"));
  await begin();
  full = true;
  await say("a");
  expect(await screen.findByText(/tries again: No space left/)).toBeVisible();
  await say("b");
  full = false;
  stop();
  await gone();
  expect(disk.get("attachments/r.webm")).toBe("abend");
});

it("removes what the user throws away, and saves when the Vault changes", async () => {
  const { rerender } = render(window_("Plan.md"));
  await begin();
  await say("a");
  fireEvent.click(
    screen.getByRole("button", { name: "Throw the recording away" }),
  );
  await gone();
  expect(disk.size).toBe(0);
  await begin();
  await say("a");
  rerender(window_("Plan.md", ["Plan.md"], "w"));
  await gone();
  expect(disk.get("attachments/r.webm")).toBe("aend");
});

it("asks for a note when none is open", async () => {
  render(window_("", []));
  act(requestRecording);
  expect(await screen.findByText(/Open a note first/)).toBeVisible();
});

it("asks the window to wait until the link is saved, and ends when told", async () => {
  notes.set("Plan.md", "Start\n");
  let written = "";
  setRecording.mockImplementation((active: boolean) => {
    if (!active)
      written = `${notes.get("Plan.md")}${disk.get("attachments/r.webm")}`;
  });
  const { rerender } = render(window_("Plan.md"));
  await begin();
  expect(setRecording).toHaveBeenLastCalledWith(true);
  await say("a");
  rerender(window_("Other.md", ["Other.md"]));
  act(() => finish());
  await gone();
  expect(setRecording).toHaveBeenLastCalledWith(false);
  expect(written).toBe("Start\n\n![[attachments/r.webm]]\naend");
});
