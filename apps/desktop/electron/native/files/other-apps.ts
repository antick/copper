import fs from "node:fs";
import { fileExtension, kindOfName } from "../../../shared/file-kinds";
import { resolveInVault } from "../path";

const names = (list: string) => new Set(list.split(" "));
/** Files that a system runs or installs instead of showing. */
const PROGRAMS = names(
  "app appimage appinstaller application appref-ms appx appxbundle bat chm cmd com command cpl desktop diagcab exe fileloc gadget hta inetloc inf jar jnlp js jse library-ms lnk mpkg msc msi msix msixbundle msp pif pkg ps1 psm1 py pyw pyz pyzw reg scf scr sct search-ms settingcontent-ms sh terminal tool url vb vbe vbs webloc wsc wsf wsh xll",
);
/** Files of other apps. On some drives every file is marked as a program. */
const DOCUMENTS = names(
  "7z ai doc docm docx dot dotx eps epub gz heic indd key mobi numbers odg odp ods odt pages potx ppt pptm pptx ps psd rar rtf sketch tar tex tif tiff vsdx xls xlsb xlsm xlsx zip",
);

/** Whether opening the file with the system could run it as a program. */
export function runsAsProgram(
  absolute: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const target = fs.realpathSync(absolute);
  const metadata = fs.statSync(target);
  return (
    !metadata.isFile() ||
    PROGRAMS.has(fileExtension(target)) ||
    (platform !== "win32" &&
      (metadata.mode & 0o111) !== 0 &&
      // A system can run a script without a first line too.
      (!(kindOfName(target) || DOCUMENTS.has(fileExtension(target))) ||
        /^#!|^\x7fELF|^[\xca\xce\xcf\xfe]/.test(firstBytes(target))))
  );
}

function firstBytes(file: string): string {
  const handle = fs.openSync(file, "r");
  try {
    const bytes = Buffer.alloc(4);
    fs.readSync(handle, bytes, 0, 4, 0);
    return bytes.toString("latin1");
  } finally {
    fs.closeSync(handle);
  }
}

export interface FileFacts {
  size: number;
  mtimeMs: number;
  /** Where the file is on this computer. */
  absolute: string;
}

export function fileFacts(root: string, relative: string): FileFacts {
  const absolute = resolveInVault(root, relative);
  const { size, mtimeMs } = fs.statSync(absolute);
  return { size, mtimeMs, absolute };
}
