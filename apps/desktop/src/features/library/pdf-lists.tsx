import { useMemo, useState } from "react";
import { useVaultImage } from "@/features/editor/use-vault-image";
import { ColorFilter, ColorMenu } from "./pdf-color-choice";
import { PDF_COLORS, type PdfColor } from "./pdf-colors";
import type { Chapter } from "./pdf-contents";
import type { PdfHighlight } from "./pdf-highlights";

function AreaPicture({ vaultId, quote }: { vaultId: string; quote: string }) {
  const file = /\]\(<?([^)>]+)>?\)/.exec(quote)?.[1];
  let path = file;
  try {
    path = file && decodeURIComponent(file);
  } catch {
    // A stray percent sign is part of the name.
  }
  const { url } = useVaultImage(vaultId, path);
  return url ? (
    <img className="copper-pdf-list-picture" src={url} alt="Saved area" />
  ) : (
    <span className="copper-pdf-list-quote">Saved area</span>
  );
}

export function ContentsList({
  chapters,
  current,
  onOpen,
}: {
  chapters: readonly Chapter[];
  current: number;
  onOpen: (chapter: Chapter) => void;
}) {
  return (
    <nav className="copper-pdf-list" aria-label="Contents">
      <ul>
        {chapters.map((item, index) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: titles repeat and the order is fixed
            key={index}
          >
            <button
              type="button"
              aria-current={index === current || undefined}
              disabled={item.page === null}
              style={{ paddingLeft: 8 + Math.min(item.level, 5) * 14 }}
              onClick={() => onOpen(item)}
            >
              <span className="copper-pdf-chapter">
                <span>{item.title}</span>
                <span className="copper-pdf-list-page">{item.page}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function HighlightsList({
  vaultId,
  highlights,
  missing,
  saving,
  onOpen,
  onColor,
}: {
  vaultId: string;
  highlights: readonly PdfHighlight[];
  /** Highlights whose text is no longer on their page. */
  missing: readonly PdfHighlight[];
  saving: boolean;
  onOpen: (highlight: PdfHighlight) => void;
  onColor: (highlight: PdfHighlight, color: PdfColor) => void;
}) {
  const [hidden, setHidden] = useState<ReadonlySet<PdfColor>>(new Set());
  const counts = useMemo(() => {
    const found = Object.fromEntries(
      PDF_COLORS.map((color) => [color, 0]),
    ) as Record<PdfColor, number>;
    for (const { color = "yellow" } of highlights) found[color] += 1;
    return found;
  }, [highlights]);
  const shown = highlights.filter(({ color = "yellow" }) => !hidden.has(color));
  return (
    <aside className="copper-pdf-list" aria-label="Highlights">
      {highlights.length === 0 ? (
        <p className="copper-empty">
          Select text in the PDF and choose Highlight, or draw a box with the
          area button.
        </p>
      ) : (
        <>
          <ColorFilter
            counts={counts}
            hidden={hidden}
            onToggle={(color) => {
              const next = new Set(hidden);
              if (!next.delete(color)) next.add(color);
              setHidden(next);
            }}
          />
          {shown.length ? (
            <ul>
              {shown.map((item, index) => (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: the same text can be saved twice
                  key={`${index}:${item.page}:${item.occurrence}:${item.quote}`}
                  className="copper-pdf-list-item"
                  data-color={item.color ?? "yellow"}
                >
                  <button type="button" onClick={() => onOpen(item)}>
                    {item.area ? (
                      <AreaPicture vaultId={vaultId} quote={item.quote} />
                    ) : (
                      <span className="copper-pdf-list-quote">
                        {item.quote}
                      </span>
                    )}
                    <span className="copper-pdf-list-page">
                      p. {item.page}
                      {missing.includes(item) ? " · not found on page" : ""}
                    </span>
                  </button>
                  <ColorMenu
                    color={item.color ?? "yellow"}
                    disabled={saving}
                    onChange={(color) => onColor(item, color)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="copper-empty">No highlights in these colors.</p>
          )}
        </>
      )}
    </aside>
  );
}
