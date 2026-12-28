/** Files of other kinds for the browser preview. */
import { emptySketchNote, withSketchJson } from "@/features/sketch/sketch-note";
import { addEvent } from "../../shared/calendar";
import { localDay } from "../../shared/local-day";

export const PREVIEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120"><rect width="240" height="120" rx="24" fill="#8c4a2f"/><circle cx="60" cy="60" r="32" fill="#f6e3d3"/><text x="110" y="70" font-size="28" fill="#fff" font-family="sans-serif">Copper</text></svg>`;

const people = ["Mina", "Sam", "Ada", "Lee", "Noor", "Ivo", "Kai", "Rosa"];
const teams = ["Design", "Engineering", "Research"];

const SKETCH = JSON.stringify({
  type: "excalidraw",
  version: 2,
  elements: [
    {
      id: "box",
      type: "rectangle",
      x: 0,
      y: 0,
      width: 220,
      height: 90,
      angle: 0,
      strokeColor: "#1e1e1e",
      backgroundColor: "#ffec99",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      groupIds: [],
      seed: 3,
      version: 1,
      versionNonce: 1,
      isDeleted: false,
      boundElements: [],
    },
  ],
  appState: {},
  files: {},
});

export const PREVIEW_DATA_FILES: [string, string][] = [
  [
    "Data/people.csv",
    `Name,Team,Joined,Budget,Note\n${Array.from({ length: 60 }, (_, index) =>
      [
        `${people[index % people.length]} ${index + 1}`,
        teams[index % teams.length],
        `2026-${String((index % 12) + 1).padStart(2, "0")}-14`,
        (index * 713) % 9000,
        index % 7 ? "" : '"Works on notes, tasks"',
      ].join(","),
    ).join("\n")}\n`,
  ],
  [
    "Data/plan.yaml",
    "name: Copper\nversion: 2\nstages:\n  - title: Search\n    done: true\n  - title: Files\n    done: false\nowner:\n  team: Design\n  contact: null\n",
  ],
  [
    "Data/Flow.excalidraw.md",
    withSketchJson("Flow.excalidraw.md", emptySketchNote(), SKETCH),
  ],
  [
    "Data/embeds.md",
    "# Files in a note\n\n![[Plan.canvas]]\n\n![[people.csv]]\n\n![[sample.pdf]]\n\n![[Flow.excalidraw.md]]\n\n![[tone.wav]]\n\n![[plan.yaml]]\n",
  ],
];

/** Two seconds of a quiet tone, so that the player has something to play. */
export function previewToneBytes(): Uint8Array {
  const rate = 8000;
  const samples = rate * 2;
  const bytes = new DataView(new ArrayBuffer(44 + samples));
  const text = (at: number, value: string) =>
    [...value].forEach((sign, index) => {
      bytes.setUint8(at + index, sign.charCodeAt(0));
    });
  text(0, "RIFF");
  bytes.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true);
  bytes.setUint16(22, 1, true);
  bytes.setUint32(24, rate, true);
  bytes.setUint32(28, rate, true);
  bytes.setUint16(32, 1, true);
  bytes.setUint16(34, 8, true);
  text(36, "data");
  bytes.setUint32(40, samples, true);
  for (let index = 0; index < samples; index += 1)
    bytes.setUint8(
      44 + index,
      128 + 40 * Math.sin((index * 440 * 6.283) / rate),
    );
  return new Uint8Array(bytes.buffer);
}
export const previewTone = () =>
  URL.createObjectURL(new Blob([previewToneBytes()], { type: "audio/wav" }));

PREVIEW_DATA_FILES.push([
  "Data/writing.md",
  `# Writing tools

Select some **words** to format them. A color such as \`#8c4a2f\` shows itself. Read [the site](https://example.com) or a note[^1].

## A table

| Name | Team | Day |
| ---- | ---- | --- |
| Mina | Design | Fri |
| Sam | Research | Mon |

> [!tip]- Closed at first
> This text is hidden.

> [!note]+ Open at first
> This text shows.

## Mistakes

### Steps

- [x]done
- [ ] todo

A link to [[Nowhere]] and ** bold **.

[^1]: The note at the end.
`,
]);

