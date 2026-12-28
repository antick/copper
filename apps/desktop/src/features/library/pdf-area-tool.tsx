import { type RefObject, useRef, useState } from "react";
import { areaBetween, type PageArea } from "./pdf-area";

/** The box while it is drawn, cut to its page. */
function BoxOutline({
  from,
  to,
  page,
  frame,
}: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  page: HTMLElement;
  frame: HTMLElement | null;
}) {
  const rect = page.getBoundingClientRect();
  const area = areaBetween(from, to, rect);
  const body = frame
    ?.querySelector(".copper-pdf-body")
    ?.getBoundingClientRect();
  if (!area || !body) return null;
  return (
    <div
      className="copper-pdf-area copper-pdf-area-new"
      style={{
        left: rect.left - body.left + (rect.width * area.x) / 1000,
        top: rect.top - body.top + (rect.height * area.y) / 1000,
        width: (rect.width * area.width) / 1000,
        height: (rect.height * area.height) / 1000,
      }}
    />
  );
}

/** A layer over the pages to draw a box on one of them. */
export function AreaTool({
  frame,
  container,
  onStart,
  onArea,
}: {
  frame: RefObject<HTMLElement | null>;
  container: RefObject<HTMLElement | null>;
  onStart: () => void;
  /** `corner` is the lower left one of the box on screen. */
  onArea: (
    page: number,
    area: PageArea,
    corner: { left: number; bottom: number },
  ) => void;
}) {
  const [box, setBox] = useState<
    ({ x: number; y: number } & Partial<Record<"toX" | "toY", number>>) | null
  >(null);
  const boxPage = useRef<HTMLElement | null>(null);

  function onBoxDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const page = document
      .elementsFromPoint(event.clientX, event.clientY)
      .map((element) => element.closest<HTMLElement>(".page"))
      .find((element) => element && container.current?.contains(element));
    onStart();
    if (!page) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    boxPage.current = page;
    setBox({ x: event.clientX, y: event.clientY });
  }

  function onBoxUp(event: React.PointerEvent<HTMLDivElement>) {
    const page = boxPage.current;
    boxPage.current = null;
    setBox(null);
    if (!page || !box) return;
    const rect = page.getBoundingClientRect();
    const area = areaBetween(box, { x: event.clientX, y: event.clientY }, rect);
    if (!area) return;
    onArea(Number(page.dataset.pageNumber), area, {
      left: rect.left + (rect.width * area.x) / 1000,
      bottom: rect.top + (rect.height * (area.y + area.height)) / 1000,
    });
  }

  return (
    <div
      className="copper-pdf-box-layer"
      onPointerDown={onBoxDown}
      onPointerMove={(event) => {
        if (box) setBox({ ...box, toX: event.clientX, toY: event.clientY });
      }}
      onPointerUp={onBoxUp}
      onPointerCancel={() => {
        boxPage.current = null;
        setBox(null);
      }}
      // The pages still scroll while a box is drawn.
      onWheel={(event) => {
        container.current?.scrollBy(event.deltaX, event.deltaY);
      }}
    >
      {box &&
      boxPage.current &&
      box.toX !== undefined &&
      box.toY !== undefined ? (
        <BoxOutline
          from={box}
          to={{ x: box.toX, y: box.toY }}
          page={boxPage.current}
          frame={frame.current}
        />
      ) : null}
      <p>Draw a box around what you want to keep. Esc stops.</p>
    </div>
  );
}
