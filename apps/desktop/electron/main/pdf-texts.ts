import { readWaitingPdfs } from "../native/index/pdf-index";
import { pdfTextReader } from "../native/index/pdf-text";

/** Lets the notes and the first screen go first. */
const DELAY_MS = 1_500;
/** Another process, such as the command line, was writing to the index. */
const BUSY_MS = 10_000;
/** The worker takes memory, so it ends when there is nothing to do. */
const IDLE_MS = 20_000;

interface Vault {
  dbPath: string;
  root: string;
}
let current: Vault | undefined;
let timer: NodeJS.Timeout | undefined;
let idle: NodeJS.Timeout | undefined;
let running: AbortController | undefined;
let again = false;
const reader = pdfTextReader();

function later(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void run(), ms);
  timer.unref?.();
}

async function run() {
  if (running) {
    again = true;
    return;
  }
  const vault = current;
  if (!vault) return;
  const own = new AbortController();
  running = own;
  again = false;
  clearTimeout(idle);
  let done = true;
  try {
    done = await readWaitingPdfs(vault.dbPath, vault.root, reader, own.signal);
  } catch (error) {
    console.error("Couldn’t read the text of PDFs:", error);
  }
  running = undefined;
  if (current && (again || current !== vault)) later(0);
  else if (current && !done) later(BUSY_MS);
  else {
    idle = setTimeout(reader.stop, IDLE_MS);
    idle.unref?.();
  }
}

/** Reads the PDFs that changed, some time after the index did. */
export function readPdfTexts(dbPath: string, root: string, delay = DELAY_MS) {
  if (current?.dbPath !== dbPath) {
    stopPdfTexts();
    current = { dbPath, root };
  }
  if (running) again = true;
  else later(delay);
}

/** Ends the work, for example when the Vault closes. */
export function stopPdfTexts(): void {
  current = undefined;
  clearTimeout(timer);
  running?.abort();
  reader.stop();
}
