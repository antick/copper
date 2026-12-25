/** Local calendar day, `YYYY-MM-DD`. */
export function localDay(date = new Date()): string {
  const two = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
