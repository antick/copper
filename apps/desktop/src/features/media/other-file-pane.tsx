import { useQuery } from "@tanstack/react-query";
import { File } from "lucide-react";
import { useState } from "react";
import { SettingsButton } from "@/features/settings/settings-controls";
import { copper } from "@/lib/copper";
import { formatRelativeTime } from "@/lib/format-time";
import { messageOf } from "@/lib/message-of";
import { fileName } from "@/lib/paths";
import { fileExtension } from "../../../shared/file-kinds";
import { fileSize } from "../../../shared/file-size";
import "./media.css";

/** A file that Copper lists but can't show. */
export function OtherFilePane({
  vaultId,
  path,
}: {
  vaultId: string;
  path: string;
}) {
  const facts = useQuery({
    queryKey: ["file", vaultId, path, "facts"],
    queryFn: () => copper.files.facts(vaultId, path),
  });
  const [problem, setProblem] = useState("");
  const run = (work: Promise<void>) =>
    void work.then(
      () => setProblem(""),
      (cause: unknown) => setProblem(messageOf(cause)),
    );
  return (
    <div className="copper-other-file">
      <File size={30} strokeWidth={1.25} aria-hidden="true" />
      <strong>{fileName(path)}</strong>
      <span>
        {[
          fileExtension(path) && `${fileExtension(path).toUpperCase()} file`,
          facts.data && fileSize(facts.data.size),
          facts.data &&
            `changed ${formatRelativeTime(facts.data.mtimeMs * 1_000_000)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
      <span>Copper can’t show this file.</span>
      <div>
        <SettingsButton
          onClick={() => run(copper.files.openInApp(vaultId, path))}
        >
          Open in another app
        </SettingsButton>
        <SettingsButton
          onClick={() => run(copper.files.showInFolder(vaultId, path))}
        >
          Show in its folder
        </SettingsButton>
      </div>
      {problem ? <p role="alert">{problem}</p> : null}
    </div>
  );
}
