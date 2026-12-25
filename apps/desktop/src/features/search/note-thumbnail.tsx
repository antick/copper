import { useEffect, useRef, useState } from "react";
import { useVaultImage } from "@/features/editor/use-vault-image";

/** The first image of a note. It loads when its row comes into view. */
export function NoteThumbnail({
  vaultId,
  path,
}: {
  vaultId: string;
  path: string;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!host.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setSeen(true);
        observer.disconnect();
      },
      { rootMargin: "120px" },
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const { url, failed } = useVaultImage(vaultId, seen ? path : undefined);
  // The file can be gone since the note was read.
  if (failed) return null;
  return (
    <span ref={host} className="copper-note-thumbnail">
      {url ? <img src={url} alt="" decoding="async" /> : null}
    </span>
  );
}
