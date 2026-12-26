/** Files of other kinds for the browser preview. */
import { emptySketchNote, withSketchJson } from "@/features/sketch/sketch-note";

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
export function previewTone(): string {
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
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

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
