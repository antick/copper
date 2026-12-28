import { expect, it } from "vitest";
import {
  cutLoop,
  detectLanguage,
  END,
  FIRST_LANGUAGE,
  FIRST_TIME,
  nextToken,
  partsOf,
  repeated,
  tokenOfLanguage,
  wordReader,
} from "./decode";
import { MEL_BANDS, MEL_FRAMES, melOf } from "./mel";

const at = (seconds: number) => FIRST_TIME + Math.round(seconds / 0.02);
const scores = (values: Record<number, number>) => {
  const row = new Float32Array(FIRST_TIME + 1501).fill(-20);
  for (const [token, value] of Object.entries(values)) row[+token] = value;
  return row;
};
const next = (values: Record<number, number>, written: number[]) =>
  nextToken(scores(values), written).token;

it("writes times in pairs that never go back", () => {
  // The first token is a time in the first second, whatever is likelier.
  expect(next({ 500: 9, [at(5)]: 8, [at(0.4)]: 1 }, [])).toBe(at(0.4));
  // Words follow the start of a part.
  expect(next({ [at(3)]: 9, 500: 1 }, [at(0)])).toBe(500);
  // A time after words closes the part. Then the next one starts, or it ends.
  const closed = [at(0), 500, at(3)];
  expect(next({ 600: 9, [at(3)]: 1 }, closed)).toBe(at(3));
  expect(next({ 600: 9, [END]: 1 }, closed)).toBe(END);
  expect(next({ [at(1)]: 9, [at(4)]: 1 }, closed)).toBe(at(4));
  // Signs for sounds are never written.
  expect(next({ 1: 9, 500: 1 }, [at(0), 600])).toBe(500);
});

it("takes a time when all times together are likelier than a word", () => {
  const many = Object.fromEntries(
    Array.from({ length: 40 }, (_, step) => [at(2) + step, 1]),
  );
  expect(next({ ...many, 500: 2 }, [at(0), 600])).toBeGreaterThanOrEqual(at(2));
  expect(next({ [at(2)]: 1, 500: 2 }, [at(0), 600])).toBe(500);
});

it("splits text at its times and says where to go on", () => {
  const read = (tokens: readonly number[]) => ` ${tokens.join(" ")}`;
  const one = [at(0), 5, 6, at(4), at(4), 7, at(9)];
  expect(partsOf(one, read, 30)).toEqual({
    parts: [
      { from: 0, to: 4, text: "5 6" },
      { from: 4, to: 9, text: "7" },
    ],
    next: 30,
  });
  // The last sentence is cut off, so it is heard again as a whole.
  expect(partsOf([...one.slice(0, 5), 8], read, 30)).toMatchObject({
    parts: [{ text: "5 6" }],
    next: 4,
  });
  expect(partsOf([at(0), 5, at(4), at(4)], read, 30).next).toBe(4);
  // At the end of the recording there is nothing more to hear.
  const ended = {
    parts: [{ text: "5 6" }, { from: 4, to: 12, text: "8" }],
    next: 12,
  };
  expect(partsOf([...one.slice(0, 5), 8], read, 12)).toMatchObject(ended);
  expect(partsOf([...one.slice(0, 4), 8], read, 12)).toMatchObject(ended);
  // The same after words that went round in circles.
  expect(partsOf([...one.slice(0, 5), 8], read, 30, "loop")).toMatchObject({
    parts: [{ text: "5 6" }, { from: 4, to: 30, text: "8" }],
    next: 30,
  });
  expect(partsOf([at(0), 5, 6], read, 30)).toEqual({
    parts: [{ from: 0, to: 30, text: "5 6" }],
    next: 30,
  });
  // It had to stop, so the rest is heard again, also at the end.
  const full = [at(0), 5, at(4), at(4), 6, at(8)];
  for (const heard of [28, 30]) {
    expect(partsOf(full, read, heard, "limit").next).toBe(8);
    expect(partsOf([...full, at(8), 7], read, heard, "limit")).toMatchObject({
      parts: [{ text: "5" }, { text: "6" }],
      next: 8,
    });
  }
  expect(partsOf([], read, 30)).toEqual({ parts: [], next: 30 });
});

it("notices text that goes round in circles", () => {
  expect(repeated([1, 2, 3, 4, 5, 6])).toBe(0);
  expect(repeated([9, ...Array(8).fill([1, 2, 3]).flat()])).toBe(21);
  expect(repeated(Array(4).fill([1, 2, 3, 4, 5, 6, 7]).flat())).toBe(21);
  // People say a word a few times too.
  expect(repeated(Array(6).fill([11, 572]).flat())).toBe(0);
  expect(repeated([5, 5, 5, 5])).toBe(0);
  expect(repeated(Array(24).fill(5))).toBe(23);
});

it("leaves a phrase once when it goes round with times", () => {
  const phrase = (from: number) => [at(from), 1, 2, 3, at(from + 1)];
  const tokens = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(phrase);
  expect(cutLoop(tokens)).toBe(true);
  expect(tokens.filter((token) => token < END)).toEqual([1, 2, 3]);
  expect(cutLoop(tokens)).toBe(false);
});

it("reads words of every language from bytes", () => {
  // `é` is two bytes that the vocabulary writes as two letters.
  const read = wordReader({ "ĠcafÃ©": 0, "!": 1 });
  expect(read([0, 1, END, FIRST_TIME])).toBe(" café!");
});

it("knows the languages", () => {
  expect(tokenOfLanguage("en")).toBe(FIRST_LANGUAGE);
  expect(tokenOfLanguage("su")).toBe(50_357);
  expect(tokenOfLanguage("xx")).toBeUndefined();
  expect(detectLanguage(scores({ [FIRST_LANGUAGE + 2]: 3 }))).toBe("de");
});

it("hears a tone in its band", () => {
  const tone = Float32Array.from({ length: 16_000 }, (_, sample) =>
    Math.sin((2 * Math.PI * 1000 * sample) / 16_000),
  );
  const mel = melOf(tone);
  expect(mel).toHaveLength(MEL_BANDS * MEL_FRAMES);
  const column = (frame: number) =>
    Array.from(
      { length: MEL_BANDS },
      (_, band) => mel[band * MEL_FRAMES + frame],
    );
  const loud = column(50);
  // 1000 Hz is the fifteenth of 45.2 mel steps, so about band 26 of 80.
  expect(loud.indexOf(Math.max(...loud))).toBeGreaterThan(23);
  expect(loud.indexOf(Math.max(...loud))).toBeLessThan(29);
  // After the tone there is only silence.
  expect(new Set(column(2000)).size).toBe(1);
  expect(column(2000)[0]).toBeLessThan(Math.max(...loud));
});
