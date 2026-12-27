import type { SpokenText } from "../../../shared/speech";
import { CopperError } from "../errors";

export interface SpeechAsk {
  id: number;
  folder: string;
  sound: Int16Array;
  language?: string;
}
export type SpeechReply = { id: number } & (
  | { text: SpokenText; error?: undefined }
  | { error: string }
);

/** The other process, as far as this file needs it. */
export interface SpeechProcess {
  postMessage(ask: SpeechAsk): void;
  on(event: "message", run: (reply: SpeechReply) => void): unknown;
  on(event: "exit", run: () => void): unknown;
  kill(): unknown;
}

/** The model takes much memory, so its process ends soon after the last use. */
const IDLE_MS = 60_000;
/** Half a minute of sound takes some seconds. This is for one that hangs. */
const ANSWER_MS = 10 * 60_000;

/** Turns one piece of sound after the other into text. */
export function speechService(
  start: () => SpeechProcess,
  { idleMs = IDLE_MS, answerMs = ANSWER_MS } = {},
) {
  let running: SpeechProcess | undefined;
  let idle: NodeJS.Timeout | undefined;
  let last = 0;
  const waiting = new Map<
    number,
    { resolve: (text: SpokenText) => void; reject: (error: Error) => void }
  >();

  function stop(reason: Error = CopperError.invalid("Canceled")) {
    clearTimeout(idle);
    const old = running;
    running = undefined;
    old?.kill();
    for (const { reject } of waiting.values()) reject(reason);
    waiting.clear();
  }

  function begin() {
    if (running) return running;
    const own = start();
    running = own;
    own.on("message", (reply) => {
      const asked = waiting.get(reply.id);
      if (!asked || running !== own) return;
      waiting.delete(reply.id);
      if (reply.error === undefined) asked.resolve(reply.text);
      else {
        asked.reject(new Error(reply.error));
        // The next try starts from the beginning.
        stop();
      }
    });
    own.on("exit", () => {
      if (running === own)
        stop(
          CopperError.io(
            "The speech model stopped. The computer may be short of memory.",
          ),
        );
    });
    return own;
  }

  async function write(
    folder: string,
    sound: Int16Array,
    language?: string,
  ): Promise<SpokenText> {
    clearTimeout(idle);
    const id = ++last;
    let timer: NodeJS.Timeout | undefined;
    try {
      return await new Promise<SpokenText>((resolve, reject) => {
        const process = begin();
        waiting.set(id, { resolve, reject });
        timer = setTimeout(
          () => stop(CopperError.io("The speech model did not answer")),
          answerMs,
        );
        process.postMessage({
          id,
          folder,
          sound,
          ...(language ? { language } : {}),
        });
      });
    } finally {
      clearTimeout(timer);
      if (running && !waiting.size) {
        idle = setTimeout(() => stop(), idleMs);
        idle.unref?.();
      }
    }
  }
  return { write, stop: () => stop() };
}
