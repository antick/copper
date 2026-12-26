import {
  closeHoverTooltips,
  type EditorView,
  hoverTooltip,
} from "@codemirror/view";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import {
  type EditorLink,
  linkRangeAt,
} from "@/features/editor/extensions/link-clicks";

export interface LinkPreview {
  vaultId: string;
  path: string;
  heading: string;
  title: string;
  /** Folder of the note, or empty at the Vault root. */
  folder: string;
  body: DocumentFragment;
}

const HOVER_MS = 450;

export const PREVIEW_ACTION = "copper:link-preview";
export interface PreviewAction {
  preview: LinkPreview;
  action: "pin" | "side";
  left: number;
  top: number;
}

export function previewDom(preview: LinkPreview, close: () => void) {
  const dom = document.createElement("div");
  dom.className = "copper-link-preview";
  let folder: HTMLElement | undefined;
  if (preview.folder) {
    folder = document.createElement("div");
    folder.className = "copper-link-preview-folder";
    folder.textContent = preview.folder;
  }
  const title = document.createElement("div");
  title.className = "copper-link-preview-title";
  title.textContent = preview.title;
  const body = document.createElement("div");
  body.className = "copper-link-preview-body";
  body.append(preview.body.cloneNode(true));
  const actions = document.createElement("div");
  actions.className = "copper-preview-actions";
  for (const [action, label] of [
    ["pin", "Pin preview"],
    ["side", "Open to the side"],
  ] as const) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onmousedown = (event) => event.preventDefault();
    button.onclick = () => {
      const { left, top } = dom.getBoundingClientRect();
      window.dispatchEvent(
        new CustomEvent<PreviewAction>(PREVIEW_ACTION, {
          detail: { preview, action, left, top },
        }),
      );
      close();
    };
    actions.append(button);
  }
  dom.append(actions);
  if (folder) dom.append(folder);
  dom.append(title, body);
  return dom;
}

/** Shows the start of a linked note while the pointer rests on its link. */
export function linkPreviews(
  load: (link: EditorLink) => Promise<LinkPreview | null>,
) {
  return hoverTooltip(
    async (view: EditorView, pos: number) => {
      if (isPosInFence(view.state.doc, pos, fenceBlocksOf(view.state)))
        return null;
      const line = view.state.doc.lineAt(pos);
      const found = linkRangeAt(line.text, pos - line.from);
      if (!found || found.link.kind === "url") return null;
      // A link that leads nowhere has no preview. Clicking it says why.
      const preview = await load(found.link).catch(() => null);
      if (!preview) return null;
      return {
        pos: line.from + found.from,
        end: line.from + found.to,
        create: () => ({
          dom: previewDom(preview, () =>
            view.dispatch({ effects: closeHoverTooltips }),
          ),
        }),
      };
    },
    { hoverTime: HOVER_MS, hideOnChange: true },
  );
}
