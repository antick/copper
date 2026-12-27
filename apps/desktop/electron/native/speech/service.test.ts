import { EventEmitter } from "node:events";
import { beforeEach, expect, it, vi } from "vitest";
import {
  type SpeechAsk,
  type SpeechProcess,
  type SpeechReply,
  speechService,
} from "./service";

class Process extends EventEmitter {
  asked: SpeechAsk[] = [];
  kill = vi.fn();
  postMessage(ask: SpeechAsk) {
    this.asked.push(ask);
  }
  reply(reply: SpeechReply) {
    this.emit("message", reply);
  }
}
let made: Process[];
const start = () => {
  const process = new Process();
  made.push(process);
  return process as unknown as SpeechProcess;
};
beforeEach(() => {
  made = [];
});
const sound = new Int16Array(4);
const text = { parts: [], next: 1, language: "en" };

it("uses one process for all pieces and ends it when nothing comes", async () => {
  const service = speechService(start, { idleMs: 20 });
  const first = service.write("model", sound, "fr");
  expect(made[0].asked[0]).toMatchObject({ folder: "model", language: "fr" });
  made[0].reply({ id: 1, text });
  await expect(first).resolves.toEqual(text);
  const second = service.write("model", sound);
  made[0].reply({ id: 2, text });
  await second;
  expect(made).toHaveLength(1);
  await vi.waitFor(() => expect(made[0].kill).toHaveBeenCalled());
});

it("stops at once and starts again after it", async () => {
  const service = speechService(start);
  const work = service.write("model", sound);
  service.stop();
  await expect(work).rejects.toThrow("Canceled");
  expect(made[0].kill).toHaveBeenCalled();
  const next = service.write("model", sound);
  // A late answer of the old process is for nobody.
  made[0].reply({ id: 2, error: "old" });
  made[1].reply({ id: 2, text });
  await expect(next).resolves.toEqual(text);
  service.stop();
});

it("reports a process that ends, fails or never answers", async () => {
  const service = speechService(start, { answerMs: 20 });
  const ended = service.write("model", sound);
  made[0].emit("exit", 1);
  await expect(ended).rejects.toThrow("short of memory");
  const failed = service.write("model", sound);
  made[1].reply({ id: 2, error: "damaged" });
  await expect(failed).rejects.toThrow("damaged");
  await expect(service.write("model", sound)).rejects.toThrow("not answer");
  expect(made).toHaveLength(3);
});
