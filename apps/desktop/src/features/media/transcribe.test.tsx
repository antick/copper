import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NoticeBar, showNotice } from "@/components/shell/notice";
import {
  listenForMediaTime,
  mediaTime,
  playFrom,
} from "@/features/media/media-time";
import {
  moveTranscribing,
  removeSpeechModel,
  stopTranscribing,
} from "@/features/media/transcribe";
import { TranscribeControl } from "@/features/media/transcribe-control";
import {
  clock,
  hasTranscript,
  joinParts,
  transcriptOf,
  withTranscript,
} from "@/features/media/transcript";

const mocks = vi.hoisted(() => ({
  note: "",
  ready: true,
  locks: [] as string[],
  save: vi.fn(),
  download: vi.fn(),
  cancel: vi.fn(async () => null),
  readSound: vi.fn(
    async (_vault: string, _path: string) => new Uint8Array([1, 2]),
  ),
  write: vi.fn(),
  remove: vi.fn(async () => ({ ready: false })),
  stop: vi.fn(async () => null),
}));
vi.mock("@/lib/copper", () => ({
  copper: {
    files: {
      read: async () => [mocks.note, { hash: "h" }],
      locks: async () => mocks.locks,
      save: async (_vault: string, path: string, contents: string) => {
        mocks.save(path, contents);
        mocks.note = contents;
        return { hash: "h2" };
      },
    },
    search: { indexFile: async () => undefined },
    speech: {
      model: async () => ({ ready: mocks.ready, downloading: 1 }),
      downloadModel: mocks.download,
      cancelDownload: mocks.cancel,
      write: mocks.write,
      removeModel: mocks.remove,
      stop: mocks.stop,
      readSound: mocks.readSound,
    },
  },
}));

let seconds: number;
let broken: boolean;
const RECORDING = "attachments/Garden talk.webm";
const NOTE = "# Garden\n\n![[attachments/Garden talk.webm]]\nMy own words.\n";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  showNotice(null);
  Object.assign(mocks, { note: NOTE, ready: true, locks: [] });
  seconds = 40;
  broken = false;
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      async decodeAudioData() {
        if (broken) throw new Error("EncodingError");
        return {
          numberOfChannels: 2,
          getChannelData: () => new Float32Array(seconds * 16_000).fill(0.5),
        };
      }
    },
  );
  mocks.write
    .mockResolvedValueOnce({
      language: "fr",
      next: 25,
      parts: [{ from: 4, to: 14, text: "We start with *beds*." }],
    })
    .mockResolvedValue({
      language: "fr",
      next: 15,
      parts: [{ from: 1, to: 9, text: "The soil comes." }],
    });
  mocks.download.mockImplementation(async () => {
    mocks.ready = true;
    return { ready: true };
  });
});
afterEach(() => {
  act(stopTranscribing);
  vi.unstubAllGlobals();
});
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TranscribeControl
        vaultId="v"
        recording={RECORDING}
        note="Notes/Garden.md"
      />
      <NoticeBar />
    </QueryClientProvider>,
  );
const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));

it("puts the text below the recording with a time for each part", async () => {
  show();
  await press("Write as text");
  await screen.findByText(/The text of the recording is in Garden/);
  expect(mocks.save).toHaveBeenCalledWith(
    "Notes/Garden.md",
    [
      "# Garden",
      "",
      "![[attachments/Garden talk.webm]]",
      "",
      "[0:04](../attachments/Garden%20talk.webm#t=4) We start with \\*beds\\*.",
      "",
      "[0:26](../attachments/Garden%20talk.webm#t=26) The soil comes.",
      "",
      "My own words.",
      "",
    ].join("\n"),
  );
  // The second piece starts where the first one said, in its language.
  expect(mocks.write).toHaveBeenCalledTimes(2);
  expect(mocks.write.mock.calls[0][1]).toBeUndefined();
  expect(atob(mocks.write.mock.calls[0][0])).toHaveLength(30 * 16_000 * 2);
  expect(atob(mocks.write.mock.calls[1][0])).toHaveLength(15 * 16_000 * 2);

  // A second time would write it twice.
  await press("Write as text");
  await screen.findByText(/in the note already/);
  expect(mocks.save).toHaveBeenCalledTimes(1);
});

