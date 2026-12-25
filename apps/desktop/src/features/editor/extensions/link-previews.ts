import { type EditorView, hoverTooltip } from "@codemirror/view";
import {
  fenceBlocksOf,
  isPosInFence,
} from "@/features/editor/extensions/fence-blocks";
import {
  type EditorLink,
  linkRangeAt,
} from "@/features/editor/extensions/link-clicks";

export interface LinkPreview {
  title: string;
  /** Folder of the note, or empty at the Vault root. */
  folder: string;
  body: DocumentFragment;
}

const HOVER_MS = 450;

function previewDom(preview: LinkPreview) {
  const dom = document.createElement("div");
  dom.className = "copper-link-preview";
  if (preview.folder) {
    const folder = document.createElement("div");
    folder.className = "copper-link-preview-folder";
    folder.textContent = preview.folder;
    dom.append(folder);
  }
  const title = document.createElement("div");
  title.className = "copper-link-preview-title";
  title.textContent = preview.title;
  const body = document.createElement("div");
  body.className = "copper-link-preview-body";
  body.append(preview.body);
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
        create: () => ({ dom: previewDom(preview) }),
      };
    },
    { hoverTime: HOVER_MS, hideOnChange: true },
  );
}
