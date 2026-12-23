/**
 * Maps offsets in a text layer's concatenated text to DOM positions, so page
 * text matches can become Ranges and selections can become offsets.
 */
export interface TextLayerIndex {
  text: string;
  range(start: number, end: number): Range | null;
  offsetOf(node: Node, offset: number): number | null;
}

export function indexTextLayer(layer: Element): TextLayerIndex {
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = "";
  const walker = layer.ownerDocument.createTreeWalker(
    layer,
    NodeFilter.SHOW_TEXT,
  );
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.nodeValue ?? "";
    if (!value) continue;
    nodes.push(node as Text);
    starts.push(text.length);
    text += value;
  }

  function locate(offset: number, preferEnd: boolean) {
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
      const start = starts[index] ?? 0;
      const node = nodes[index];
      if (!node) continue;
      const length = node.nodeValue?.length ?? 0;
      if (offset > start || (offset === start && !preferEnd)) {
        if (offset - start <= length) return { node, offset: offset - start };
      }
    }
    const first = nodes[0];
    return first && offset === 0 ? { node: first, offset: 0 } : null;
  }

  return {
    text,
    range(start, end) {
      const from = locate(start, false);
      const to = locate(end, true);
      if (!from || !to) return null;
      const range = layer.ownerDocument.createRange();
      range.setStart(from.node, from.offset);
      range.setEnd(to.node, to.offset);
      return range;
    },
    offsetOf(node, offset) {
      const index = nodes.indexOf(node as Text);
      if (index >= 0) return (starts[index] ?? 0) + offset;
      // Element positions: count the text before the child at `offset`.
      if (!layer.contains(node)) return null;
      const marker = layer.ownerDocument.createRange();
      marker.setStart(layer, 0);
      marker.setEnd(node, offset);
      return marker.toString().length;
    },
  };
}
