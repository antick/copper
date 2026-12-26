/** A section ends at its next peer or ancestor. Only top-level headings
 * divide the document, so boards, lists and quotes always move as a unit. */
export function sectionFolds(root: HTMLElement) {
  const stack: { level: number; body: HTMLElement }[] = [];
  const controls = new Map<HTMLElement, HTMLButtonElement>();
  function fold(body: HTMLElement, closed: boolean) {
    body.hidden = closed;
    const button = controls.get(body);
    button?.setAttribute("aria-expanded", String(!closed));
    if (button) button.textContent = closed ? "▸" : "▾";
  }
  for (const node of [...root.childNodes]) {
    if (
      node instanceof HTMLElement &&
      /^H[1-6]$/.test(node.tagName) &&
      !node.hasAttribute("data-board-column")
    ) {
      const level = Number(node.tagName[1]);
      while (stack.length && (stack.at(-1)?.level ?? 0) >= level) stack.pop();
      const body = document.createElement("div");
      body.className = "reader-section";
      const parent = stack.at(-1)?.body;
      if (parent) parent.append(node, body);
      else node.after(body);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "reader-fold";
      toggle.setAttribute("aria-label", `Toggle section ${node.textContent}`);
      toggle.onclick = () => fold(body, !body.hidden);
      controls.set(body, toggle);
      fold(body, false);
      node.prepend(toggle);
      stack.push({ level, body });
    } else stack.at(-1)?.body.append(node);
  }
  for (const [body, button] of controls) {
    if (!body.childElementCount && !body.textContent?.trim()) {
      button.remove();
      controls.delete(body);
      body.remove();
    }
  }
  return {
    find(query: string) {
      if (!query) return;
      // Chromium searches only rendered text. Restore unrelated folds before paint.
      const closed = [...controls.keys()].filter((body) => body.hidden);
      for (const body of closed) body.hidden = false;
      let match: Range | undefined;
      try {
        const browser = window as unknown as Window & {
          find(
            text: string,
            matchCase: boolean,
            backwards: boolean,
            wrap: boolean,
          ): boolean;
        };
        if (browser.find(query, false, false, true)) {
          const selection = window.getSelection();
          if (selection?.rangeCount) match = selection.getRangeAt(0);
        }
      } finally {
        for (const body of closed)
          fold(body, !match || !body.contains(match.startContainer));
      }
      // Restoring an earlier fold can shift the match out of the viewport.
      const scroll = root.parentElement;
      if (
        closed.length &&
        scroll &&
        match?.getBoundingClientRect &&
        root.contains(match.startContainer)
      ) {
        scroll.scrollTop +=
          match.getBoundingClientRect().top -
          scroll.getBoundingClientRect().top -
          scroll.clientHeight / 2;
      }
    },
    all(closed: boolean) {
      for (const body of controls.keys()) fold(body, closed);
    },
    reveal(target: Element) {
      for (
        let node = target.parentElement;
        node && node !== root;
        node = node.parentElement
      )
        if (controls.has(node)) fold(node, false);
    },
  };
}
