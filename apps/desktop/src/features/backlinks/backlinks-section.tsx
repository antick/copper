import { useQuery } from "@tanstack/react-query";
import { FilePlus2, FileText } from "lucide-react";
import type { ReactNode } from "react";
import { MentionsSection } from "@/features/backlinks/mentions-section";
import { fileKeys } from "@/features/editor/file-keys";
import { useVaultTree } from "@/features/file-tree/queries";
import { collectSupportedFilePaths } from "@/features/file-tree/types";
import { useNoteList } from "@/features/search/queries";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import { extractWikiLinks } from "@/lib/pills";
import { kindOfName } from "../../../shared/file-kinds";
import { findVaultFile } from "../../../shared/find-vault-file";
import { BacklinkButton } from "./backlink-button";

export function BacklinksSection({
  vaultId,
  path,
  onOpen,
}: {
  vaultId?: string;
  path?: string;
  onOpen?: (path: string) => void;
}) {
  const notes = useNoteList(vaultId, "all", "");
  const tree = useVaultTree(vaultId);
  const properties = useQuery({
    queryKey:
      vaultId && path
        ? fileKeys.properties(vaultId, path)
        : ["file", "none", "properties"],
    queryFn: () => copper.properties.read(vaultId ?? "", path ?? ""),
    enabled: Boolean(vaultId && path),
  });
  const backlinks = useQuery({
    queryKey:
      vaultId && path
        ? fileKeys.backlinks(vaultId, path)
        : ["file", "none", "backlinks"],
    queryFn: () => copper.backlinks.list(vaultId ?? "", path ?? ""),
    enabled: Boolean(vaultId && path),
  });

  const folder = path?.includes("/")
    ? path.slice(0, path.lastIndexOf("/"))
    : "";
  const outgoing = extractWikiLinks(properties.data?.body ?? "").map((name) => {
    const match = (notes.data ?? []).find(
      (note) =>
        note.title.toLowerCase() === name.toLowerCase() ||
        note.path.toLowerCase().endsWith(`/${name.toLowerCase()}.md`) ||
        note.path.toLowerCase() === `${name.toLowerCase()}.md`,
    );
    if ((kindOfName(name) ?? "markdown") !== "markdown") {
      const file = findVaultFile(
        collectSupportedFilePaths(tree.data),
        path ?? "",
        name,
      );
      // Without such a file it can be a note with a name such as "Node.js".
      if (file || !match) return { name, path: file, file: true };
    }
    return { name, path: match?.path };
  });

  return (
    <section className="copper-backlinks" aria-label="Backlinks">
      <RelationGroup title="Location">
        {folder ? (
          <span
            className="copper-pill copper-location-pill"
            style={{
              background: "var(--pill-purple-bg)",
              color: "var(--pill-purple-fg)",
            }}
          >
            {folder}
          </span>
        ) : (
          <p className="copper-empty">Vault root</p>
        )}
      </RelationGroup>
      <RelationGroup title="Has Notes">
        {outgoing.length > 0 ? (
          outgoing.map((link) =>
            link.path ? (
              <button
                key={link.name}
                type="button"
                onClick={() => onOpen?.(link.path as string)}
              >
                <FileText size={12} strokeWidth={1.75} />
                {link.name}
              </button>
            ) : "file" in link ? (
              <p key={link.name} className="copper-empty">
                {link.name} is not in this Vault.
              </p>
            ) : (
              <button
                key={link.name}
                type="button"
                className="copper-unresolved-link"
                aria-label={`Create note ${link.name}`}
                title="There is no such note yet. Click to create it."
                onClick={() => requestApp("new-note", { title: link.name })}
              >
                <FilePlus2 size={12} strokeWidth={1.75} />
                {link.name}
              </button>
            ),
          )
        ) : (
          <p className="copper-empty">No outgoing links.</p>
        )}
      </RelationGroup>
      <RelationGroup title="Related to">
        {backlinks.data && backlinks.data.length > 0 ? (
          backlinks.data.map((link) => (
            <BacklinkButton
              key={JSON.stringify(link)}
              vaultId={vaultId}
              link={link}
              onOpen={onOpen}
            />
          ))
        ) : (
          <p className="copper-empty">No backlinks yet.</p>
        )}
      </RelationGroup>
      <MentionsSection vaultId={vaultId} path={path} onOpen={onOpen} />
    </section>
  );
}

function RelationGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <div className="copper-section-label">{title}</div>
      <div className="copper-relation-list">{children}</div>
    </>
  );
}
