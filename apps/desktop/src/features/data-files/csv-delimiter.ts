import { DELIMITERS, guessDelimiter } from "../../../shared/csv";

const keyOf = (vaultId: string, path: string) =>
  `copper.csv-delimiter:${vaultId}:${path}`;

/** The separator that the user chose for a file, or the most likely one. */
export function delimiterOf(vaultId: string, path: string, text: string) {
  const chosen = localStorage.getItem(keyOf(vaultId, path));
  return DELIMITERS.some(([sign]) => sign === chosen)
    ? (chosen as string)
    : guessDelimiter(text, path);
}
/** Follows a file, or the files of a folder, to a new place. */
export function moveDelimiters(vaultId: string, from: string, to: string) {
  const start = keyOf(vaultId, from);
  const keys = Array.from({ length: localStorage.length }, (_, at) =>
    localStorage.key(at),
  );
  for (const key of keys) {
    if (key !== start && !key?.startsWith(`${start}/`)) continue;
    const sign = localStorage.getItem(key) ?? "";
    localStorage.removeItem(key);
    localStorage.setItem(keyOf(vaultId, to) + key.slice(start.length), sign);
  }
}
export const chooseDelimiter = (vaultId: string, path: string, sign: string) =>
  localStorage.setItem(keyOf(vaultId, path), sign);
