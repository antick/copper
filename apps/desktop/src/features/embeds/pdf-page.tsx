import type { PDFDocumentProxy } from "pdfjs-dist";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState } from "react";
import { useNearView } from "@/features/embeds/file-embed";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";

/** One page of a PDF, with buttons to go through the rest. */
export default function PdfPage({
  vaultId,
  path,
  page: first,
}: {
  vaultId: string;
  path: string;
  page: number;
}) {
  const { host, near } = useNearView<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(first);
  const [error, setError] = useState("");
  useEffect(() => setPage(first), [first]);

  useEffect(() => {
    if (!near) return;
    let live = true;
    let task: ReturnType<typeof pdfjs.getDocument> | undefined;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    copper.files
      .readBinary(vaultId, path)
      .then((data) => {
        if (!live) return;
        task = pdfjs.getDocument({
          data,
          useWasm: false,
          useWorkerFetch: false,
          useSystemFonts: true,
          enableXfa: false,
        });
        return task.promise.then((opened) => {
          if (live) setPdf(opened);
        });
      })
      .catch((cause: unknown) => {
        if (live) setError(messageOf(cause));
      });
    return () => {
      live = false;
      setPdf(undefined);
      void task?.destroy();
    };
  }, [near, vaultId, path]);

  const shown = pdf ? Math.min(Math.max(1, page), pdf.numPages) : page;
  useEffect(() => {
    const target = canvas.current;
    if (!pdf || !target) return;
    let stop = () => undefined as undefined;
    let live = true;
    void pdf
      .getPage(shown)
      .then((sheet) => {
        if (!live) return;
        const width = host.current?.clientWidth || 640;
        const scale = width / sheet.getViewport({ scale: 1 }).width;
        const viewport = sheet.getViewport({
          scale: scale * Math.min(2, window.devicePixelRatio || 1),
        });
        target.width = viewport.width;
        target.height = viewport.height;
        const drawing = sheet.render({ canvas: target, viewport });
        stop = () => {
          drawing.cancel();
          return undefined;
        };
        return drawing.promise;
      })
      .catch((cause: unknown) => {
        if (live) setError(messageOf(cause));
      });
    return () => {
      live = false;
      stop();
    };
  }, [pdf, shown, host]);

  return (
    <div ref={host} className="copper-embed-pdf">
      {error ? (
        <p className="note-embed-message">{error}</p>
      ) : (
        <canvas ref={canvas} aria-label={`Page ${shown}`} role="img" />
      )}
      {pdf && pdf.numPages > 1 ? (
        <div className="copper-embed-pages">
          <button
            type="button"
            aria-label="Previous page"
            disabled={shown <= 1}
            onClick={() => setPage(shown - 1)}
          >
            ‹
          </button>
          <span role="status">
            {shown} / {pdf.numPages}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={shown >= pdf.numPages}
            onClick={() => setPage(shown + 1)}
          >
            ›
          </button>
        </div>
      ) : null}
    </div>
  );
}
