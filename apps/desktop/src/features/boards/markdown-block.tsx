import { type MouseEvent, useEffect, useRef } from "react";
import { resolveVaultPath } from "@/features/library/pdf-highlights";
import {
  pdfPageLink,
  requestPdfPage,
} from "@/features/library/pdf-page-requests";
import { renderDocument } from "@/reader/render";

/**
 * Markdown rendered with the reading-mode renderer (sanitized HTML). Its
 * relative links open from `path`, the file the text is in or belongs to.
 */
export function MarkdownBlock({
  source,
  className,
  vaultId,
  path,
  onOpenPath,
}: {
  source: string;
  className?: string;
  vaultId: string;
  path: string;
  onOpenPath: (path: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    try {
      const { fragment } = renderDocument(source);
      // A picture of the board copies the markup, not the state.
      for (const box of fragment.querySelectorAll("input"))
        box.toggleAttribute("checked", box.checked);
      element.replaceChildren(fragment);
    } catch {
      element.textContent = source;
    }
  }, [source]);

  function openLink(event: MouseEvent) {
    const link = (event.target as Element).closest("a[href]");
    const href = link?.getAttribute("href") ?? "";
    // The preload script opens web links in the browser.
    if (!link || /^[a-z][a-z\d+.-]*:/i.test(href)) return;
    // The app keeps its own page after the "#", so a footnote or heading link
    // that is followed would leave the Vault.
    event.preventDefault();
    const target = href.split("#")[0] ?? "";
    if (!target) return;
    let decoded = target;
    try {
      decoded = decodeURIComponent(target);
    } catch {
      // Not encoded, such as a name with a percent sign.
    }
    const folder = path.split("/").slice(0, -1).join("/");
    const file = resolveVaultPath(folder, decoded);
    if (!file) return;
    const page = pdfPageLink(href);
    if (page) requestPdfPage({ vaultId, path: file, page: page.page });
    onOpenPath(file);
  }

  // The links inside are what is clicked and focused, not this element.
  return <div ref={host} className={className} onClick={openLink} />;
}
