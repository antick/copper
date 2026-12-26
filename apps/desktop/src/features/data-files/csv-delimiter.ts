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
export const chooseDelimiter = (vaultId: string, path: string, sign: string) =>
  localStorage.setItem(keyOf(vaultId, path), sign);
