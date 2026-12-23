import { expect, it } from "vitest";
import { indexTextLayer } from "@/features/library/text-layer-index";

function layer() {
  const div = document.createElement("div");
  div.innerHTML =
    "<span>The quick </span><span>brown fox</span><br><span>jumps.</span>";
  document.body.append(div);
  return div;
}

it("turns text offsets into ranges across spans", () => {
  const index = indexTextLayer(layer());
  expect(index.text).toBe("The quick brown foxjumps.");
  const start = index.text.indexOf("quick");
  const range = index.range(start, start + "quick brown".length);
  expect(range?.toString()).toBe("quick brown");
});

it("turns a selection position back into an offset", () => {
  const div = layer();
  const index = indexTextLayer(div);
  const fox = div.querySelectorAll("span")[1]?.firstChild;
  expect(fox && index.offsetOf(fox, 6)).toBe("The quick brown ".length);
  expect(index.offsetOf(div, 2)).toBe("The quick brown fox".length);
  expect(index.offsetOf(document.body, 0)).toBeNull();
});
