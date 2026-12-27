import { expect, it, vi } from "vitest";
import { placeItems } from "@/features/file-tree/file-place-items";

vi.mock("@/lib/copper", () => ({ copper: {} }));

it("copies a link that tells notes with one name apart", () => {
  const writeText = vi.fn(async (_text: string) => undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  for (const path of ["Work/Plan.md", "Home/Plan.md", "Peas.md"])
    placeItems("v", path)
      .find(({ label }) => label === "Copy link")
      ?.run();
  vi.unstubAllGlobals();
  expect(writeText.mock.calls.flat()).toEqual([
    "[[Work/Plan|Plan]]",
    "[[Home/Plan|Plan]]",
    "[[Peas]]",
  ]);
});
