import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { fileKeys } from "@/features/editor/file-keys";
import { vaultKeys } from "@/features/vault/queries";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { leftLocked } from "../../../shared/locks";

/** Notes that name the open note without linking to it. */
export function MentionsSection({
  vaultId,
  path,
  onOpen,
}: {
  vaultId?: string;
  path?: string;
  onOpen?: (path: string) => void;
}) {
  const queryClient = useQueryClient();
  const [linking, setLinking] = useState(false);
  const mentions = useQuery({
    // Listed with the notes, so any changed note refreshes it.
    queryKey: [...vaultKeys.notes(vaultId ?? "", ":mentions"), path],
    queryFn: () => copper.backlinks.mentions(vaultId ?? "", path ?? ""),
    enabled: Boolean(vaultId && path),
  });
  const found = mentions.data ?? [];
  if (!vaultId || !path || found.length === 0) return null;

  async function link(sources: string[]) {
    if (!vaultId || !path) return;
    if (
      sources.length > 1 &&
      !window.confirm(`Link this note in ${sources.length} other notes?`)
    )
      return;
    setLinking(true);
    try {
      await flushOpenDocuments(vaultId);
      const {
        linked,
        failed,
        locked = [],
      } = await copper.backlinks.linkMentions(vaultId, path, sources);
      await Promise.all([
        ...linked.map((source) =>
          queryClient.invalidateQueries({
            queryKey: fileKeys.detail(vaultId, source),
          }),
        ),
        ...linked.map((source) =>
          queryClient.invalidateQueries({
            queryKey: fileKeys.properties(vaultId, source),
          }),
        ),
        queryClient.invalidateQueries({
          queryKey: fileKeys.backlinks(vaultId, path),
        }),
        queryClient.invalidateQueries({
          queryKey: ["vault", vaultId, "notes"],
        }),
      ]);
      const count = (notes: number) =>
        `${notes} ${notes === 1 ? "note" : "notes"}`;
      showNotice({
        text: `Linked in ${count(linked.length)}.${failed ? ` Couldn’t change ${count(failed)}.` : ""}${locked.length ? ` ${leftLocked(locked)}` : ""}`,
      });
    } catch (cause) {
      showNotice({
        text: `Couldn’t add the links: ${cause instanceof Error ? cause.message : String(cause)}`,
      });
    } finally {
      setLinking(false);
    }
  }

  return (
    <>
      <div className="copper-section-heading">
        <div className="copper-section-label">Unlinked mentions</div>
        {found.length > 1 ? (
          <button
            type="button"
            className="copper-text-button copper-mention-all"
            disabled={linking}
            onClick={() => void link(found.map((mention) => mention.path))}
          >
            Link all
          </button>
        ) : null}
      </div>
      <ul className="copper-mentions">
        {found.map(({ path: source, title, snippet }) => (
          <li key={source}>
            <button
              type="button"
              className="copper-mention-open"
              onClick={() => onOpen?.(source)}
            >
              <strong>{title}</strong>
              <span>
                {snippet.before}
                <mark>{snippet.match}</mark>
                {snippet.after}
              </span>
            </button>
            <button
              type="button"
              className="copper-text-button"
              aria-label={`Link in ${title}`}
              disabled={linking}
              onClick={() => void link([source])}
            >
              Link
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
