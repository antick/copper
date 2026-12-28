import { expect, it } from "vitest";
import { clipPage } from "@/features/library/clip-page";

const TEXT =
  "A long and calm sentence about the river and the old town. ".repeat(12);
const page = (body: string, head = "") => ({
  url: "https://www.example.com/trips/lisbon",
  html: true,
  body: `<html><head><title>Lisbon</title>${head}</head><body><nav><a href="/">Home</a> Menu</nav><article>${body}</article><footer>Cookies</footer><script>evil()</script></body></html>`,
});

it("keeps the article with full links and pictures", () => {
  const clip = clipPage(
    page(
      `<h2>Food</h2><p>${TEXT}<a href="/food">Food list</a> <a href="#top">Top</a></p>
       <p><img src="data:image/gif;base64,R0" data-src="../img/map (1).png" alt="Map"></p>
       <p><a href="/file"><img srcset="/small.png 300w, /large.png 900w"></a></p><p>${TEXT}</p>`,
    ),
    "2026-12-25",
  );
  expect(clip.title).toBe("Lisbon");
  expect(clip.contents).toMatch(
    /^---\ntype: web-clip\nsource: "https:\/\/www\.example\.com\/trips\/lisbon"\nclipped: 2026-12-25\nreading: unread\n---\n\n# Lisbon\n\n## Food\n/,
  );
  expect(clip.contents).toContain("[Food list](https://www.example.com/food)");
  expect(clip.contents).toContain(
    "![Map](https://www.example.com/img/map%20%281%29.png)",
  );
  expect(clip.contents).not.toMatch(/Menu|Cookies|evil|#top|\/file/);
  expect(clip.pictures.map((picture) => picture.url)).toEqual([
    "https://www.example.com/img/map%20(1).png",
    "https://www.example.com/large.png",
  ]);
  for (const { target } of clip.pictures)
    expect(clip.contents).toContain(`](${target})`);
});

it("can't be made to add properties", () => {
  const { contents } = clipPage(
    page(
      `<p>${TEXT}</p><p>${TEXT}</p>`,
      '<meta name="author" content="A&#10;---&#10;pinned: true">',
    ),
    "2026-12-25",
  );
  expect(contents.split("\n---\n")[0]).toContain(
    'author: "A --- pinned: true"',
  );
});

it("says when there is no article", () => {
  expect(() =>
    clipPage({ ...page(""), body: "<div id=app></div>" }, ""),
  ).toThrow(/no article/);
});

it("keeps a plain text page", () => {
  const clip = clipPage(
    { ...page(""), html: false, body: "Notes\n" },
    "2026-12-25",
  );
  expect(clip).toMatchObject({ title: "example.com", pictures: [] });
  expect(clip.contents).toContain("# example.com\n\nNotes\n");
});
