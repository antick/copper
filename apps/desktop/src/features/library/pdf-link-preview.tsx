import { Columns2 } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { drawArea } from "./pdf-area";
import { aroundPhotos, pagePhotos } from "./pdf-dark";
import {
  areaAround,
  findDestination,
  type PdfDestination,
  type PdfTarget,
  PREVIEW_RATIO,
} from "./pdf-destination";

const OPEN_DELAY_MS = 400;
/** Time to move the pointer from a link to its preview. */
const CLOSE_DELAY_MS = 250;
const WIDTH = 320;
const PICTURE_WIDTH = WIDTH - 18;
const HEIGHT = 250;

interface OpenPreview {
  link: HTMLAnchorElement;
  top: number;
  left: number;
}

const linkOf = (target: EventTarget | null) =>
  target instanceof Element
    ? target.closest<HTMLAnchorElement>(".annotationLayer a")
    : null;

/** Opens a preview when the pointer rests on a link or a link has focus. */
export function usePdfLinkPreview(
  container: RefObject<HTMLElement | null>,
  frame: RefObject<HTMLElement | null>,
) {
  const [preview, setPreview] = useState<OpenPreview | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const later = useCallback((run: () => void, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(run, delay);
  }, []);
  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    setPreview(null);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const open = (link: HTMLAnchorElement) => {
    // The other link's preview must not stay open meanwhile.
    if (preview && preview.link !== link) setPreview(null);
    later(() => {
      const box = frame.current?.getBoundingClientRect();
      if (!box || !link.isConnected) return;
      const at = link.getBoundingClientRect();
      const below = at.bottom - box.top + 6;
      setPreview({
        link,
        top:
          below + HEIGHT > box.height && at.top - box.top > HEIGHT
            ? at.top - box.top - HEIGHT - 6
            : below,
        left: Math.min(
          Math.max(at.left - box.left, 8),
          Math.max(box.width - WIDTH - 8, 8),
        ),
      });
    }, OPEN_DELAY_MS);
  };
  const closeSoon = () => later(() => setPreview(null), CLOSE_DELAY_MS);

  // The place of the link is another one after a scroll.
  useEffect(() => {
    const box = container.current;
    box?.addEventListener("scroll", close, { passive: true });
    return () => box?.removeEventListener("scroll", close);
  }, [container, close]);

  return {
    preview,
    close,
    keep: () => window.clearTimeout(timer.current),
    closeSoon,
    /** For the element around the pages. */
    handlers: {
      onPointerOver: (event: React.PointerEvent) => {
        const link = linkOf(event.target);
        // A finger opens a link and a pressed button selects text.
        if (!link || event.pointerType === "touch" || event.buttons) return;
        if (preview?.link === link) window.clearTimeout(timer.current);
        else open(link);
      },
      onPointerOut: (event: React.PointerEvent) => {
        if (linkOf(event.target)) closeSoon();
      },
      onFocus: (event: React.FocusEvent) => {
        const link = linkOf(event.target);
        if (link && preview?.link !== link) open(link);
      },
      onBlur: (event: React.FocusEvent) => {
        if (linkOf(event.target)) closeSoon();
      },
      onClickCapture: (event: React.MouseEvent) => {
        if (linkOf(event.target)) close();
      },
    },
  };
}

type Content =
  | { kind: "web"; address: string }
  | { kind: "place"; target: PdfTarget; destination: PdfDestination }
  | { kind: "none" };

/** What a link leads to. Links that only do something have no preview. */
async function contentOf(
  pdf: PDFDocumentProxy,
  link: HTMLAnchorElement,
): Promise<Content> {
  const id = link.closest<HTMLElement>("[data-annotation-id]")?.dataset
    .annotationId;
  const page = Number(
    link.closest<HTMLElement>(".page")?.dataset.pageNumber ?? 0,
  );
  const notes = page
    ? ((await (await pdf.getPage(page)).getAnnotations()) as {
        id: string;
        url?: string;
        dest?: PdfTarget;
      }[])
    : [];
  const note = notes.find((item) => item.id === id);
  // Addresses that are only written on the page have no entry in the file.
  const written = link.getAttribute("href") ?? "";
  const address =
    note?.url ?? (/^(https?|mailto):/i.test(written) ? written : "");
  if (address) return { kind: "web", address };
  const destination = await findDestination(pdf, note?.dest);
  return note?.dest && destination
    ? { kind: "place", target: note.dest, destination }
    : { kind: "none" };
}