it("asks before the download and names its size and source", async () => {
  mocks.ready = false;
  show();
  await press("Write as text");
  const ask = await screen.findByRole("region", { name: "Speech model" });
  expect(ask).toHaveTextContent("78 MB from huggingface.co");
  await press("Not now");
  expect(mocks.download).not.toHaveBeenCalled();
  await press("Write as text");
  await userEvent.click(
    await screen.findByRole("button", { name: "Download and write" }),
  );
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
  expect(mocks.download).toHaveBeenCalledTimes(1);
});

it("stops the download", async () => {
  mocks.ready = false;
  mocks.download.mockReturnValue(new Promise(() => undefined));
  show();
  await press("Write as text");
  await userEvent.click(
    await screen.findByRole("button", { name: "Download and write" }),
  );
  expect(
    await screen.findByRole("progressbar", {
      name: "Downloading the speech model",
    }),
  ).toBeVisible();
  await press("Stop");
  expect(mocks.cancel).toHaveBeenCalled();
  expect(mocks.write).not.toHaveBeenCalled();
});

it("stops the writing and writes nothing", async () => {
  let answer: (text: unknown) => void = () => undefined;
  mocks.write.mockReset().mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  show();
  await press("Write as text");
  await screen.findByRole("progressbar", { name: "Writing the text" });
  await press("Stop");
  expect(mocks.stop).toHaveBeenCalled();
  await act(async () => answer({ language: "en", next: 30, parts: [] }));
  expect(mocks.write).toHaveBeenCalledTimes(1);
  expect(mocks.save).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Write as text" })).toBeVisible();
});

it("follows a note that gets another name meanwhile", async () => {
  seconds = 20;
  let answer: (text: unknown) => void = () => undefined;
  mocks.write.mockReset().mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  show();
  await press("Write as text");
  await waitFor(() => expect(mocks.write).toHaveBeenCalled());
  act(() => moveTranscribing("v", "Notes", "Old notes"));
  await act(async () =>
    answer({
      language: "en",
      next: 20,
      parts: [{ from: 0, to: 9, text: "Hello." }],
    }),
  );
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith(
      "Old notes/Garden.md",
      expect.stringContaining("Hello."),
    ),
  );
});

it("follows a recording that moves during the download", async () => {
  mocks.ready = false;
  let finish: () => void = () => undefined;
  mocks.download.mockReturnValue(
    new Promise((resolve) => {
      finish = () => {
        mocks.ready = true;
        resolve({ ready: true });
      };
    }),
  );
  show();
  await press("Write as text");
  await userEvent.click(
    await screen.findByRole("button", { name: "Download and write" }),
  );
  await waitFor(() => expect(mocks.download).toHaveBeenCalled());
  act(() => moveTranscribing("v", "attachments", "media"));
  await act(async () => finish());
  await waitFor(() => expect(mocks.write).toHaveBeenCalled());
  expect(mocks.readSound).toHaveBeenCalledWith("v", "media/Garden talk.webm");
});

it("says why a recording can’t be written", async () => {
  broken = true;
  show();
  await press("Write as text");
  expect(await screen.findByText(/can’t read the sound/)).toBeVisible();
  broken = false;
  mocks.write.mockReset().mockResolvedValue({
    language: "en",
    next: 30,
    parts: [],
  });
  await press("Write as text");
  expect(await screen.findByText(/heard no words/)).toBeVisible();
  expect(mocks.save).not.toHaveBeenCalled();
});

it("refuses a locked note before the long work", async () => {
  mocks.locks = ["Notes"];
  show();
  await press("Write as text");
  expect(await screen.findByText(/in the locked folder “Notes”/)).toBeVisible();
  expect(mocks.write).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});

it("sends the language that the user picks and remembers it", async () => {
  show();
  await userEvent.selectOptions(
    screen.getByLabelText("Language of the recording"),
    "de",
  );
  await press("Write as text");
  await waitFor(() => expect(mocks.write).toHaveBeenCalled());
  expect(mocks.write.mock.calls[0][1]).toBe("de");
  expect(localStorage.getItem("copper:speech-language")).toBe("de");
});

