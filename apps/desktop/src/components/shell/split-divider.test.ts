import { describe, expect, it } from "vitest";
import { editorDropZone } from "@/components/shell/editor-pane";
import { resizePair } from "@/components/shell/split-divider";

describe("split pane geometry", () => {
  it("moves share between two neighbouring panes and keeps a minimum", () => {
    expect(resizePair([0.5, 0.5], 0, 0.1, 0.2)).toEqual([0.6, 0.4]);
    const [left, middle, right] = resizePair([0.3, 0.3, 0.4], 1, 1, 0.1);
    expect(left).toBe(0.3);
    expect(middle).toBeCloseTo(0.6);
    expect(right).toBeCloseTo(0.1);
    expect(resizePair([0.5, 0.5], 0, -1, 0.2)).toEqual([0.2, 0.8]);
  });

  it("picks a new pane at the editor edges only when another pane fits", () => {
    const rect = { left: 100, width: 400 };
    expect(editorDropZone(110, rect, true)).toBe("before");
    expect(editorDropZone(300, rect, true)).toBe("into");
    expect(editorDropZone(490, rect, true)).toBe("after");
    expect(editorDropZone(110, rect, false)).toBe("into");
  });
});
