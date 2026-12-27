/** Opens, changes, copies and removes the link that was clicked. */
import {
  type EditorState,
  StateEffect,
  StateField,
  Transaction,
} from "@codemirror/state";
import {
  EditorView,
  showTooltip,
  type Tooltip,
  type TooltipView,
} from "@codemirror/view";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import {
  type EditorLink,
  LINK_TEXT,
  linkOpener,
  linkRangeAt,
} from "@/features/editor/extensions/link-clicks";
import { wikiLinkParts } from "../../../../shared/note-links";
import { cellSource, tableAlignments } from "../../../../shared/table-edit";
import { bareDestination, linkTarget } from "../../../../shared/vault-links";

interface LinkHere {
  from: number;
  to: number;
  link: EditorLink;
  text: string;
  /** The address or note as it is written. */
  target: string;
  /** The title after an address, with the space before it. */
  title: string;
}

const LINK_PARTS = new RegExp(
  String.raw`^\[(${LINK_TEXT})\]\(([\s\S]*?)(\s+"[^"]*")?\)$`,
);

export function linkHere(
  state: EditorState,
  position: number,
): LinkHere | null {
  if (isPosInFence(state.doc, position, fenceBlocksOf(state))) return null;
  const line = state.doc.lineAt(position);
  const range = linkRangeAt(line.text, position - line.from);
  if (!range || range.link.kind === "tag") return null;
  const source = line.text.slice(range.from, range.to);
  const place = { from: line.from + range.from, to: line.from + range.to };
  if (range.link.kind === "wiki") {
    const { label = "" } = wikiLinkParts(source.slice(2, -2));
    return {
      ...place,
      link: range.link,
      text: label,
      target: range.link.target,
      title: "",
    };
  }
  const markdown = LINK_PARTS.exec(source);
  return {
    ...place,
    link: range.link,
    text: markdown?.[1] ?? "",
    target: markdown ? bareDestination(markdown[2]) : source,
    title: markdown?.[3] ?? "",
  };
}

/** The Markdown of a changed link. */
export function linkSource(
  kind: EditorLink["kind"],
  text: string,
  target: string,
  title = "",
): string {
  const goal = target.trim();
  const words = text.trim();
  if (kind === "wiki" && !/^[a-z][a-z\d+.-]*:/i.test(goal))
    return `[[${goal}${words && words !== goal ? `|${words}` : ""}]]`;
  if (!words && !title && /^https?:\/\/[^\s()<>]+$/i.test(goal)) return goal;
  const address = /^[a-z][a-z\d+.-]*:/i.test(goal)
    ? /[\s()]/.test(goal)
      ? `<${goal}>`
      : goal
    : /%[\da-f]{2}/i.test(goal)
      ? goal
      : linkTarget(goal);
  return `[${words || goal}](${address}${title})`;
}

/** Whether a place is in a table, where a bar would start another cell. */
export function isInTable({ doc }: EditorState, position: number): boolean {
  const { number } = doc.lineAt(position);
  const isDivider = (line: number) =>
    line <= doc.lines && tableAlignments(doc.line(line).text) !== null;
  if (!doc.line(number).text.includes("|")) return false;
  if (isDivider(number + 1)) return true;
  for (let line = number - 1; line > 1; line -= 1) {
    if (isDivider(line)) return true;
    if (!doc.line(line).text.includes("|")) return false;
  }
  return false;
}

const setPopup = StateEffect.define<{ at: number; edit: boolean } | null>();

const popup = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, transaction) {
    for (const effect of transaction.effects)
      if (effect.is(setPopup)) {
        const here =
          effect.value && linkHere(transaction.state, effect.value.at);
        return here ? tooltip(here, effect.value?.edit ?? false) : null;
      }
    if (transaction.docChanged) return null;
    if (!transaction.selection) return value;
    const { main } = transaction.state.selection;
    if (
      !main.empty ||
      transaction.annotation(Transaction.userEvent) !== "select.pointer"
    )
      return null;
    const here = linkHere(transaction.state, main.head);
    // The place right after a link is for more text.
    return here && main.head < here.to ? tooltip(here, false) : null;
  },
  provide: (field) => showTooltip.from(field),
});

const tooltip = (here: LinkHere, edit: boolean): Tooltip => ({
  pos: here.from,
  end: here.to,
  above: false,
  create: (view) => popupView(view, here, edit),
});

