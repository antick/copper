import { describe, expect, it, vi } from "vitest";
import { buildExportDocument } from "@/reader/export-document";
import { share } from "@/reader/share";

const mocks = vi.hoisted(() => ({ toBlob: vi.fn() }));
vi.mock("html-to-image", () => mocks);

function parse(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("buildExportDocument", () => {
  it("embeds data: images, drops other local URLs and keeps https images", async () => {
    const image = vi.fn(async (ref: string) =>
      ref === "ok.png"
        ? "data:image/png;base64,AQID"
        : ref === "file.png"
          ? "file:///etc/passwd"
          : undefined,
    );
    const html = await buildExportDocument({
      title: "Trip",
      source:
        "![ok](ok.png)\n\n![file](file.png)\n\n![gone](gone.png)\n\n![web](https://example.com/a.png)",
      image,
    });
    const doc = parse(html);
    const sources = [...doc.querySelectorAll("img")].map((img) =>
      img.getAttribute("src"),
    );
    expect(sources).toEqual([
      "data:image/png;base64,AQID",
      "https://example.com/a.png",
    ]);
    expect(doc.body.textContent).toContain("file");
    expect(doc.body.textContent).toContain("gone");
    expect(doc.querySelector("h1")?.textContent).toBe("Trip");
    expect(doc.querySelector("script")).toBeNull();
    expect(image).not.toHaveBeenCalledWith("https://example.com/a.png");
  });
});

describe("reader share", () => {
  it("saves PDF and HTML through the export path when one is given", async () => {
    const exportDocument = vi.fn(async () => "PDF export saved");
    const article = document.createElement("article");
    await expect(
      share("Save PDF", article, "Trip.md", "# Trip", exportDocument),
    ).resolves.toBe("PDF export saved");
    await share("Save HTML", article, "Trip.md", "# Trip", exportDocument);
    expect(exportDocument.mock.calls).toEqual([["pdf"], ["html"]]);
  });

  it("opens long code and callouts only while it takes a picture", async () => {
    const article = document.createElement("article");
    article.innerHTML =
      '<div class="reader-long-code"><pre></pre></div><details></details><details open></details>';
    const before = article.innerHTML;
    let during = "";
    mocks.toBlob.mockImplementation(async () => {
      during = article.innerHTML;
      throw new Error("no picture");
    });
    await expect(share("Save PNG", article, "a.md", "")).rejects.toThrow(
      "no picture",
    );
    expect(during).toContain('class="reader-long-code" data-open=""');
    expect(during.match(/<details open="">/g)).toHaveLength(2);
    expect(article.innerHTML).toBe(before);
  });

  it("prints when no export path is available", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    await share("Save PDF", document.createElement("article"), "a.md", "");
    expect(print).toHaveBeenCalledOnce();
    print.mockRestore();
  });
});
