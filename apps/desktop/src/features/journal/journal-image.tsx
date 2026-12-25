import { useEffect, useRef, useState } from "react";
import { loadVaultImage } from "@/features/editor/load-vault-image";
import { imageAlt } from "../../../shared/image-size";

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
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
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

  useEffect(() => {
    if (!vaultId || !local || !near) return;
    let live = true;
    let loaded: string | undefined;
    let path = target;
    try {
      path = decodeURIComponent(target);
    } catch {
      // A stray percent sign is part of the name.
    }
    setFailed(false);
    loadVaultImage(vaultId, path).then(
      (image) => {
        if (!live) return URL.revokeObjectURL(image.url);
        loaded = image.url;
        setUrl(image.url);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      setUrl(undefined);
      if (loaded) URL.revokeObjectURL(loaded);
    };
  }, [vaultId, local, near, target]);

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
