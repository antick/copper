import type { TagCount } from "../../../shared/tags";

export interface TagNode {
  tag: string;
  name: string;
  /** Notes with this tag itself. */
  count: number;
  children: TagNode[];
}

/** Nests `work/clients` under `work`, also when no note has `work` alone. */
export function tagTree(tags: readonly TagCount[]): TagNode[] {
  const roots: TagNode[] = [];
  for (const { tag, count } of tags) {
    let level = roots;
    let path = "";
    for (const name of tag.split("/")) {
      path = path ? `${path}/${name}` : name;
      const key = path.toLowerCase();
      let node = level.find((item) => item.tag.toLowerCase() === key);
      if (!node) {
        node = { tag: path, name, count: 0, children: [] };
        level.push(node);
      }
      if (key === tag.toLowerCase()) node.count += count;
      level = node.children;
    }
  }
  const sort = (nodes: TagNode[]) => {
    nodes.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    for (const node of nodes) sort(node.children);
    return nodes;
  };
  return sort(roots);
}
