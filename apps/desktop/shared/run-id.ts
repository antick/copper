/** Tells a page which start of Copper it belongs to. */
const RUN_FLAG = "--copper-run=";

export const runArgument = (id: string) => RUN_FLAG + id;

export const readRunArgument = (args: readonly string[]): string =>
  args.find((arg) => arg.startsWith(RUN_FLAG))?.slice(RUN_FLAG.length) ?? "";
