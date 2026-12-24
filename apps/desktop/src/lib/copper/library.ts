import { copperInvoke } from "@/lib/copper/invoke";

export interface LibraryItem {
  pdfPath: string;
  notePath: string;
}

/** Picks a PDF in a native dialog and copies it into the library folder. */
export function addPdf(
  vaultId: string,
  libraryFolder: string,
): Promise<LibraryItem | null> {
  return copperInvoke<LibraryItem | null>("add_pdf_to_library", {
    vaultId,
    libraryFolder,
  });
}

/** A Vault PDF's companion note, written beside it when there is none. */
export function createNote(
  vaultId: string,
  path: string,
): Promise<LibraryItem> {
  return copperInvoke<LibraryItem>("create_library_note", { vaultId, path });
}

export function findNote(
  vaultId: string,
  path: string,
): Promise<string | null> {
  return copperInvoke<string | null>("find_library_note", { vaultId, path });
}

/** Opens a Vault PDF in the operating system's default viewer. */
export function openExternally(vaultId: string, path: string): Promise<void> {
  return copperInvoke<void>("open_pdf_externally", { vaultId, path });
}
