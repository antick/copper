import * as Dialog from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { gitStatusKey } from "@/features/git/use-vault-git";
import { diffRows } from "@/features/git/version-diff";
import { changeNote } from "@/features/note-views/queries";
import { copper } from "@/lib/copper";
import type { GitVersion } from "@/lib/copper/git";
import { fileStem } from "@/lib/paths";
import "./note-history.css";

const SHOW_EVENT = "copper:note-history";

export function showNoteHistory(path: string) {
  window.dispatchEvent(new CustomEvent<string>(SHOW_EVENT, { detail: path }));
}

const messageOf = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);
const DAY = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});
const TIME = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

function byDay(versions: readonly GitVersion[]) {
  const days: { day: string; versions: GitVersion[] }[] = [];
  for (const version of versions) {
    const day = DAY.format(new Date(version.date));
    const last = days.at(-1);
    if (last?.day === day) last.versions.push(version);
    else days.push({ day, versions: [version] });
  }
  return days;
}

/** Shows what a note said in earlier commits and can bring a version back. */
export function NoteHistoryDialog({ vaultId }: { vaultId: string }) {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    const show = (event: Event) =>
      setPath((event as CustomEvent<string>).detail);
    window.addEventListener(SHOW_EVENT, show);
    return () => window.removeEventListener(SHOW_EVENT, show);
  }, []);
  return (
    <Dialog.Root
      open={path !== null}
      onOpenChange={(open) => !open && setPath(null)}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="copper-git-review-overlay" />
        <Dialog.Content className="copper-history" aria-describedby={undefined}>
          {path ? (
            <NoteHistory
              key={path}
              vaultId={vaultId}
              path={path}
              onClose={() => setPath(null)}
            />
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function NoteHistory({
  vaultId,
  path,
  onClose,
}: {
  vaultId: string;
  path: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: gitStatusKey(vaultId),
    queryFn: () => copper.git.status(vaultId),
  });
  const ready = status.data?.kind === "git";
  const history = useQuery({
    queryKey: ["vault", vaultId, "git-history", path],
    queryFn: () => copper.git.history(vaultId, path),
    enabled: ready,
    // A push or an outside commit adds versions.
    staleTime: 0,
  });
  const versions = history.data ?? [];
  const [picked, setPicked] = useState<string>();
  const [mode, setMode] = useState<"changes" | "text">("changes");
  const [busy, setBusy] = useState(false);
  const version =
    versions.find((item) => item.commit === picked) ?? versions[0];
  const contents = useQuery({
    queryKey: ["vault", vaultId, "git-version", version?.commit, version?.path],
    queryFn: () => copper.git.version(vaultId, version as GitVersion),
    enabled: Boolean(version),
    // A commit never changes.
    staleTime: Number.POSITIVE_INFINITY,
  });
  const text = contents.data?.text ?? null;

  async function restore() {
    if (text === null || !version || busy) return;
    setBusy(true);
    let before: string | undefined;
    let restored: string | undefined;
    try {
      await changeNote(queryClient, vaultId, path, async () => {
        const [current, revision] = await copper.files.read(vaultId, path);
        const saved = await copper.files.save(
          vaultId,
          path,
          text,
          revision.hash,
        );
        before = current;
        restored = saved.hash;
        return [text, saved];
      });
      onClose();
      showNotice({
        text: `Restored the version from ${DAY.format(new Date(version.date))}.`,
        action: {
          label: "Undo",
          run: () => {
            const previous = before;
            if (previous === undefined) return;
            void changeNote(queryClient, vaultId, path, async () => [
              previous,
              await copper.files.save(vaultId, path, previous, restored),
            ]).catch((cause: unknown) =>
              showNotice({
                text: `Couldn’t undo the restore: ${messageOf(cause)}`,
              }),
            );
          },
        },
      });
    } catch (cause) {
      showNotice({ text: `Couldn’t restore the note: ${messageOf(cause)}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="copper-history-header">
        <Dialog.Title>Version history</Dialog.Title>
        <span>{fileStem(path)}</span>
        <IconButton label="Close version history" onClick={onClose}>
          <X size={16} strokeWidth={1.75} />
        </IconButton>
      </header>
      {!ready || versions.length === 0 ? (
        <div className="copper-history-empty" role="status">
          {status.isPending || (ready && history.isPending) ? (
            "Loading versions…"
          ) : status.isError || history.isError ? (
            `Couldn’t read the history: ${messageOf(status.error ?? history.error)}`
          ) : status.data?.kind === "untrusted" ? (
            <>
              <p>
                Copper reads versions from Git, which is off for this Vault.
              </p>
              <button
                type="button"
                className="copper-git-publish"
                onClick={() =>
                  void copper.git
                    .enable(vaultId)
                    .then(() =>
                      queryClient.invalidateQueries({
                        queryKey: gitStatusKey(vaultId),
                      }),
                    )
                    .catch((cause: unknown) =>
                      showNotice({
                        text: `Couldn’t enable Git: ${messageOf(cause)}`,
                      }),
                    )
                }
              >
                Enable Git…
              </button>
            </>
          ) : ready ? (
            "No versions yet. A version is saved each time you commit this note."
          ) : (
            "Versions come from Git, and this Vault is not a Git repository."
          )}
        </div>
      ) : (
        <div className="copper-history-body">
          <section aria-label="Selected version">
            <div className="copper-history-tools">
              <fieldset className="copper-view-switch" aria-label="Show">
                <button
                  type="button"
                  aria-pressed={mode === "changes"}
                  onClick={() => setMode("changes")}
                >
                  Changes
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "text"}
                  onClick={() => setMode("text")}
                >
                  This version
                </button>
              </fieldset>
              <button
                type="button"
                className="copper-git-publish"
                disabled={text === null || busy}
                onClick={() => void restore()}
              >
                Restore
              </button>
            </div>
            <div className="copper-history-text">
              {contents.isPending ? (
                <p className="copper-empty" role="status">
                  Loading version…
                </p>
              ) : contents.isError ? (
                <p className="copper-empty" role="alert">
                  Couldn’t read this version: {messageOf(contents.error)}
                </p>
              ) : mode === "text" ? (
                text === null ? (
                  <p className="copper-empty">
                    {contents.data?.unreadable
                      ? "Copper can’t show this version. It is too large or not UTF-8 text."
                      : "This version has no text. The note was deleted here."}
                  </p>
                ) : (
                  <pre>{text}</pre>
                )
              ) : (
                <VersionChanges diff={contents.data?.diff ?? null} />
              )}
            </div>
          </section>
          <nav aria-label="Versions">
            {byDay(versions).map(({ day, versions: items }) => (
              <div key={day}>
                <h3>{day}</h3>
                <ul>
                  {items.map((item) => (
                    <li key={item.commit}>
                      <button
                        type="button"
                        aria-current={item === version ? "true" : undefined}
                        onClick={() => setPicked(item.commit)}
                      >
                        <strong>{item.subject || "No message"}</strong>
                        <span>
                          {TIME.format(new Date(item.date))}
                          {item.added ? <ins>+{item.added}</ins> : null}
                          {item.removed ? <del>−{item.removed}</del> : null}
                          {item.from ? <em>Renamed</em> : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
      )}
    </>
  );
}

function VersionChanges({ diff }: { diff: string | null }) {
  if (diff === null)
    return (
      <p className="copper-empty">
        This change is too large to show. The full text is under This version.
      </p>
    );
  const rows = diffRows(diff);
  if (rows.length === 0)
    return <p className="copper-empty">Only the name of the note changed.</p>;
  return (
    <div className="copper-history-diff">
      {rows.map((row, index) =>
        row.kind === "gap" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows of one commit never move.
          <p key={index}>
            {row.lines} unchanged {row.lines === 1 ? "line" : "lines"}
          </p>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows of one commit never move.
          <div key={index} data-kind={row.kind}>
            <span aria-hidden="true">
              {row.kind === "add" ? "+" : row.kind === "del" ? "−" : ""}
            </span>
            {row.kind === "add" ? (
              <ins>{row.text}</ins>
            ) : row.kind === "del" ? (
              <del>{row.text}</del>
            ) : (
              <span>{row.text}</span>
            )}
          </div>
        ),
      )}
    </div>
  );
}
