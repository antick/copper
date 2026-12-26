export type DiffRow =
  | { kind: "add" | "del" | "same"; text: string }
  | { kind: "gap"; lines: number };

/** Reads a Git diff of one file as rows, without its headers. */
export function diffRows(diff: string): DiffRow[] {
  const rows: DiffRow[] = [];
  let left = 0;
  let next = 1;
  const lines = diff.split("\n");
  if (lines.at(-1) === "") lines.pop();
  for (const line of lines) {
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      const start = Number(hunk[3]);
      const count = Number(hunk[4] ?? 1);
      // An empty side names the line before it.
      const first = count === 0 ? start + 1 : start;
      if (first > next) rows.push({ kind: "gap", lines: first - next });
      next = first + count;
      left = Number(hunk[2] ?? 1) + count;
      continue;
    }
    // Lines before the first hunk only name the file.
    if (left <= 0 || line.startsWith("\\")) continue;
    const kind = line[0] === "+" ? "add" : line[0] === "-" ? "del" : "same";
    left -= kind === "same" ? 2 : 1;
    rows.push({ kind, text: line.slice(1).replace(/\r$/, "") });
  }
  return rows;
}
