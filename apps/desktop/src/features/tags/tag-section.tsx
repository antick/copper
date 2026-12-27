import * as ContextMenu from "@radix-ui/react-context-menu";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Hash, Pencil, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { showNotice } from "@/components/shell/notice";
import { useFileNameDialog } from "@/features/file-tree/file-name-dialog";
import { openVaultSearch, tagQuery } from "@/features/search/open-search";
import { useTags } from "@/features/tags/queries";
import { type TagNode, tagTree } from "@/features/tags/tag-tree";
import { copper } from "@/lib/copper";
import { flushOpenDocuments } from "@/lib/copper/events";
import { messageOf } from "@/lib/message-of";
import { leftLocked } from "../../../shared/locks";
import type { TagRename } from "../../../shared/tags";
import "./tags.css";

const OPEN_KEY = "copper:tags-open";
const storedOpen = () => {
  try {
    return localStorage.getItem(OPEN_KEY) === "true";
  } catch {
    return false;
  }
};
const notes = (count: number) => `${count} ${count === 1 ? "note" : "notes"}`;

/** The tags of the Vault in the sidebar. A click searches for one. */
export function TagSection({ vaultId }: { vaultId?: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(storedOpen);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const tags = useTags(vaultId);
  const tree = useMemo(() => tagTree(tags.data ?? []), [tags.data]);
  const { requestName, nameDialog } = useFileNameDialog();
  if (!vaultId || !tags.data?.length) return null;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });
    await queryClient.invalidateQueries({ queryKey: ["file", vaultId] });
    // The rules for AI can name the tag.
    await queryClient.invalidateQueries({ queryKey: ["assistant", "vault"] });
  }

  async function rename(from: string, to: string) {
    if (!vaultId) return;
    await flushOpenDocuments(vaultId);
    const result: TagRename = await copper.tags.rename(vaultId, from, to);
    await refresh();
    const { undo } = result;
    showNotice({
      text: `#${from} is now #${to} in ${notes(result.changed.length)}.${
        result.failed.length
          ? ` ${notes(result.failed.length)} could not be changed.`
          : ""
      }${result.locked?.length ? ` ${leftLocked(result.locked)}` : ""}`,
      ...(undo
        ? {
            action: {
              label: "Undo",
              run: () =>
                void flushOpenDocuments(vaultId)
                  .then(() => copper.tags.undoRename(vaultId, undo))
                  .then(refresh)
                  .catch((cause: unknown) =>
                    showNotice({
                      text: `Couldn’t undo the rename: ${messageOf(cause)}`,
                    }),
                  ),
            },
          }
        : {}),
    });
  }

  const askName = (tag: string) => {
    const count = tags.data
      .filter((item) =>
        `${item.tag.toLowerCase()}/`.startsWith(`${tag.toLowerCase()}/`),
      )
      .reduce((sum, item) => sum + item.count, 0);
    requestName({
      title: `Rename #${tag}`,
      label: "New name",
      description: `Changes the tag, and the tags below it, in up to ${notes(count)}.`,
      initialValue: tag,
      submitLabel: "Rename tag",
      onSubmit: (name) => rename(tag, name.trim().replace(/^#/, "")),
    });
  };

  const row = (node: TagNode, depth: number) => {
    const shut = closed.has(node.tag);
    return (
      <li key={node.tag}>
        <ContextMenu.Root>
          <ContextMenu.Trigger asChild>
            <div
              className="copper-tag-row"
              style={{ paddingInlineStart: 8 + depth * 14 }}
            >
              {node.children.length ? (
                <button
                  type="button"
                  className="copper-tag-toggle"
                  aria-label={`${shut ? "Expand" : "Collapse"} ${node.tag}`}
                  aria-expanded={!shut}
                  onClick={() =>
                    setClosed((current) => {
                      const next = new Set(current);
                      if (!next.delete(node.tag)) next.add(node.tag);
                      return next;
                    })
                  }
                >
                  <ChevronRight size={12} strokeWidth={1.75} />
                </button>
              ) : (
                <Hash size={12} strokeWidth={1.75} aria-hidden />
              )}
              <button
                type="button"
                className="copper-tag-name"
                title={`#${node.tag}`}
                onClick={() => openVaultSearch(tagQuery(node.tag))}
              >
                <span>{node.name}</span>
                {node.count ? (
                  <span className="copper-nav-count">{node.count}</span>
                ) : null}
              </button>
            </div>
          </ContextMenu.Trigger>
          <ContextMenu.Portal>
            <ContextMenu.Content className="copper-menu">
              <ContextMenu.Item
                className="copper-menu-item copper-menu-item-with-icon"
                onSelect={() => openVaultSearch(tagQuery(node.tag))}
              >
                <Search size={14} strokeWidth={1.75} /> Show notes
              </ContextMenu.Item>
              <ContextMenu.Item
                className="copper-menu-item copper-menu-item-with-icon"
                onSelect={() => askName(node.tag)}
              >
                <Pencil size={14} strokeWidth={1.75} /> Rename tag…
              </ContextMenu.Item>
            </ContextMenu.Content>
          </ContextMenu.Portal>
        </ContextMenu.Root>
        {node.children.length && !shut ? (
          <ul>{node.children.map((child) => row(child, depth + 1))}</ul>
        ) : null}
      </li>
    );
  };

  return (
    <section className="copper-tag-section" aria-label="Tags">
      <button
        type="button"
        className="copper-section-label copper-tag-heading"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          try {
            localStorage.setItem(OPEN_KEY, String(!open));
          } catch {
            // The section only forgets that it was open.
          }
        }}
      >
        Tags
        <ChevronRight size={12} strokeWidth={1.75} aria-hidden />
      </button>
      {open ? <ul>{tree.map((node) => row(node, 0))}</ul> : null}
      {nameDialog}
    </section>
  );
}
