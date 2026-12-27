import { dialog } from "electron";
import { CopperError } from "../native/errors";
import { moveToVaultTrash, VAULT_TRASH } from "../native/files/service";
import { messageOf } from "../native/message-of";

/**
 * Moves items of a Vault to the system Trash. Network and USB drives often have
 * none, so Copper offers a folder in the Vault instead of deleting for good.
 */
export const moveToTrash = (root: string) => async (absolute: string) => {
  const { default: trash } = await import("trash");
  let failure: unknown;
  try {
    // A name with * or ? is a name here, not a pattern.
    await trash([absolute], { glob: false });
    return;
  } catch (error) {
    failure = error;
  }
  const { response } = await dialog.showMessageBox({
    type: "question",
    title: "Move to Trash",
    message: "This drive has no Trash that Copper can use.",
    detail: `Copper can move the item to the hidden folder “${VAULT_TRASH}” in this Vault instead. It stays there until you delete it.\n\n${messageOf(failure)}`,
    buttons: ["Cancel", `Move to ${VAULT_TRASH}`],
    defaultId: 1,
    cancelId: 0,
  });
  if (response !== 1)
    throw CopperError.io(
      `The item was not moved. The system Trash said: ${messageOf(failure)}`,
    );
  moveToVaultTrash(root, absolute);
};
