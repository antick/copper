/** Scripts that put no spaces between words, or join endings to them. */
export const UNSPACED =
  "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}ー";
const STARTS = new RegExp(`^[${UNSPACED}]`, "u");

export const startsUnspaced = (text: string) => STARTS.test(text);
