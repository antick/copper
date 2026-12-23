import { useEffect, useRef } from "react";
import { renderDocument } from "@/reader/render";

/** Markdown rendered with the reading-mode renderer (sanitized HTML). */
export function MarkdownBlock({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    try {
      element.replaceChildren(renderDocument(source).fragment);
    } catch {
      element.textContent = source;
    }
  }, [source]);
  return <div ref={host} className={className} />;
}
