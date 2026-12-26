import { expect, it } from "vitest";
import { linkTags } from "./blocks";

it("links tags in text and leaves code, links and words alone", () => {
  const root = document.createElement("div");
  root.innerHTML =
    "<p>#one and #two/three, x#no <code>#code</code> <a href='#'>#link</a> <b>word</b>#not (#yes)</p>";
  linkTags(root);
  expect(
    [...root.querySelectorAll<HTMLElement>("a.reader-tag")].map((link) => [
      link.dataset.tag,
      link.textContent,
    ]),
  ).toEqual([
    ["one", "#one"],
    ["two/three", "#two/three"],
    ["yes", "#yes"],
  ]);
  expect(root.textContent).toBe(
    "#one and #two/three, x#no #code #link word#not (#yes)",
  );
});
