/** Asks a board to show a card. It waits until the board is open. */
export const BOARD_ITEM_EVENT = "copper:board-item";

const pending = new Map<string, string>();
const keyFor = (vaultId: string, path: string) =>
  JSON.stringify([vaultId, path]);

export function requestBoardItem(vaultId: string, path: string, id: string) {
  pending.set(keyFor(vaultId, path), id);
  window.dispatchEvent(new Event(BOARD_ITEM_EVENT));
}

export function takeBoardItem(vaultId: string, path: string) {
  const key = keyFor(vaultId, path);
  const id = pending.get(key);
  pending.delete(key);
  return id;
}
