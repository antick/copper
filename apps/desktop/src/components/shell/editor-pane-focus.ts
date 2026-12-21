const MAX_FRAMES = 30;

/**
 * Move keyboard focus into the focused Notes editor pane after it changes.
 * The editor may mount a few frames later, so wait for it before falling
 * back to the pane's selected tab.
 */
export function focusEditorPane() {
  let frames = 0;
  const attempt = () => {
    const pane = document.querySelector<HTMLElement>(
      '.copper-pane-editor[data-focused="true"]',
    );
    const editor = pane?.querySelector<HTMLElement>(".cm-content");
    if (editor) return editor.focus();
    if (++frames < MAX_FRAMES) return window.requestAnimationFrame(attempt);
    pane
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ?.focus();
  };
  window.requestAnimationFrame(attempt);
}
