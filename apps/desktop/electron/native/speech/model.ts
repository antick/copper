import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import {
  SPEECH_MODEL,
  type SpeechFile,
  type SpeechModelState,
} from "../../../shared/speech";
import { CopperError } from "../errors";
import { publicLookup } from "../web-fetch";

const MAX_REDIRECTS = 5;
/** A connection that says nothing for so long is broken. */
const QUIET_MS = 30_000;

interface Model {
  address: string;
  folder: string;
  files: readonly SpeechFile[];
}
interface Options {
  model?: Model;
  /** Tests reach a local server; the app never sets this. */
  allowPrivate?: boolean;
  quietMs?: number;
}

/** Keeps the speech model in the data of the app, never in a Vault. */
export function speechModel(
  dataDir: string,
  {
    model = SPEECH_MODEL,
    allowPrivate = false,
    quietMs = QUIET_MS,
  }: Options = {},
) {
  const parent = path.join(dataDir, "speech");
  const folder = path.join(parent, model.folder);
  let running: AbortController | undefined;
  let work: Promise<void> | undefined;
  let bytes = 0;

  const sizeOf = (file: string) =>
    fs.statSync(file, { throwIfNoEntry: false })?.size;
  /** Files get their name only after they were checked. */
  const isThere = ({ name, size }: SpeechFile) =>
    sizeOf(path.join(folder, name)) === size;
  const ready = () => model.files.every(isThere);

  function state(): SpeechModelState {
    return running ? { ready: false, downloading: bytes } : { ready: ready() };
  }

  function open(url: URL, signal: AbortSignal): Promise<http.IncomingMessage> {
    if (url.protocol !== "https:" && !allowPrivate)
      throw CopperError.invalid("The model has to come over https");
    return new Promise((resolve, reject) => {
      const request = (url.protocol === "https:" ? https : http).get(
        url,
        {
          lookup: allowPrivate ? undefined : publicLookup,
          signal,
          agent: false,
          timeout: quietMs,
          headers: { "accept-encoding": "identity" },
        },
        resolve,
      );
      request.on("timeout", () =>
        request.destroy(new Error("the connection went quiet")),
      );
      request.on("error", reject);
    });
  }

  async function answer(address: string, signal: AbortSignal) {
    let url = new URL(address);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await open(url, signal);
      const { statusCode = 0, headers } = response;
      if (statusCode === 200) return response;
      response.destroy();
      if (statusCode < 300 || statusCode >= 400 || !headers.location)
        throw new Error(`the server answered with ${statusCode}`);
      url = new URL(headers.location, url);
    }
    throw new Error("the address leads nowhere");
  }

  async function fetchFile(file: SpeechFile, signal: AbortSignal) {
    const target = path.join(folder, file.name);
    const part = `${target}.part`;
    const hash = crypto.createHash("sha256");
    let size = 0;
    try {
      const response = await answer(`${model.address}/${file.path}`, signal);
      await pipeline(
        response,
        async function* (source: AsyncIterable<Buffer>) {
          for await (const chunk of source) {
            size += chunk.length;
            if (size > file.size) throw new Error("the file is too large");
            hash.update(chunk);
            bytes += chunk.length;
            yield chunk;
          }
        },
        fs.createWriteStream(part, { flush: true }),
        { signal },
      );
      if (size !== file.size || hash.digest("hex") !== file.sha256)
        throw new Error("the file is not the one that Copper expects");
      fs.renameSync(part, target);
    } finally {
      fs.rmSync(part, { force: true });
    }
  }

  async function run(signal: AbortSignal) {
    try {
      fs.mkdirSync(folder, { recursive: true });
      for (const file of model.files) {
        if (isThere(file)) bytes += file.size;
        else await fetchFile(file, signal);
      }
    } catch (error) {
      // Files that are whole and checked stay for the next try.
      if (signal.aborted) throw CopperError.invalid("Canceled");
      throw CopperError.io(
        `Couldn’t download the speech model: ${(error as Error).message}`,
      );
    }
  }

  return {
    folder,
    state,
    download(): Promise<void> {
      if (work) return work;
      bytes = 0;
      running = new AbortController();
      work = run(running.signal).finally(() => {
        running = undefined;
        work = undefined;
      });
      return work;
    },
    cancel: () => running?.abort(),
    /** Also removes older models. */
    remove(): void {
      running?.abort();
      fs.rmSync(parent, { recursive: true, force: true });
    },
  };
}
export type SpeechModel = ReturnType<typeof speechModel>;
