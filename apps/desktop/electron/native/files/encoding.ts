import type { TextEncodingId } from "../../../shared/text-encoding";
import { CopperError } from "../errors";

export function decodeText(bytes: Buffer, encoding: TextEncodingId): string {
  return new TextDecoder(encoding).decode(bytes);
}

const count = (text: string, pattern: RegExp) =>
  text.match(pattern)?.length ?? 0;

/** Many bytes are valid in all of these, so frequent letters decide. */
const EAST_ASIAN: readonly {
  encoding: TextEncodingId;
  letters: RegExp;
  common: RegExp;
}[] = [
  {
    encoding: "gb18030",
    letters: /[\u4E00-\u9FFF]/g,
    common:
      /[的一是不了在人有我他这中大来上国们到说时地也子你就那要下看天出可以今日文件项目计划]/g,
  },
  {
    encoding: "shift_jis",
    letters: /[\u3040-\u30FF]/g,
    common: /[のにはをたがでてとしれさいる]/g,
  },
  {
    encoding: "euc-jp",
    letters: /[\u3040-\u30FF]/g,
    common: /[のにはをたがでてとしれさいる]/g,
  },
  {
    encoding: "euc-kr",
    letters: /[\uAC00-\uD7A3]/g,
    common: /[이다는을의에가하고한지기도로서은를세요안]/g,
  },
];

/**
 * Guesses how text that is not UTF-8 was written. The reader can pick another
 * encoding, so a wrong guess costs one click.
 */
export function guessEncoding(bytes: Buffer): TextEncodingId {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return "utf-16le";
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return "utf-16be";
  if (bytes.includes(0))
    throw CopperError.invalid(
      "Text files containing NUL bytes are not supported",
    );
  const sample = bytes.subarray(0, 64 * 1024);
  let high = 0;
  let paired = 0;
  let letters = 0;
  for (let at = 0; at < sample.length; at++) {
    if (sample[at] < 0x80) {
      if (/[a-z]/i.test(String.fromCharCode(sample[at]))) letters++;
      continue;
    }
    high++;
    // East Asian characters take two bytes, the first one always high.
    if (sample[at + 1] >= 0x40) {
      paired += 2;
      high++;
      at++;
    }
  }
  const text = sample.toString("latin1");
  if (
    high > 0 &&
    paired / high > 0.95 &&
    !/[a-z][\x80-\xff][a-z]/i.test(text)
  ) {
    const best = EAST_ASIAN.map(({ encoding, letters, common }) => {
      const decoded = decodeText(sample, encoding);
      // Half-width Katakana is what other encodings look like in Shift JIS.
      const wrong = count(decoded, /[\uFFFD\uFF61-\uFF9F\uE000-\uF8FF]/g);
      return {
        encoding,
        score: count(decoded, letters) + count(decoded, common) * 4 - wrong * 4,
      };
    }).sort((a, b) => b.score - a.score)[0];
    if (best.score > 0) {
      const cyrillic = count(
        decodeText(sample, "windows-1251"),
        /[\u0410-\u044F]/g,
      );
      // Cyrillic text is all high bytes too, but its words have odd lengths.
      const odd = count(
        text,
        /(?<![\x80-\xff])(?:[\x80-\xff]{2})*[\x80-\xff](?![\x80-\xff])/g,
      );
      if (!(odd > 1 && cyrillic > high * 0.8)) return best.encoding;
    }
  }
  return high > letters ? "windows-1251" : "windows-1252";
}
