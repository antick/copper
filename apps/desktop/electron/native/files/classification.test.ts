import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_PDF_FILE_SIZE, MAX_SUPPORTED_FILE_SIZE } from "../constants";
import {
  classifyFile,
  classifyKnownName,
  isTextKind,
  validateImageSignature,
  validatePdfSignature,
} from "./classification";

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("classification", () => {
  it("classifies every supported extension group case-insensitively", () => {
    expect(classifyKnownName("note.MD")?.kind).toBe("markdown");
    expect(classifyKnownName("component.mdx")?.kind).toBe("code");
    expect(classifyKnownName("table.csv")?.kind).toBe("text");
    expect(classifyKnownName("config.JSONC")?.kind).toBe("data");
    expect(classifyKnownName("app.TSX")?.kind).toBe("code");
    expect(classifyKnownName("photo.JPEG")?.kind).toBe("image");
    expect(classifyKnownName("manual.PDF")).toMatchObject({
      kind: "pdf",
      mimeType: "application/pdf",
    });
    expect(classifyKnownName("Plan.canvas")?.kind).toBe("canvas");
    expect(classifyKnownName("idea.excalidraw")?.kind).toBe("sketch");
    expect(isTextKind("canvas") && isTextKind("sketch")).toBe(true);
    expect(classifyKnownName("archive.zip")).toBeUndefined();
    expect(classifyKnownName(".hidden.md")).toBeUndefined();
  });

  it("detects only safe bounded extensionless text", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-class-"));
    temps.push(dir);
    const safe = path.join(dir, "README");
    fs.writeFileSync(safe, "hello ✓");
    expect(classifyFile(safe)?.typeLabel).toBe("TXT");

    const nul = path.join(dir, "NULFILE");
    fs.writeFileSync(nul, Buffer.from("hello\0world"));
    expect(classifyFile(nul)).toBeUndefined();

    const invalid = path.join(dir, "INVALID");
    fs.writeFileSync(invalid, Buffer.from([0xff, 0xfe]));
    expect(classifyFile(invalid)).toBeUndefined();

    const oversized = path.join(dir, "LARGE");
    fs.writeFileSync(oversized, "");
    fs.truncateSync(oversized, MAX_SUPPORTED_FILE_SIZE + 1);
    expect(classifyFile(oversized)).toBeUndefined();
  });

  it("allows PDFs up to their own larger size limit", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-class-"));
    temps.push(dir);
    const large = path.join(dir, "large.pdf");
    fs.writeFileSync(large, "");
    fs.truncateSync(large, MAX_SUPPORTED_FILE_SIZE + 1);
    expect(classifyFile(large)?.kind).toBe("pdf");
    const huge = path.join(dir, "huge.pdf");
    fs.writeFileSync(huge, "");
    fs.truncateSync(huge, MAX_PDF_FILE_SIZE + 1);
    expect(classifyFile(huge)).toBeUndefined();
  });

  it("validates the PDF header", () => {
    expect(() =>
      validatePdfSignature(Buffer.from("%PDF-1.7\n...")),
    ).not.toThrow();
    expect(() =>
      validatePdfSignature(Buffer.from("junk before\n%PDF-1.4\n")),
    ).not.toThrow();
    expect(() => validatePdfSignature(Buffer.from("<html>"))).toThrow(
      "File contents are not a PDF",
    );
  });

  it("validates image magic", () => {
    const png = classifyKnownName("photo.png");
    expect(png).toBeTruthy();
    if (!png) return;
    expect(() =>
      validateImageSignature(
        png,
        Buffer.from([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x72, 0x65, 0x73,
          0x74,
        ]),
      ),
    ).not.toThrow();
    expect(() =>
      validateImageSignature(png, Buffer.from("not a png")),
    ).toThrow();
    const webp = classifyKnownName("photo.webp");
    expect(webp).toBeTruthy();
    if (!webp) return;
    expect(() =>
      validateImageSignature(webp, Buffer.from("RIFF1234WEBPrest")),
    ).not.toThrow();
  });
});
