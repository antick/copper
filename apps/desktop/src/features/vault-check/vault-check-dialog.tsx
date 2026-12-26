import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { SettingsButton } from "@/features/settings/settings-controls";
import { SettingsDialog } from "@/features/settings/settings-dialog";
import {
  useSaveSettings,
  useSettings,
} from "@/features/settings/settings-provider";
import { openGettingStarted } from "@/features/welcome/getting-started";
import { requestApp, useAppRequest } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import "./vault-check.css";

const greeted = (vaultId: string) => `copper:greeted:${vaultId}`;

/** Offers help once in a Vault that is empty or comes from another app. */
export function VaultGreeting({
  vaultId,
  notes,
}: {
  vaultId: string;
  /** Number of notes, when it is known. */
  notes: number | undefined;
}) {
  useEffect(() => {
    if (notes === undefined || localStorage.getItem(greeted(vaultId))) return;
    localStorage.setItem(greeted(vaultId), "yes");
    if (!notes) {
      showNotice({
        text: "This Vault has no notes yet.",
        action: {
          label: "Show me around",
          run: () => void openGettingStarted(vaultId),
        },
      });
      return;
    }
    void copper.vaults.hasOtherSettings(vaultId).then(
      (found) =>
        found &&
        showNotice({
          text: "This Vault has settings from another notes app.",
          action: {
            label: "Check Vault",
            run: () => requestApp("check-vault", {}),
          },
        }),
      () => undefined,
    );
  }, [vaultId, notes]);
  return null;
}

export function VaultCheckHost({
  vaultId,
  favorites,
  onFavorites,
}: {
  vaultId: string;
  favorites: readonly string[];
  onFavorites: (paths: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  useAppRequest("check-vault", () => setOpen(true));
  return open ? (
    <VaultCheckDialog
      vaultId={vaultId}
      favorites={favorites}
      onFavorites={onFavorites}
      onClose={() => setOpen(false)}
    />
  ) : null;
}

/** Shows what works in a Vault and brings over settings that are chosen. */
export function VaultCheckDialog({
  vaultId,
  favorites,
  onFavorites,
  onClose,
}: {
  vaultId: string;
  favorites: readonly string[];
  onFavorites: (paths: string[]) => void;
  onClose: () => void;
}) {
  const settings = useSettings();
  const save = useSaveSettings();
  const report = useQuery({
    queryKey: ["vault", vaultId, "check"],
    queryFn: () => copper.vaults.check(vaultId),
    gcTime: 0,
  });
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const { data } = report;
  const offered = (data?.settings ?? []).filter(
    ({ name, value }) => settings[name] !== value,
  );
  const pins = (data?.favorites ?? []).filter(
    (path) => !favorites.includes(path),
  );
  const rows = [
    ...offered.map(({ name, label, shown }) => ({ id: name, label, shown })),
    ...(pins.length
      ? [
          {
            id: "favorites",
            label: "Bookmarks as favorites",
            shown: `${pins.length} ${pins.length === 1 ? "note" : "notes"}`,
          },
        ]
      : []),
  ];
  const chosen = rows.filter(({ id }) => !left.has(id));
  function bring() {
    const values = Object.fromEntries(
      offered
        .filter(({ name }) => !left.has(name))
        .map(({ name, value }) => [name, value]),
    );
    if (Object.keys(values).length) save.mutate({ ...settings, ...values });
    if (pins.length && !left.has("favorites")) onFavorites(pins);
    showNotice({ text: `Brought over ${chosen.length} of ${rows.length}.` });
    onClose();
  }
  return (
    <SettingsDialog
      open
      title="Vault check"
      description="Shows what Copper found in this Vault. The check changes no file."
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {report.isPending ? (
        <p role="status">Looking at the files…</p>
      ) : report.error ? (
        <p role="alert">{messageOf(report.error)}</p>
      ) : data ? (
        <div className="copper-vault-check">
          <p>
            {data.notes.toLocaleString()} {data.notes === 1 ? "note" : "notes"}{" "}
            and {data.others.toLocaleString()} other files.
            {data.findings.length ? "" : " Everything works in Copper."}
          </p>
          {data.findings.map(({ label, count, paths }) => (
            <details key={label}>
              <summary>
                {label} <span>{count.toLocaleString()}</span>
              </summary>
              <ul>
                {paths.map((path) => (
                  <li key={path}>
                    <button
                      type="button"
                      onClick={() => {
                        requestApp("open-note", { path });
                        onClose();
                      }}
                    >
                      {path}
                    </button>
                  </li>
                ))}
                {count > paths.length ? (
                  <li>and {(count - paths.length).toLocaleString()} more</li>
                ) : null}
              </ul>
            </details>
          ))}
          {rows.length ? (
            <fieldset>
              <legend>Bring over from the other app</legend>
              {rows.map(({ id, label, shown }) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={!left.has(id)}
                    onChange={() => {
                      const next = new Set(left);
                      if (!next.delete(id)) next.add(id);
                      setLeft(next);
                    }}
                  />
                  {label}
                  <span>{shown}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
        </div>
      ) : null}
      <div className="copper-file-name-form">
        <footer>
          <button
            type="button"
            className="copper-text-button"
            onClick={onClose}
          >
            Close
          </button>
          {rows.length ? (
            <SettingsButton disabled={!chosen.length} onClick={bring}>
              Bring over
            </SettingsButton>
          ) : null}
        </footer>
      </div>
    </SettingsDialog>
  );
}
