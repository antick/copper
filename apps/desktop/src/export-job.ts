/** The hidden page that makes an export for the terminal. */
import { exportAs } from "@/features/export/note-export";
import { copperInvoke } from "@/lib/copper/invoke";
import { messageOf } from "@/lib/message-of";

async function run() {
  const job = window.copperDesktop?.exportJob;
  if (!job) return;
  const { vaultId, title, parts, ...choice } = job;
  let error: string | undefined;
  try {
    await exportAs(vaultId, title, parts, choice);
  } catch (cause) {
    error = messageOf(cause) || "Couldn’t export the notes";
  }
  await copperInvoke("finish_export", error ? { error } : {});
}
void run();