{
  const at = (hour: number, length: number, days = 0) => {
    const start = new Date();
    start.setDate(start.getDate() + days);
    start.setHours(hour, 0, 0, 0);
    const time = (date: Date) =>
      `${localDay(date)}T${date.toTimeString().slice(0, 5)}`;
    return {
      start: time(start),
      end: time(new Date(start.getTime() + length * 60_000)),
    };
  };
  const event = { repeat: null, place: "", notes: "", remind: null };
  const work = [
    { ...event, title: "Stand-up", ...at(9, 30), repeat: "FREQ=DAILY" },
    {
      ...event,
      title: "Design review",
      ...at(13, 60),
      place: "Studio",
      notes: "Bring [[Architecture]].",
      remind: 10,
    },
    { ...event, title: "Call with Sam", ...at(13, 30, 1) },
  ].reduce((text, draft, at) => addEvent(text, `work-${at}`, draft), "");
  const home = addEvent("", "home-1", {
    ...event,
    title: "Trip to the lake",
    start: localDay(new Date(Date.now() + 2 * 86_400_000)),
    end: localDay(new Date(Date.now() + 4 * 86_400_000)),
  });
  PREVIEW_DATA_FILES.push(
    ["Calendar/Events.ics", work],
    ["Calendar/Home.ics", home],
  );
}

PREVIEW_DATA_FILES.push(
  [
    "Data/Book.md",
    "---\ncombined: true\n---\n\n- [[First chapter]]\n- [[Second chapter]]\n  - [[writing]]\n  - What the harbor sounds like\n- [[Last chapter]]\n",
  ],
  [
    "Data/First chapter.md",
    "The boat left before the town woke up. Mina counted the lamps on the quay and wrote each one down.\n\nNobody asked her **why**.\n",
  ],
  [
    "Data/Second chapter.md",
    "By noon the wind had turned. The map was no help, so they followed the birds.\n",
  ],
);

PREVIEW_DATA_FILES.push([
  "Data/embeds-card.md",
  "---\nborn: 1815\nknown-for: [Notes, The Engine]\npicture: badge.svg\n---\n\n```card\n```\n\nShe wrote the first program for a machine that was never built.\n",
]);

const SHADE = [
  "A garden without shade is a garden for the morning only. By noon the soil is dry, the leaves hang down and nobody wants to sit outside.",
  "Leaves cool the air below them. A tree gives off water all day, and that takes heat out of the air. A roof only stops the light.",
  "Start with one tree on the west side. The afternoon sun is the hottest, so that is where shade helps most.",
  "Under the tree, plant what grows at the edge of a forest. Ferns, hostas and wild garlic need little light and keep the soil wet.",
  "Water less often, but longer. Deep roots find their own water in a dry week.",
];
PREVIEW_DATA_FILES.push(
  [
    "Library/Inbox/Why gardens need shade.md",
    `---
type: web-clip
source: "https://www.example.org/gardens/shade"
clipped: 2026-12-20
reading: unread
---

# Why gardens need shade

${[
  "The first summer",
  "What leaves do",
  "Where to plant",
  "Below the tree",
  "Water",
]
  .map(
    (heading, at) => `## ${heading}\n\n${SHADE[at]}\n\n${SHADE.join("\n\n")}`,
  )
  .join("\n\n")}
`,
  ],
  [
    "Library/Inbox/How tides work.md",
    `---
type: web-clip
source: "https://www.example.org/sea/tides"
clipped: 2026-12-02
reading: done
---

# How tides work

The moon pulls at the sea, and the sea follows. Twice a day the water comes and goes.
`,
  ],
);
