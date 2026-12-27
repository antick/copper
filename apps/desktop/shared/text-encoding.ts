/** Encodings Copper can read besides UTF-8, by the names `TextDecoder` knows. */
export const TEXT_ENCODINGS = [
  { id: "windows-1252", name: "Western European" },
  { id: "iso-8859-2", name: "Central European" },
  { id: "windows-1251", name: "Cyrillic" },
  { id: "windows-1253", name: "Greek" },
  { id: "windows-1254", name: "Turkish" },
  { id: "windows-1255", name: "Hebrew" },
  { id: "windows-1256", name: "Arabic" },
  { id: "gb18030", name: "Chinese, simplified" },
  { id: "big5", name: "Chinese, traditional" },
  { id: "shift_jis", name: "Japanese (Shift JIS)" },
  { id: "euc-jp", name: "Japanese (EUC)" },
  { id: "euc-kr", name: "Korean" },
  { id: "utf-16le", name: "UTF-16" },
  { id: "utf-16be", name: "UTF-16, big-endian" },
] as const;

export type TextEncodingId = (typeof TEXT_ENCODINGS)[number]["id"];

export const isTextEncoding = (value: unknown): value is TextEncodingId =>
  TEXT_ENCODINGS.some(({ id }) => id === value);
