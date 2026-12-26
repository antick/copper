import { X } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { useLinkMap } from "@/features/link-map/queries";
import { fileStem } from "@/lib/paths";
import { linkedPaths, type MapNode } from "../../../shared/link-map";
import "./link-map.css";

const KEY = "copper:note-map";
const listeners = new Set<() => void>();
const isOpen = () => localStorage.getItem(KEY) === "open";

export function setNoteMap(open: boolean) {
  localStorage.setItem(KEY, open ? "open" : "closed");
  for (const listener of listeners) listener();
}
export const toggleNoteMap = () => setNoteMap(!isOpen());

export const useNoteMapOpen = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, isOpen);

const INNER = 8;
/** Notes that fit around the middle. The rest are in the list below. */
const SHOWN = 20;

/** Places on one or two rings around the middle, in percent. */
export function ringPlaces(count: number) {
  const inner = count <= INNER + 2 ? count : INNER;
  return Array.from({ length: count }, (_, index) => {
    const ring = index < inner ? 0 : 1;
    const size = ring ? count - inner : inner;
    const place = ring ? index - inner : index;
    const angle =
      -Math.PI / 2 + ((place + (ring ? 0.5 : 0)) / size) * Math.PI * 2;
    const [wide, high] = ring ? [38, 44] : [count <= INNER + 2 ? 34 : 27, 27];
    return {
      left: 50 + wide * Math.cos(angle),
      top: 50 + high * Math.sin(angle),
    };
  });
}

/** The open note with the notes around it. */
export function NoteMap({
  vaultId,
  path,
  onOpen,
  onClose,
}: {
  vaultId: string;
  path: string;
  onOpen: (path: string) => void;
  onClose: () => void;
}) {
  const query = useLinkMap(vaultId);
  const [middle, setMiddle] = useState(path);
  useEffect(() => setMiddle(path), [path]);
  const around = useMemo(
    () => (query.data ? linkedPaths(query.data) : undefined),
    [query.data],
  );
  const center = query.data?.nodes.find((node) => node.path === middle);
  const linked = useMemo(() => {
    const notes = around?.get(middle) ?? [];
    const weight = (node: MapNode) => around?.get(node.path)?.length ?? 0;
    return [...notes].sort(
      (a, b) => weight(b) - weight(a) || a.title.localeCompare(b.title),
    );
  }, [around, middle]);
  const shown = linked.slice(0, SHOWN);
  const places = ringPlaces(shown.length);
  const title = center?.title ?? fileStem(middle);

  return (
    <aside
      className="copper-pane copper-note-map"
      aria-label="Map of this note"
    >
      <div
        className="copper-header-row copper-sidebar-header"
        data-copper-drag-region
      >
        <span className="copper-pane-title">Map</span>
        <Tooltip content="Hide map">
          <IconButton label="Close map" onClick={onClose}>
            <X size={16} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
      </div>
      {query.isError ? (
        <p className="copper-empty" role="alert">
          Couldn’t load the map: {query.error.message}
        </p>
      ) : !around ? (
        <p className="copper-empty" role="status">
          Loading the map…
        </p>
      ) : (
        <div className="copper-scroll">
          <div className="copper-note-map-drawing" key={middle}>
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {places.map(({ left, top }, index) => (
                <line
                  key={shown[index].path}
                  x1="50"
                  y1="50"
                  x2={left}
                  y2={top}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            <button
              type="button"
              className="copper-note-map-middle"
              style={{ left: "50%", top: "50%" }}
              title={middle === path ? `${title} is open` : `Open ${title}`}
              onClick={() => onOpen(middle)}
            >
              <span>{title}</span>
            </button>
            {shown.map((node, index) => (
              <button
                key={node.path}
                type="button"
                data-kind={node.kind}
                style={{
                  left: `${places[index].left}%`,
                  top: `${places[index].top}%`,
                }}
                title={node.path}
                aria-label={`Show links of ${node.title}`}
                onClick={() => setMiddle(node.path)}
                onDoubleClick={() => onOpen(node.path)}
              >
                <span>{node.title}</span>
              </button>
            ))}
          </div>
          {!linked.length ? (
            <p className="copper-empty">
              {center
                ? `“${title}” has no links yet. Write [[ to add one.`
                : `“${title}” is not on the map.`}
            </p>
          ) : (
            <p className="copper-note-map-hint">
              {middle === path
                ? "Choose a note to see its links."
                : "Choose the note in the middle to open it."}
            </p>
          )}
          {linked.length > SHOWN ? (
            <ul className="copper-note-map-more" aria-label="More linked notes">
              {linked.slice(SHOWN).map((node) => (
                <li key={node.path}>
                  <button type="button" onClick={() => setMiddle(node.path)}>
                    {node.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </aside>
  );
}
