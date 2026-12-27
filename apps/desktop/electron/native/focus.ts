import { parseFocus } from "../../shared/focus";
import { revisedFile } from "./revised-file";

export const { read: readFocus, write: writeFocus } = revisedFile(
  "focus.json",
  parseFocus,
  {
    code: "focus_conflict",
    message: "Focus changed on disk. Reopen the Vault before saving.",
  },
);
