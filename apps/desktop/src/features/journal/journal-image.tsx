import { useEffect, useRef, useState } from "react";
import { useVaultImage } from "@/features/editor/use-vault-image";
import { imageAlt } from "../../../shared/image-size";

function decoded(target: string) {
  try {
    return decodeURIComponent(target);
  } catch {
    // A stray percent sign is part of the name.
    return target;
  }
}

/** Shows a Vault image in an entry. Other addresses stay as their text. */
export function JournalImage({
  vaultId,
  target,
  text,
}: {
  vaultId?: string;
  target: string;
  text: string;
}) {
  const { alt, width } = imageAlt(text);
  const [near, setNear] = useState(false);
  const place = useRef<HTMLSpanElement>(null);
  const local =
    Boolean(vaultId) && !/^(?:[a-z][a-z\d+.-]*:|[\\/#])/i.test(target);

  // A long timeline only reads the images that come near the screen.
  useEffect(() => {
    const element = place.current;
    if (!local || !element) return;
    if (typeof IntersectionObserver === "undefined") return setNear(true);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "600px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [local]);

  const { url, failed } = useVaultImage(
    vaultId ?? "",
    local && near ? decoded(target) : undefined,
  );

  if (!local) return <span>{alt}</span>;
  return (
    <span ref={place} className="copper-journal-image">
      {url ? (
        <img src={url} alt={alt} style={width ? { width } : undefined} />
      ) : failed ? (
        <span>{alt || "Image unavailable"}</span>
      ) : null}
    </span>
  );
}
