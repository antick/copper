/**
 * Pictures of the Vault are shown from memory, and the app may not fetch such
 * addresses. A loaded picture is therefore drawn again to get its data.
 */
export function pictureData(image: HTMLImageElement): string | null {
  if (image.src.startsWith("data:")) return image.src;
  if (!image.naturalWidth) return null;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  try {
    canvas.getContext("2d")?.drawImage(image, 0, 0);
    return canvas.toDataURL("image/png");
  } catch {
    // A picture from a site can't be read.
    return null;
  }
}

/**
 * Gives every picture in an element its own data, so that the element can be
 * drawn. Returns how to undo that, and the pictures that have no data.
 */
export function withPictureData(root: ParentNode) {
  const missing = new Set<Node>();
  const undo: (() => void)[] = [];
  for (const image of root.querySelectorAll("img")) {
    const data = pictureData(image);
    if (!data) {
      missing.add(image);
      continue;
    }
    const before = image.getAttribute("src");
    if (before === data) continue;
    image.src = data;
    undo.push(() => {
      if (before === null) image.removeAttribute("src");
      else image.setAttribute("src", before);
    });
  }
  return {
    missing,
    restore: () => {
      for (const run of undo) run();
    },
  };
}
