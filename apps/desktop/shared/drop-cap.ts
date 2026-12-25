/** The property that gives a note a large first letter. */
export const DROP_CAP = "dropCap";

/** Whether a note's properties ask for a large first letter. */
export function wantsDropCap(markdown: string): boolean {
  if (!markdown.startsWith("---")) return false;
  const end = markdown.indexOf("\n---", 3);
  return (
    end > 0 && /^dropCap:[ \t]*true[ \t]*\r?$/m.test(markdown.slice(0, end))
  );
}
