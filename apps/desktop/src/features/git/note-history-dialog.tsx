import * as Dialog from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { gitStatusKey } from "@/features/git/use-vault-git";
import { type DiffRow, diffRows } from "@/features/git/version-diff";
import { changeNote } from "@/features/note-views/queries";
import { copper } from "@/lib/copper";
import type { GitVersion } from "@/lib/copper/git";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import { lineChanges, nearChanges } from "../../../shared/line-diff";
import type { NoteVersion } from "../../../shared/note-version";
import "./note-history.css";

const SHOW_EVENT = "copper:note-history";

export function showNoteHistory(path: string) {
  window.dispatchEvent(new CustomEvent<string>(SHOW_EVENT, { detail: path }));
}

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

/** A version from either place, as the list shows it. */
interface Version {
  key: string;
  date: string | number;
  name: string;
  git?: GitVersion;
  local?: NoteVersion;
}

const LOCAL_NAMES: Record<NoteVersion["reason"], string> = {
  edit: "Before a change",
  encoding: "Before the conversion to UTF-8",
  agent: "Before a change by another app",
};

function byDay(versions: readonly Version[]) {
  const days: { day: string; versions: Version[] }[] = [];
  for (const version of versions) {
    const day = DAY.format(new Date(version.date));
    const last = days.at(-1);
    if (last?.day === day) last.versions.push(version);
    else days.push({ day, versions: [version] });
  }
  return days;
}

/**
 * Shows what a note said earlier and can bring a version back. Versions come
 * from Copper, which keeps them on this computer, and from Git.
 */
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
  const local = useQuery({
    queryKey: ["vault", vaultId, "versions", path],
    queryFn: () => copper.files.versions(vaultId, path),
    staleTime: 0,
  });
  const [chosen, setSource] = useState<"local" | "git">();
  const source = chosen ?? (local.data?.length === 0 ? "git" : "local");
  const versions: Version[] =
    source === "git"
      ? (history.data ?? []).map((git) => ({
          key: git.commit,
          date: git.date,
          name: git.subject || "No message",
          git,
        }))
      : (local.data ?? []).map((item) => ({
          key: String(item.id),
          date: item.saved,
          name: LOCAL_NAMES[item.reason],
          local: item,
        }));
  const [picked, setPicked] = useState<string>();
  const [mode, setMode] = useState<"changes" | "text">("changes");
  const [busy, setBusy] = useState(false);
  const version = versions.find((item) => item.key === picked) ?? versions[0];
  const contents = useQuery({
    queryKey: ["vault", vaultId, "version", source, path, version?.key],
    queryFn: async (): Promise<{
      text: string | null;
      unreadable?: boolean;
      rows: DiffRow[] | null;
    }> => {
      if (version?.git) {
        const { diff, ...rest } = await copper.git.version(
          vaultId,
          version.git,
        );
        return { ...rest, rows: diff === null ? null : diffRows(diff) };
      }
      const id = version?.local?.id ?? 0;
      const [text, [now]] = await Promise.all([
        copper.files.versionText(vaultId, path, id),
        copper.files.read(vaultId, path),
      ]);
      const changes = lineChanges(text, now);
      return {
        text,
        rows: changes.every(({ kind }) => kind === "same")
          ? []
          : nearChanges(changes),
      };
    },
    enabled: Boolean(version),
    // A commit never changes. A kept version is compared with the note now.
    staleTime: source === "git" ? Number.POSITIVE_INFINITY : 0,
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
        {ready || local.data?.length ? (
          <fieldset className="copper-view-switch" aria-label="Versions from">
            <button
              type="button"
              aria-pressed={source === "local"}
              onClick={() => setSource("local")}
            >
              This computer
            </button>
            <button
              type="button"
              aria-pressed={source === "git"}
              onClick={() => setSource("git")}
            >
              Git
            </button>
          </fieldset>
        ) : null}
        <IconButton label="Close version history" onClick={onClose}>
          <X size={16} strokeWidth={1.75} />
        </IconButton>
      </header>
      {versions.length === 0 ? (
        <div className="copper-history-empty" role="status">
          {local.isPending ||
          (source === "git" &&
            (status.isPending || (ready && history.isPending))) ? (
            "Loading versions…"
          ) : source === "local" ? (
            local.isError ? (
              `Couldn’t read the versions: ${messageOf(local.error)}`
            ) : (
              "No versions yet. Copper keeps one when you start to change this note."
            )
          ) : status.isError || history.isError ? (
            `Couldn’t read the history: ${messageOf(status.error ?? history.error)}`
          ) : status.data?.kind === "untrusted" ? (
            <>
              <p>
                Copper keeps a version when you start to change this note. It
                can also read versions from Git, which is off for this Vault.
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
            "No versions yet. Copper keeps one when you start to change this note."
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
                <VersionChanges
                  rows={contents.data?.rows ?? null}
                  since={source === "local"}
                />
              )}
            </div>
          </section>
          <nav aria-label="Versions">
            {byDay(versions).map(({ day, versions: items }) => (
              <div key={day}>
                <h3>{day}</h3>
                <ul>
                  {items.map((item) => (
                    <li key={item.key}>
                      <button
                        type="button"
                        aria-current={item === version ? "true" : undefined}
                        onClick={() => setPicked(item.key)}
                      >
                        <strong>{item.name}</strong>
                        <span>
                          {TIME.format(new Date(item.date))}
                          {item.git?.added ? (
                            <ins>+{item.git.added}</ins>
                          ) : null}
                          {item.git?.removed ? (
                            <del>−{item.git.removed}</del>
                          ) : null}
                          {item.git?.from ? <em>Renamed</em> : null}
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

function VersionChanges({
  rows,
  since,
}: {
  rows: DiffRow[] | null;
  since: boolean;
}) {
  if (rows === null)
    return (
      <p className="copper-empty">
        This change is too large to show. The full text is under This version.
      </p>
    );
  if (rows.length === 0)
    return (
      <p className="copper-empty">
        {since
          ? "The note says the same now."
          : "Only the name of the note changed."}
      </p>
    );
  return (
    <div className="copper-history-diff">
      {since ? <p>What changed since then</p> : null}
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
