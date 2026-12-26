import { EditorView } from "@codemirror/view";

export const copperEditorTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--editor-bg, #ffffff)",
    color: "var(--text-primary, #18181b)",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-content": {
    caretColor: "var(--accent, #2563eb)",
    maxWidth: "720px",
    margin: "0 auto",
    padding: "var(--editor-content-pad-top, 12px) clamp(28px, 7%, 48px) 96px",
  },
  ".cm-gutters": {
    backgroundColor: "var(--editor-bg, #ffffff)",
    color: "var(--text-tertiary, #a1a1aa)",
    borderRight: "none",
  },
  ".cm-activeLine": {
    backgroundColor: "transparent",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
  },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
    backgroundColor: "var(--selection, rgba(37, 99, 235, 0.18))",
  },
  ".cm-copper-frontmatter-error-line": {
    textDecoration: "underline wavy var(--destructive, #b91c1c)",
    textDecorationSkipInk: "none",
    textUnderlineOffset: "3px",
  },
  ".cm-copper-frontmatter-error": {
    margin: "2px 0 6px",
    padding: "4px 8px",
    borderLeft: "2px solid var(--destructive, #b91c1c)",
    color: "var(--destructive, #b91c1c)",
    fontSize: "0.85em",
    lineHeight: "1.4",
  },
  "&.cm-copper-link-modifier .cm-copper-link, &.cm-copper-link-modifier .cm-copper-wiki":
    {
      cursor: "pointer",
      textDecoration: "underline",
    },
  ".cm-copper-block-handle": {
    position: "absolute",
    zIndex: "5",
    width: "18px",
    height: "22px",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "4px",
    color: "var(--text-tertiary, #a1a1aa)",
    cursor: "grab",
    touchAction: "none",
    userSelect: "none",
  },
  ".cm-copper-block-handle:hover, .cm-copper-block-handle-dragging": {
    backgroundColor: "var(--hover-bg, rgba(0, 0, 0, 0.06))",
    color: "var(--text-secondary, #52525b)",
  },
  ".cm-copper-block-handle-dragging": { cursor: "grabbing" },
  ".cm-copper-block-drop": {
    position: "absolute",
    zIndex: "5",
    height: "2px",
    borderRadius: "1px",
    backgroundColor: "var(--accent, #2563eb)",
    pointerEvents: "none",
  },
  ".cm-copper-image": {
    display: "block",
    maxWidth: "100%",
    maxHeight: "240px",
    margin: "10px 0 14px",
    borderRadius: "8px",
  },
  // The line grows with the letter, so short text stays beside it.
  ".cm-copper-drop-cap-line": { display: "flow-root" },
  ".cm-copper-drop-cap": {
    float: "left",
    padding: "0.07em 0.1em 0 0",
    color: "var(--syntax-heading, var(--text-primary))",
    fontSize: "5.1em",
    fontWeight: "700",
    lineHeight: "0.86",
  },
  ".cm-copper-image-frame": {
    position: "relative",
    display: "table",
    maxWidth: "100%",
    margin: "10px 0 14px",
    borderRadius: "8px",
  },
  ".cm-copper-image-frame > .cm-copper-image": { margin: "0" },
  ".cm-copper-image-frame[data-sized]": { display: "block" },
  ".cm-copper-image-frame[data-sized] > .cm-copper-image": {
    width: "100%",
    maxHeight: "none",
  },
  ".cm-copper-image-frame:focus-within, .cm-copper-image-frame:focus": {
    outline: "2px solid var(--accent)",
    zIndex: "8",
  },
  ".cm-copper-image-frame > i, .cm-copper-image-sizes, .cm-copper-image-label":
    { position: "absolute", display: "none" },
  ".cm-copper-image-frame:focus > i, .cm-copper-image-frame:focus-within > i, .cm-copper-image-frame[data-resizing] > i":
    { display: "block" },
  ".cm-copper-image-frame > i": {
    width: "12px",
    height: "12px",
    border: "2px solid var(--accent)",
    borderRadius: "4px",
    backgroundColor: "var(--elevated-bg)",
    touchAction: "none",
  },
  ".cm-copper-image-frame > i[data-corner^='n']": { top: "-7px" },
  ".cm-copper-image-frame > i[data-corner^='s']": { bottom: "-7px" },
  ".cm-copper-image-frame > i[data-corner$='w']": { left: "-7px" },
  ".cm-copper-image-frame > i[data-corner$='e']": { right: "-7px" },
  ".cm-copper-image-frame > i[data-corner='nw'], .cm-copper-image-frame > i[data-corner='se']":
    { cursor: "nwse-resize" },
  ".cm-copper-image-frame > i[data-corner='ne'], .cm-copper-image-frame > i[data-corner='sw']":
    { cursor: "nesw-resize" },
  ".cm-copper-image-frame[data-resizing] > .cm-copper-image-label": {
    display: "block",
    right: "10px",
    bottom: "10px",
    borderRadius: "6px",
    backgroundColor: "rgba(39, 35, 31, 0.76)",
    color: "#fff",
    padding: "2px 8px",
    fontSize: "11.5px",
    lineHeight: "18px",
  },
  ".cm-copper-image-frame:focus > .cm-copper-image-sizes, .cm-copper-image-frame:focus-within > .cm-copper-image-sizes":
    { display: "flex" },
  ".cm-copper-image-frame[data-resizing] > .cm-copper-image-sizes": {
    display: "none",
  },
  ".cm-copper-image-sizes": {
    zIndex: "9",
    top: "calc(100% + 11px)",
    left: "0",
    gap: "2px",
    border: "1px solid var(--border-subtle)",
    borderRadius: "9px",
    backgroundColor: "var(--elevated-bg)",
    boxShadow: "0 10px 30px rgba(28, 27, 25, 0.16)",
    padding: "4px",
    whiteSpace: "nowrap",
  },
  ".cm-copper-image-sizes button": {
    border: "0",
    borderRadius: "6px",
    backgroundColor: "transparent",
    color: "var(--text-primary)",
    padding: "4px 9px",
    font: "inherit",
    fontSize: "12px",
    lineHeight: "18px",
  },
  ".cm-copper-image-sizes button:hover": {
    backgroundColor: "var(--hover-bg)",
  },
  ".cm-copper-image-sizes button[aria-pressed='true']": {
    backgroundColor: "var(--nav-selected-bg)",
    color: "var(--nav-selected-fg)",
  },
  ".cm-copper-code-line": {
    backgroundColor: "var(--code-block-bg, #f3f1eb)",
    fontFamily:
      'var(--font-mono, ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace)',
    fontSize: "var(--code-block-font-size, 13px)",
    lineHeight: "var(--code-block-line-height, 1.5)",
    letterSpacing: "normal",
    padding: "2px var(--code-block-pad-x, 14px)",
  },
  ".cm-copper-code-line *": {
    fontFamily: "inherit",
    letterSpacing: "inherit",
  },
  ".cm-copper-code-first": {
    borderTop: "var(--code-block-gap, 8px) solid var(--editor-bg, #fffdf9)",
    paddingTop: "var(--code-block-pad-y, 10px)",
    borderTopLeftRadius: "var(--radius-sm, 6px)",
    borderTopRightRadius: "var(--radius-sm, 6px)",
  },
  ".cm-copper-code-last": {
    borderBottom: "var(--code-block-gap, 8px) solid var(--editor-bg, #fffdf9)",
    paddingBottom: "var(--code-block-pad-y, 10px)",
    borderBottomLeftRadius: "var(--radius-sm, 6px)",
    borderBottomRightRadius: "var(--radius-sm, 6px)",
  },
  ".cm-copper-code-meta": {
    color: "var(--text-tertiary, #6f675e)",
    fontSize: "11px",
  },
  ".cm-copper-wiki": {
    color: "var(--accent, #2563eb)",
    textDecoration: "underline",
    textDecorationStyle: "dotted",
    textUnderlineOffset: "3px",
  },
  ".cm-copper-tag": {
    color: "var(--accent, #2563eb)",
  },
  ".cm-copper-link": {
    color: "var(--syntax-link, #2563eb)",
    textDecoration: "underline",
  },
  ".cm-copper-hidden-mark": {
    display: "inline",
    width: 0,
    overflow: "hidden",
  },
  ".cm-copper-h1": {
    fontSize: "2.05em",
    fontWeight: 700,
    letterSpacing: "-0.03em",
    lineHeight: 1.25,
  },
  ".cm-copper-h2": {
    fontSize: "1.28em",
    fontWeight: 650,
    letterSpacing: "-0.02em",
  },
  ".cm-copper-h1 span, .cm-copper-h2 span, .cm-copper-h3 span": {
    textDecoration: "none",
  },
  ".cm-copper-h3": { fontSize: "1.1em", fontWeight: 600 },
  ".cm-copper-task": {
    accentColor: "var(--accent)",
    marginRight: "8px",
  },
  // The editor draws its own cursor, which is black unless it gets a color.
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--accent, #2563eb)",
  },
  ".cm-copper-offer": {
    color: "var(--text-tertiary, #6f675e)",
    cursor: "pointer",
    fontStyle: "italic",
    textDecoration: "underline dotted",
    textUnderlineOffset: "3px",
  },
  ".cm-copper-field": {
    display: "inline-block",
    borderRadius: "5px",
    backgroundColor: "var(--hover-bg)",
    color: "var(--text-secondary)",
    padding: "0 6px",
    fontSize: "0.82em",
    lineHeight: "1.6",
  },
  ".cm-copper-field[data-value='urgent'], .cm-copper-field[data-value='high']":
    {
      backgroundColor: "var(--pill-orange-bg)",
      color: "var(--pill-orange-fg)",
    },
  ".cm-copper-bullet": { color: "var(--text-tertiary)" },
  ".cm-line.cm-copper-quote": {
    borderLeft: "3px solid var(--border-strong, var(--border-subtle))",
    paddingLeft: "14px",
    color: "var(--text-secondary)",
  },
  ".cm-line.cm-copper-callout": {
    borderLeft: "3px solid var(--callout-fg)",
    backgroundColor: "var(--callout-bg)",
    padding: "1px 14px",
  },
  ".cm-line.cm-copper-callout.cm-copper-quote-first": {
    borderTopLeftRadius: "4px",
    borderTopRightRadius: "8px",
    paddingTop: "8px",
  },
  ".cm-line.cm-copper-callout.cm-copper-quote-last": {
    borderBottomLeftRadius: "4px",
    borderBottomRightRadius: "8px",
    paddingBottom: "8px",
  },
  ".cm-copper-callout-title": {
    color: "var(--callout-fg)",
    fontWeight: "600",
  },
  ...Object.fromEntries(
    ["blue", "green", "orange", "red", "purple"].map((tone) => [
      `.cm-copper-callout[data-tone="${tone}"]`,
      {
        "--callout-bg": `color-mix(in srgb, var(--pill-${tone}-bg) 55%, transparent)`,
        "--callout-fg": `var(--pill-${tone}-fg)`,
      },
    ]),
  ),
  ".cm-copper-table-frame": {
    display: "grid",
    gridTemplateColumns: "auto 22px",
    justifyContent: "start",
    gap: "4px",
    padding: "8px 0",
    overflowX: "auto",
    cursor: "text",
  },
  ".cm-copper-table [contenteditable]": {
    outline: "2px solid var(--accent)",
    outlineOffset: "-2px",
    borderRadius: "3px",
    whiteSpace: "pre-wrap",
  },
  ".cm-copper-table-add": {
    border: "1px dashed var(--border-strong)",
    borderRadius: "6px",
    color: "var(--text-tertiary)",
    cursor: "pointer",
    lineHeight: "18px",
    opacity: "0",
    transition: "opacity 0.12s",
  },
  ".cm-copper-table-add:hover": {
    backgroundColor: "var(--hover-bg)",
    color: "var(--text-primary)",
  },
  ".cm-copper-table-frame:is(:hover, :focus-within) .cm-copper-table-add": {
    opacity: "1",
  },
  ".cm-copper-table": {
    minWidth: "min(100%, 320px)",
    borderCollapse: "separate",
    borderSpacing: "0",
    border: "1px solid var(--border-subtle)",
    borderRadius: "8px",
    lineHeight: "1.5",
  },
  ".cm-copper-table th, .cm-copper-table td": {
    minWidth: "60px",
    padding: "6px 12px",
    borderRight: "1px solid var(--border-subtle)",
    borderBottom: "1px solid var(--border-subtle)",
    textAlign: "left",
    verticalAlign: "top",
  },
  ".cm-copper-table th": {
    fontWeight: "600",
    backgroundColor: "var(--hover-bg)",
  },
  ".cm-copper-table :is(th, td):last-child": { borderRight: "0" },
  ".cm-copper-table tbody tr:last-child td": { borderBottom: "0" },
  ".cm-copper-table thead:last-child th, .cm-copper-table tbody:empty": {
    borderBottom: "0",
  },
  ".cm-copper-table code": {
    fontFamily: "var(--font-mono, monospace)",
    fontSize: "0.9em",
  },
});
