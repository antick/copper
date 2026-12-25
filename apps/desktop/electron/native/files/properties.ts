import { movedValue, type PropertyScalar } from "../../../shared/moved-value";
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

/** Changes a property the way dropping its card in a board column does. */
export function moveProperty(
  root: string,
  path: string,
  name: string,
  value: PropertyScalar,
) {
  const { values } = parseFrontmatter(readFile(root, path)[0]);
  const current = Object.hasOwn(values, name) ? values[name] : undefined;
  return updateProperties(root, path, { [name]: movedValue(current, value) });
}
