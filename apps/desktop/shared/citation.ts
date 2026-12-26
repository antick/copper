/** Zero-based UTF-16 column within the source line. */
export function excerptStart(column: number) {
  return Math.max(0, column - 90);
}
