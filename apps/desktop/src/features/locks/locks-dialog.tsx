import { useState } from "react";
import { useChangeLock, useLocks, useLocksError } from "@/features/locks/locks";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import { useAppRequest } from "@/lib/app-requests";
import { messageOf } from "@/lib/message-of";
import "./locks.css";

/** Every lock of the Vault, also of files that are gone meanwhile. */
export function LocksDialog({ vaultId }: { vaultId: string }) {
  const [open, setOpen] = useState(false);
  const locks = useLocks(vaultId);
  const error = useLocksError(vaultId);
  const change = useChangeLock(vaultId);
  useAppRequest("show-locks", () => setOpen(true));
  if (!open) return null;
  return (
    <SettingsDialog
      open
      title="Locked files and folders"
      description="Copper does not change, move or delete these. Other programs still can."
      onOpenChange={setOpen}
    >
      {error ? (
        <p role="alert" className="copper-locks-empty">
          {messageOf(error)}
        </p>
      ) : locks.length ? (
        <ul className="copper-locks">
          {locks.map((path) => (
            <li key={path}>
              <span>{path}</span>
              <button
                type="button"
                className="copper-text-button"
                aria-label={`Unlock ${path}`}
                onClick={() => void change(path, false)}
              >
                Unlock
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="copper-locks-empty">
          Nothing is locked. Choose Lock in the menu of a file or folder.
        </p>
      )}
    </SettingsDialog>
  );
}