it("removes the model on request", async () => {
  show();
  await act(removeSpeechModel);
  expect(mocks.remove).toHaveBeenCalledTimes(1);
  expect(screen.getByText("The speech model is removed.")).toBeVisible();
  mocks.ready = false;
  await act(removeSpeechModel);
  expect(mocks.remove).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/There is no speech model/)).toBeVisible();
});

it("joins pieces to sentences and starts again after a pause", () => {
  const parts = joinParts([
    { from: 0, to: 5, text: "One and" },
    { from: 5, to: 9, text: "two." },
    { from: 9, to: 12, text: "Three." },
    { from: 20, to: 22, text: "Four." },
  ]);
  expect(parts.map(({ from, text }) => [from, text])).toEqual([
    [0, "One and two."],
    [9, "Three."],
    [20, "Four."],
  ]);
  expect([clock(4), clock(65), clock(3725)]).toEqual([
    "0:04",
    "1:05",
    "1:02:05",
  ]);
});

it("finds the recording in either kind of link, or adds the text at the end", () => {
  const file = "a/My talk.webm";
  const text = transcriptOf("Note.md", file, [{ from: 0, to: 1, text: "Hi" }]);
  expect(hasTranscript(text, "Note.md", file)).toBe(true);
  expect(hasTranscript(text, "Note.md", "a/Other.webm")).toBe(false);
  // The same name in another folder, and a link that the user wrote.
  expect(hasTranscript(text, "Note.md", "b/My talk.webm")).toBe(false);
  for (const own of [
    "[the part on soil](a/My%20talk.webm#t=41)",
    "See [0:41](a/My%20talk.webm#t=41) again",
    "[0:41](a/My%20talk.webm#t=41)",
  ])
    expect(hasTranscript(own, "Note.md", file), own).toBe(false);
  const place = (contents: string, note = "Note.md") =>
    withTranscript(contents, note, file, "T");
  expect(place("![x](a/My%20talk.webm)\n\nMine\n")).toBe(
    "![x](a/My%20talk.webm)\n\nT\n\nMine\n",
  );
  expect(place("![[My talk.webm]]")).toBe("![[My talk.webm]]\n\nT\n");
  // A callout stays in one piece.
  expect(
    place("> [!note]- Talk\n> ![[My talk.webm]]\n> By Ann\n\nMine\n"),
  ).toBe("> [!note]- Talk\n> ![[My talk.webm]]\n> By Ann\n\nT\n\nMine\n");
  expect(place("Mine\n")).toBe("Mine\n\nT\n");
  expect(place("")).toBe("T\n");
  // Another folder has a recording with the same name.
  expect(place("![[b/My talk.webm]]\n![[a/My talk.webm]]")).toBe(
    "![[b/My talk.webm]]\n![[a/My talk.webm]]\n\nT\n",
  );
  expect(
    place("![](My%20talk.webm)\n![](../a/My%20talk.webm)", "b/Note.md"),
  ).toBe("![](My%20talk.webm)\n![](../a/My%20talk.webm)\n\nT\n");
});

it("plays from the time of a link, also when the player comes later", () => {
  expect(mediaTime("a/My%20talk.webm#t=41")).toBe(41);
  expect(mediaTime("talk.mp3#t=1.5")).toBe(1.5);
  for (const link of ["talk.mp3", "talk.mp3#x", "note.md#t=4", "a.pdf#t=4"])
    expect(mediaTime(link)).toBeNull();
  expect(playFrom("v", "talk.mp3", 41)).toBe(false);
  const play = vi.fn();
  const stop = listenForMediaTime("v", "talk.mp3", play);
  expect(play).toHaveBeenCalledWith(41);
  expect(playFrom("v", "talk.mp3", 5)).toBe(true);
  expect(play).toHaveBeenLastCalledWith(5);
  expect(playFrom("v", "other.mp3", 5)).toBe(false);
  stop();
  expect(playFrom("v", "talk.mp3", 7)).toBe(false);
});
