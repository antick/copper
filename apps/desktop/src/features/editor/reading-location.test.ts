import { EditorView } from "@codemirror/view";
import { expect, it, vi } from "vitest";
import { passage } from "../search/passage-preview";
import { requestNoteLine } from "./note-heading-requests";
import {
  captureLocation,
  restoreLocation,
  showPassage,
  trackReader,
} from "./reading-location";

it("restores each history entry independently, including the top, across remounts", async () => {
  const el = document.createElement("div");
  const stop = trackReader("v", "a", el, vi.fn());
  const start = captureLocation("v", "a");
  el.scrollTop = 635;
  const end = captureLocation("v", "a");
  expect(captureLocation("other", "a").top).toBeUndefined();
  stop();
  restoreLocation("v", start);
  const close = trackReader("v", "a", el, vi.fn());
  await vi.waitFor(() => expect(el.scrollTop).toBe(0));
  restoreLocation("v", end);
  await vi.waitFor(() => expect(el.scrollTop).toBe(635));
  close();
});

it("shows a match in the current document and disambiguates repeated backlink excerpts", () => {
  const view = new EditorView({ doc: "First trail\nNext trail" });
  try {
    showPassage(view, "TRAIL");
    expect(view.state.selection.main.from).toBe(6);
    showPassage(view, "trail", 2);
    expect(view.state.selection.main.from).toBe(17);
    expect(passage("First trail", "TRAIL").match).toBe("trail");
    expect(
      passage("---\ntitle: Trail\n---\nFirst trail", "missing trail").match,
    ).toBe("trail");
  } finally {
    view.destroy();
  }
});
it("reveals folded reader text when a source is opened", () => {
  const root = document.createElement("div");
  const p = document.createElement("p");
  p.textContent = "A passage";
  p.scrollIntoView = vi.fn();
  root.append(p);
  requestNoteLine("vault", "note", { raw: "passage", line: 1, partial: true });
  const reveal = vi.fn();
  const close = trackReader("vault", "note", root, reveal);
  expect(reveal).toHaveBeenCalledWith(p);
  expect(p.scrollIntoView).toHaveBeenCalled();
  close();
});

it("uses original Unicode offsets for phrase and fallback matches", () => {
  const text = "İİİİİ Plan!";
  const view = new EditorView({ doc: text });
  try {
    for (const query of ["Plan", "absent plan", "plan!"]) {
      showPassage(view, query);
      const { from, to } = view.state.selection.main;
      const expected = query.endsWith("!") ? "Plan!" : "Plan";
      expect(view.state.sliceDoc(from, to)).toBe(expected);
      expect(passage(text, query).match).toBe(expected);
    }
  } finally {
    view.destroy();
  }
});

it("excludes Copy buttons and includes table headers when source positions are unavailable", () => {
  const root = document.createElement("article");
  root.innerHTML =
    "<pre><button>Copy</button><code>42</code></pre><table><thead><tr><th>Copy</th></tr></thead></table>";
  const target = root.querySelector("th");
  if (!target) throw Error("Missing header");
  target.scrollIntoView = vi.fn();
  const reveal = vi.fn();
  requestNoteLine("v", "a", { raw: "copy", line: 0, partial: true });
  const stop = trackReader("v", "a", root, reveal);
  expect(reveal).toHaveBeenCalledWith(target);
  stop();
});

it.each([
  ["missing - budget", "Budget"],
  ["missing _ budget", "Budget"],
  ["choke", "Choke"],
  ["cafe", "Café"],
  ["café", "Café"],
  ["new-york", "New York"],
])(
  "locates the indexed prefix %s across preview, editing and reading",
  (query, word) => {
    const source = `- The artichoke _example_\n\n${word} point`;
    const view = new EditorView({ doc: source });
    const root = document.createElement("article");
    root.innerHTML =
      '<p data-source-start="1" data-source-end="1">- The artichoke _example_</p><p data-source-start="3" data-source-end="3"></p>';
    const target = root.lastElementChild;
    if (!target) throw Error("Missing reader paragraph");
    target.textContent = `${word} point`;
    target.scrollIntoView = vi.fn();
    const reveal = vi.fn();
    const stop = trackReader("v", "a", root, reveal, source);
    try {
      expect(passage(source, query).match).toBe(word);
      showPassage(view, query);
      const { from, to } = view.state.selection.main;
      expect(from).toBe(source.indexOf(word));
      expect(view.state.sliceDoc(from, to)).toBe(word);
      requestNoteLine("v", "a", { line: 0, raw: query, partial: true });
      expect(reveal).toHaveBeenCalledWith(target);
    } finally {
      stop();
      view.destroy();
    }
  },
);
