/** The hidden page that makes an export for the terminal. */
import { exportAs } from "@/features/export/note-export";
import { copperInvoke } from "@/lib/copper/invoke";
import { messageOf } from "@/lib/message-of";
import type { ExportJob } from "../shared/export-job";

async function run() {
  let error: string | undefined;
  try {
    const { vaultId, title, parts, ...choice } =
      await copperInvoke<ExportJob>("export_job");
    await exportAs(vaultId, title, parts, choice);
  } catch (cause) {
    error = messageOf(cause) || "Couldn’t export the notes";
  }
  await copperInvoke("finish_export", error ? { error } : {});
}
void run();
