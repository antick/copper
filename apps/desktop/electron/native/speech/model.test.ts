import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { speechModel } from "./model";

const FILES: Record<string, Buffer> = {
  "one.onnx": crypto.randomBytes(200_000),
  "words.json": Buffer.from("{}"),
};
let dir: string;
let server: http.Server;
let answer: http.RequestListener;
let asked: string[];

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "copper-speech-"));
  asked = [];
  answer = (request, response) => {
    // The real server sends every file from another place.
    const name = String(request.url).split("/").at(-1) ?? "";
    if (request.url?.startsWith("/model/")) {
      response.writeHead(302, { location: `/store/${name}` }).end();
      return;
    }
    response.end(FILES[name]);
  };
  server = http.createServer((request, response) => {
    asked.push(String(request.url));
    answer(request, response);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const make = (options = {}) =>
  speechModel(dir, {
    allowPrivate: true,
    model: {
      address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/model`,
      folder: "test",
      files: Object.entries(FILES).map(([name, bytes]) => ({
        name,
        path: name,
        size: bytes.length,
        sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
      })),
    },
    ...options,
  });
const files = () =>
  fs.existsSync(path.join(dir, "speech/test"))
    ? fs.readdirSync(path.join(dir, "speech/test")).sort()
    : [];

it("downloads the model once and removes it", async () => {
  const model = make();
  expect(model.state()).toEqual({ ready: false });
  // Two requests at the same time are one download.
  await Promise.all([model.download(), model.download()]);
  expect(asked).toHaveLength(4);
  expect(model.state()).toEqual({ ready: true });
  expect(fs.readFileSync(path.join(model.folder, "one.onnx"))).toEqual(
    FILES["one.onnx"],
  );
  await model.download();
  expect(asked).toHaveLength(4);
  model.remove();
  expect(model.state()).toEqual({ ready: false });
});

it("keeps nothing of a stopped download", async () => {
  answer = (_, response) => {
    response.write(FILES["one.onnx"].subarray(0, 70_000));
  };
  const model = make();
  const work = model.download();
  const ended = expect(work).rejects.toThrow("Canceled");
  await vi.waitFor(() => expect(model.state().downloading).toBeGreaterThan(0));
  expect(model.state().ready).toBe(false);
  model.cancel();
  await ended;
  expect(files()).toEqual([]);
  expect(model.state()).toEqual({ ready: false });
});

it.each([
  ["other bytes", crypto.randomBytes(200_000), "not the one"],
  ["a shorter file", Buffer.alloc(10), "not the one"],
  ["a larger file", Buffer.alloc(300_000), "too large"],
])("refuses %s", async (_, bytes, reason) => {
  answer = (__, response) => void response.end(bytes);
  const model = make();
  await expect(model.download()).rejects.toThrow(reason);
  expect(files()).toEqual([]);
  expect(model.state()).toEqual({ ready: false });
});

it("goes on with the files that are whole after a failure", async () => {
  const good = answer;
  answer = (request, response) =>
    request.url?.endsWith("words.json")
      ? response.writeHead(503).end()
      : good(request, response);
  const model = make();
  await expect(model.download()).rejects.toThrow("503");
  expect(files()).toEqual(["one.onnx"]);
  expect(model.state().ready).toBe(false);
  answer = good;
  asked = [];
  await model.download();
  expect(asked.some((url) => url.includes("one.onnx"))).toBe(false);
  expect(model.state().ready).toBe(true);
});

it("gives up on a connection that goes quiet", async () => {
  answer = () => undefined;
  await expect(make({ quietMs: 50 }).download()).rejects.toThrow("quiet");
});

it("never follows an address without https", async () => {
  await expect(make({ allowPrivate: false }).download()).rejects.toThrow(
    "https",
  );
  expect(asked).toEqual([]);
});
