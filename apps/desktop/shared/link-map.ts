export interface MapNode {
  path: string;
  title: string;
  kind: "note" | "board";
}

export interface LinkMap {
  nodes: MapNode[];
  /** Pairs of places in `nodes`. */
  links: [number, number][];
}

/** Notes and boards with a link to or from each one. */
export function linkedPaths(map: LinkMap): Map<string, MapNode[]> {
  const found = new Map<string, MapNode[]>(
    map.nodes.map(({ path }) => [path, []]),
  );
  for (const [a, b] of map.links) {
    found.get(map.nodes[a].path)?.push(map.nodes[b]);
    found.get(map.nodes[b].path)?.push(map.nodes[a]);
  }
  return found;
}
