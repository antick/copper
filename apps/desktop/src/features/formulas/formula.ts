/** Typesets formulas for the editor, with the same rules as reading mode. */

export interface FormulaRange {
  /** Columns of the formula in its line, with its dollar signs. */
  from: number;
  to: number;
  source: string;
}

const WORD = /[0-9A-Za-z_]/;
const SPACE = /\s/;

/** Formulas such as `$x^2$` in one line. Amounts of money are not formulas. */
export function inlineFormulas(line: string): FormulaRange[] {
  if (!line.includes("$")) return [];
  const found: FormulaRange[] = [];
  const escaped = (at: number) => {
    let slashes = 0;
    while (line[at - 1 - slashes] === "\\") slashes++;
    return slashes % 2 === 1;
  };
  let code = "";
  for (let at = 0; at < line.length; at++) {
    const letter = line[at];
    if (letter === "`") {
      const run = /^`+/.exec(line.slice(at))?.[0] ?? "`";
      if (!code && line.indexOf(run, at + run.length) >= 0) code = run;
      else if (code === run) code = "";
      at += run.length - 1;
      continue;
    }
    if (code || letter !== "$" || escaped(at)) continue;
    const before = line[at - 1] ?? " ";
    const after = line[at + 1] ?? " ";
    if (
      before === "$" ||
      WORD.test(before) ||
      after === "$" ||
      SPACE.test(after)
    )
      continue;
    let end = at + 1;
    for (;;) {
      end = line.indexOf("$", end);
      if (end < 0 || !escaped(end)) break;
      end++;
    }
    if (end < 0) continue;
    const last = line[end - 1] ?? " ";
    const next = line[end + 1] ?? " ";
    if (next === "$" || WORD.test(next) || SPACE.test(last)) continue;
    found.push({ from: at, to: end + 1, source: line.slice(at + 1, end) });
    at = end;
  }
  return found;
}

/** The HTML of a formula. Fails with a sentence that says what is wrong. */
export async function typeset(
  source: string,
  display: boolean,
): Promise<string> {
  const [{ default: katex }] = await Promise.all([
    import("katex"),
    import("katex/dist/katex.min.css"),
  ]);
  const text = source.replace(/\\label\{[\w:.-]+\}/g, "");
  if (!text.trim()) throw new Error("The formula is empty.");
  try {
    return katex.renderToString(text, {
      displayMode: display,
      maxSize: 20,
      output: "htmlAndMathml",
      throwOnError: true,
      trust: false,
    });
  } catch (cause) {
    const reason = (cause as Error).message
      .replace(/^KaTeX parse error:\s*/, "")
      .replace(/\s+at (?:position \d+|end of input):[\s\S]*$/, "")
      .trim();
    throw new Error(/[.!?]$/.test(reason) ? reason : `${reason}.`);
  }
}
