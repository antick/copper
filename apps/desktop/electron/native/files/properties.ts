import { parseFrontmatter, writeFrontmatter } from "../markdown/frontmatter";
import { readFile, saveFile } from "./service";

export function updateProperties(
  root: string,
  path: string,
  values: Record<string, unknown>,
) {
  const [source, revision] = readFile(root, path);
  const current = parseFrontmatter(source);
  // An undefined value removes its property.
  const merged = Object.fromEntries(
    Object.entries({ ...current.values, ...values }).filter(
      ([, value]) => value !== undefined,
    ),
  );
  const next = Object.keys(merged).length
    ? writeFrontmatter({ ...current, values: merged }, source)
    : Object.keys(current.values).length
      ? current.body
      : source;
  return [
    next,
    next === source ? revision : saveFile(root, path, next, revision.hash),
  ] as const;
}