function popupView(
  view: EditorView,
  here: LinkHere,
  edit: boolean,
): TooltipView {
  const dom = document.createElement("div");
  dom.className = "cm-copper-link-popup";
  dom.setAttribute("role", "dialog");
  dom.setAttribute("aria-label", "Link");
  const close = () => {
    view.dispatch({ effects: setPopup.of(null) });
    view.focus();
  };
  const button = (label: string, run: () => void) => {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.onclick = run;
    return element;
  };
  const replace = (written: string) => {
    if (view.state.readOnly) return;
    const insert = isInTable(view.state, here.from)
      ? cellSource(written)
      : written;
    view.dispatch({
      changes: { from: here.from, to: here.to, insert },
      selection: { anchor: here.from + insert.length },
      userEvent: "input.link",
    });
    view.focus();
  };
  const draw = () => {
    const address = document.createElement("span");
    address.textContent = here.target;
    address.title = here.target;
    dom.replaceChildren(
      address,
      ...(view.state.facet(linkOpener).length
        ? [
            button("Open", () => {
              close();
              view.state.facet(linkOpener)[0](here.link);
            }),
          ]
        : []),
      ...(view.state.readOnly ? [] : [button("Edit", form)]),
      button("Copy", () => {
        void navigator.clipboard.writeText(here.target);
        close();
      }),
      ...(view.state.readOnly
        ? []
        : [
            button("Remove", () =>
              replace(here.text || here.target.replace(/^#/, "")),
            ),
          ]),
    );
  };
  const form = () => {
    const element = document.createElement("form");
    const field = (label: string, value: string) => {
      const holder = document.createElement("label");
      const input = document.createElement("input");
      input.value = value;
      input.spellcheck = false;
      holder.append(label, input);
      element.append(holder);
      return input;
    };
    const text = field("Text", here.text);
    const target = field(
      here.link.kind === "wiki" ? "Note" : "Address",
      here.target,
    );
    const save = button("Save", () => undefined);
    save.type = "submit";
    element.append(save);
    element.onsubmit = (event) => {
      event.preventDefault();
      if (target.value.trim())
        replace(
          linkSource(here.link.kind, text.value, target.value, here.title),
        );
    };
    dom.replaceChildren(element);
    target.focus();
    target.select();
  };
  dom.onkeydown = (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };
  draw();
  return { dom, mount: edit ? form : undefined, overlap: true };
}

/** Changes the link at the cursor from the keyboard. */
export function editLinkHere(view: EditorView): boolean {
  const at = view.state.selection.main.head;
  if (view.state.readOnly || !linkHere(view.state, at)) return false;
  view.dispatch({ effects: setPopup.of({ at, edit: true }) });
  return true;
}

export const linkPopup = [
  popup,
  EditorView.domEventHandlers({
    blur(event, view) {
      const next = event.relatedTarget;
      if (
        view.state.field(popup, false) &&
        !(next instanceof Element && next.closest(".cm-copper-link-popup"))
      )
        window.setTimeout(() => {
          if (
            view.dom.isConnected &&
            !view.dom.contains(document.activeElement)
          )
            view.dispatch({ effects: setPopup.of(null) });
        });
      return false;
    },
  }),
  EditorView.theme({
    ".cm-tooltip.cm-copper-link-popup, .cm-copper-link-popup": {
      display: "flex",
      maxWidth: "min(440px, 90vw)",
      alignItems: "center",
      gap: "2px",
      border: "1px solid var(--border-strong)",
      borderRadius: "9px",
      padding: "4px 6px 4px 12px",
      background: "var(--elevated-bg)",
      boxShadow: "0 8px 26px rgba(28, 27, 25, 0.16)",
      fontFamily: "var(--font-sans, sans-serif)",
      fontSize: "12.5px",
    },
    ".cm-copper-link-popup > span": {
      minWidth: "0",
      marginInlineEnd: "8px",
      overflow: "hidden",
      color: "var(--text-tertiary)",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
    ".cm-copper-link-popup button": {
      flex: "none",
      borderRadius: "6px",
      padding: "4px 8px",
      color: "var(--accent)",
    },
    ".cm-copper-link-popup button:hover": { background: "var(--hover-bg)" },
    ".cm-copper-link-popup form": {
      display: "flex",
      flexWrap: "wrap",
      alignItems: "end",
      gap: "8px",
      padding: "4px 0",
    },
    ".cm-copper-link-popup label": {
      display: "grid",
      gap: "3px",
      color: "var(--text-tertiary)",
      fontSize: "11px",
    },
    ".cm-copper-link-popup input": {
      width: "170px",
      border: "1px solid var(--border-subtle)",
      borderRadius: "6px",
      padding: "4px 7px",
      background: "var(--editor-bg)",
      color: "var(--text-primary)",
      font: "12.5px var(--font-sans, sans-serif)",
    },
  }),
];