function PlacePicture({
  pdf,
  destination,
}: {
  pdf: PDFDocumentProxy;
  destination: PdfDestination;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"drawing" | "done" | "failed">("drawing");
  const [photos, setPhotos] = useState(() => aroundPhotos([]));
  useEffect(() => {
    let live = true;
    let task: RenderTask | undefined;
    setState("drawing");
    void (async () => {
      const page = await pdf.getPage(destination.page);
      const shape = page.getViewport({ scale: 1 });
      const area = areaAround(destination.place, shape);
      const target = canvas.current;
      if (!live || !target) return;
      const dense = Math.min(2, window.devicePixelRatio || 1);
      task = drawArea(
        page,
        area,
        target,
        (PICTURE_WIDTH * dense) / ((shape.width * area.width) / 1000),
      );
      await task.promise;
      if (live) setState("done");
      const found = await pagePhotos(pdf, destination.page);
      if (live) setPhotos(aroundPhotos(found, area));
    })().catch(() => {
      if (live) setState("failed");
    });
    return () => {
      live = false;
      task?.cancel();
    };
  }, [pdf, destination]);
  if (state === "failed")
    return <p>This part of the page could not be drawn.</p>;
  return (
    <div
      className="copper-pdf-preview-picture"
      style={
        {
          // Room for the picture, so the buttons do not move.
          minHeight:
            state === "drawing" ? PICTURE_WIDTH * PREVIEW_RATIO : undefined,
          "--copper-pdf-photos": photos,
        } as React.CSSProperties
      }
      data-drawing={state === "drawing" || undefined}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Part of page ${destination.page}`}
      />
    </div>
  );
}

export function PdfLinkPreview({
  pdf,
  preview,
  onGo,
  onBeside,
  onClose,
  onKeep,
  onLeave,
}: {
  pdf: PDFDocumentProxy;
  preview: OpenPreview;
  onGo: (target: PdfTarget) => void;
  onBeside: (target: PdfTarget) => void;
  onClose: () => void;
  onKeep: () => void;
  onLeave: () => void;
}) {
  const { link, top, left } = preview;
  const box = useRef<HTMLDivElement>(null);
  const [content, setContent] = useState<Content | null>(null);
  useEffect(() => {
    let live = true;
    contentOf(pdf, link).then(
      (found) => {
        if (live) setContent(found);
      },
      () => {
        if (live) setContent({ kind: "none" });
      },
    );
    return () => {
      live = false;
    };
  }, [pdf, link]);

  // Tab goes from the link to the buttons, which are last on the page.
  const buttons = () => [
    ...(box.current?.querySelectorAll<HTMLElement>("button") ?? []),
  ];
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!box.current) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (box.current.contains(document.activeElement)) link.focus();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const all = buttons();
      const at = all.indexOf(document.activeElement as HTMLElement);
      if (document.activeElement === link && !event.shiftKey && all.length) {
        event.preventDefault();
        all[0].focus();
      } else if (at === 0 && event.shiftKey) {
        event.preventDefault();
        link.focus();
      } else if (at >= 0 && at === all.length - 1 && !event.shiftKey) {
        // From here the browser goes on to what follows the link.
        link.focus();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  if (!content || content.kind === "none") return null;
  return (
    <div
      ref={box}
      className="copper-pdf-popover copper-pdf-preview"
      style={{ top, left, width: WIDTH }}
      onPointerEnter={onKeep}
      onPointerLeave={onLeave}
      onFocus={onKeep}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onLeave();
      }}
      onMouseUp={(event) => event.stopPropagation()}
    >
      {content.kind === "web" ? (
        <p role="status">
          <span className="sr-only">Web link: </span>
          <span className="copper-pdf-preview-address">{content.address}</span>
        </p>
      ) : (
        <>
          <p role="status">
            <strong>Page {content.destination.page}</strong>
            <span className="sr-only">. Press Tab for more.</span>
          </p>
          <PlacePicture pdf={pdf} destination={content.destination} />
          <div className="copper-pdf-popover-actions">
            <button
              type="button"
              className="copper-text-button"
              onClick={() => onGo(content.target)}
            >
              Go to page
            </button>
            <button
              type="button"
              className="copper-text-button"
              onClick={() => onBeside(content.target)}
            >
              <Columns2 size={14} aria-hidden="true" />
              Open beside
            </button>
          </div>
        </>
      )}
    </div>
  );
}
