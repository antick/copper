import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Worker } from "node:worker_threads";
import { expect, it, vi } from "vitest";
import { pdfTextReader } from "./pdf-text";
import { testPdf } from "./test-pdf";

const workers = vi.hoisted((): Worker[] => []);
vi.mock("node:worker_threads", async (load) => {
  const real = await load<typeof import("node:worker_threads")>();
  return {
    ...real,
    Worker: class extends real.Worker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args);
        workers.push(this);
      }
    },
  };
});

it("hands on an error of the index instead of calling the PDF unreadable", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-pdf-text-"));
  const file = path.join(dir, "a.pdf");
  fs.writeFileSync(file, testPdf([["Hello"]]));
  const reader = pdfTextReader();
  try {
    const busy = Object.assign(new Error("busy"), { code: "SQLITE_BUSY" });
    const read = (onPages: () => boolean) =>
      reader.read(file, () => undefined, onPages);
    await expect(
      read(() => {
        throw busy;
      }),
    ).rejects.toBe(busy);
    expect(await read(() => true)).toBe(true);
  } finally {
    reader.stop();
    workers.length = 0;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

it("starts again when the worker ended between two PDFs", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-pdf-text-"));
  const file = path.join(dir, "a.pdf");
  fs.writeFileSync(file, testPdf([["Hello"]]));
  const reader = pdfTextReader({ timeMs: 10_000 });
  const read = async () => {
    const text: string[] = [];
    const readable = await reader.read(
      file,
      () => undefined,
      (pages) => {
        text.push(...pages.map((page) => page.text));
        return true;
      },
    );
    return { readable, text };
  };
  try {
    const first = await read();
    expect(first.readable).toBe(true);
    await workers[0].terminate();
    expect(await read()).toEqual(first);
    expect(workers).toHaveLength(2);
  } finally {
    reader.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
