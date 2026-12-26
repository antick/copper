import {
  Crosshair,
  FileText,
  Minus,
  Plus,
  Search,
  SquareKanban,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { MapCanvas, type MapControls } from "@/features/link-map/map-canvas";
import { useLinkMap } from "@/features/link-map/queries";
import { type LinkMap, linkedPaths } from "../../../shared/link-map";
import "./link-map.css";

const LIST_PAGE = 200;

/** Leaves out notes, and the links that lead to them. */
export function filterMap(
  map: LinkMap,
  show: { alone: boolean; boards: boolean },
): LinkMap {
  const boards = map.links.filter(
    ([a, b]) =>
      show.boards ||
      (map.nodes[a].kind !== "board" && map.nodes[b].kind !== "board"),
  );
  const linked = new Set(boards.flat());
  const places = new Map<number, number>();
  const nodes = map.nodes.filter((node, index) => {
    if (node.kind === "board" && !show.boards) return false;
    if (!show.alone && !linked.has(index)) return false;
    places.set(index, places.size);
    return true;
  });
  return {
    nodes,
    links: boards.map(([a, b]) => [
      places.get(a) as number,
      places.get(b) as number,
    ]),
  };
}

/** Every note and board of the Vault with their links. */
export function LinkMapPane({
  vaultId,
  selectedPath,
  onOpen,
}: {
  vaultId: string;
  selectedPath?: string;
  onOpen: (path: string) => void;
}) {
  const query = useLinkMap(vaultId);
  const [text, setText] = useState("");
  const [alone, setAlone] = useState(true);
  const [boards, setBoards] = useState(true);
  const [pointed, setPointed] = useState<string>();
  const [limit, setLimit] = useState(LIST_PAGE);
  const [controls, setControls] = useState<MapControls | null>(null);
  const map = useMemo(
    () => query.data && filterMap(query.data, { alone, boards }),
    [query.data, alone, boards],
  );
  const words = text.toLowerCase().split(/\s+/).filter(Boolean).join(" ");
  const found = useMemo(() => {
    const linked = map ? linkedPaths(map) : new Map();
    return (map?.nodes ?? [])
      .filter(({ path, title }) => {
        const name = `${title} ${path}`.toLowerCase();
        return words.split(" ").every((word) => name.includes(word));
      })
      .map((node) => ({ ...node, links: linked.get(node.path)?.length ?? 0 }))
      .sort((a, b) => b.links - a.links || a.title.localeCompare(b.title));
  }, [map, words]);
  const matches = useMemo(
    () => (words ? new Set(found.map(({ path }) => path)) : null),
    [found, words],
  );
  const keepControls = useCallback(
    (next: MapControls | null) => setControls(next),
    [],
  );

  return (
    <section className="copper-link-map" aria-label="Map of links">
      <div className="copper-link-map-tools">
        <label className="copper-link-map-search">
          <Search size={14} strokeWidth={1.75} aria-hidden />
          <input
            type="search"
            value={text}
            aria-label="Find on the map"
            placeholder="Find on the map"
            onChange={(event) => {
              setText(event.target.value);
              setLimit(LIST_PAGE);
            }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={alone}
            onChange={(event) => setAlone(event.target.checked)}
          />
          Notes without links
        </label>
        <label>
          <input
            type="checkbox"
            checked={boards}
            onChange={(event) => setBoards(event.target.checked)}
          />
          Boards
        </label>
      </div>
      {query.isError ? (
        <p className="copper-empty" role="alert">
          Couldn’t load the map: {query.error.message}
        </p>
      ) : !map ? (
        <p className="copper-empty" role="status">
          Loading the map…
        </p>
      ) : !map.nodes.length ? (
        <p className="copper-empty">
          {query.data?.nodes.length
            ? "No notes with these choices."
            : "Notes and their links show up here."}
        </p>
      ) : (
        <div className="copper-link-map-body">
          <div className="copper-link-map-drawing">
            <MapCanvas
              map={map}
              matches={matches}
              selected={pointed ?? selectedPath}
              onOpen={onOpen}
              controls={keepControls}
            />
            <div className="copper-link-map-zoom">
              <IconButton label="Zoom in" onClick={() => controls?.zoom(1.3)}>
                <Plus size={15} strokeWidth={1.75} />
              </IconButton>
              <IconButton
                label="Zoom out"
                onClick={() => controls?.zoom(1 / 1.3)}
              >
                <Minus size={15} strokeWidth={1.75} />
              </IconButton>
              <IconButton
                label="Show the whole map"
                onClick={() => controls?.fit()}
              >
                <Crosshair size={15} strokeWidth={1.75} />
              </IconButton>
            </div>
          </div>
          <nav className="copper-link-map-list" aria-label="Notes on the map">
            <p role="status">
              {words
                ? `${found.length} found`
                : `${map.nodes.length} ${map.nodes.length === 1 ? "note" : "notes"} · ${map.links.length} ${map.links.length === 1 ? "link" : "links"}`}
            </p>
            <ul>
              {found.slice(0, limit).map((node) => {
                const Icon = node.kind === "board" ? SquareKanban : FileText;
                return (
                  <li key={node.path}>
                    <button
                      type="button"
                      title={node.path}
                      aria-current={node.path === selectedPath || undefined}
                      onClick={() => onOpen(node.path)}
                      onFocus={() => setPointed(node.path)}
                      onBlur={() => setPointed(undefined)}
                      onMouseEnter={() => setPointed(node.path)}
                      onMouseLeave={() => setPointed(undefined)}
                    >
                      <Icon size={13} strokeWidth={1.75} aria-hidden />
                      <span>{node.title}</span>
                      <span className="copper-link-map-count">
                        {node.links}
                        <span className="sr-only">
                          {node.links === 1 ? " link" : " links"}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {found.length > limit ? (
              <button
                type="button"
                className="copper-text-button"
                onClick={() => setLimit(limit + LIST_PAGE)}
              >
                Show more ({found.length - limit} left)
              </button>
            ) : null}
          </nav>
        </div>
      )}
    </section>
  );
}
