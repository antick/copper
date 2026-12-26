/** Shows a note, a section or a paragraph of it inside another note. */

import { type QueryClient, QueryObserver } from "@tanstack/react-query";
import {
  EMBED_DEPTH,
  embedTarget,
  notePart,
} from "@/features/embeds/note-part";
import { copper } from "@/lib/copper";
import { fileStem } from "@/lib/paths";
import "./embed.css";

export interface EmbedContext {
  vaultId: string;
  /** Vault path of the note that shows the embed. */
  path: string;
  client: QueryClient;
  /** Vault path of a named note. */
  resolve: (note: string) => Promise<string | null | undefined>;
  /** Opens a note at a heading or a paragraph. */
  open: (path: string, part: string) => void;
  /** Address of an image that a note shows. */
  image: (path: string, ref: string) => Promise<string | undefined>;
  /** Called after the size changed. */
  resized?: () => void;
}

export interface EmbedView {
  dom: HTMLElement;
  destroy: () => void;
}

const say = (host: HTMLElement, text: string) => {
  const line = document.createElement("p");
  line.className = "note-embed-message";
  line.textContent = text;
  host.replaceChildren(line);
};

export function noteEmbed(
  target: string,
  context: EmbedContext,
  trail: readonly string[] = [context.path],
): EmbedView {
  const { note, part } = embedTarget(target);
  const dom = document.createElement("section");
  dom.className = "note-embed";
  dom.dataset.target = target;
  dom.setAttribute("aria-label", `From ${target}`);
  const body = document.createElement("div");
  body.className = "note-embed-body";
  const source = document.createElement("button");
  source.type = "button";
  source.className = "note-embed-source";
  source.textContent = target
    .replace(/^#\^?/, "")
    .replace("#^", " › ")
    .replace("#", " › ");
  dom.append(body, source);
  const from = trail.at(-1) ?? context.path;
  let live = true;
  let stopContent: () => void = () => undefined;
  let unsubscribe: () => void = () => undefined;

  void (async () => {
    const path = note ? await context.resolve(note) : from;
    if (!live) return;
    if (!path) {
      source.remove();
      say(body, `There is no note named “${note}”.`);
      context.resized?.();
      return;
    }
    source.textContent = [fileStem(path), part.replace(/^\^.*/, "")]
      .filter(Boolean)
      .join(" › ");
    source.setAttribute("aria-label", `Open ${source.textContent}`);
    source.onclick = () => context.open(path, part);
    // A section of the note itself is fine once. More of it would never end.
    const again = trail.filter((item) => item === path).length;
    if (
      trail.length > EMBED_DEPTH ||
      again > (part && trail.length === 1 ? 1 : 0)
    ) {
      body.remove();
      dom.classList.add("note-embed-link");
      context.resized?.();
      return;
    }
    const observer = new QueryObserver(context.client, {
      queryKey: ["vault", context.vaultId, "notes", "embed", path],
      queryFn: () => copper.properties.read(context.vaultId, path),
      select: ({ body }) => body,
    });
    let turn = 0;
    let shown: string | null | undefined;
    const show = async (written: string | undefined, failed: boolean) => {
      if (written === undefined && !failed) return;
      const text = written === undefined ? null : notePart(written, part);
      if (text === shown) return;
      shown = text;
      const at = ++turn;
      if (text === null) {
        stopContent();
        stopContent = () => undefined;
        say(
          body,
          failed
            ? "This note can’t be read."
            : part.startsWith("^")
              ? "This paragraph is no longer in the note."
              : `There is no heading “${part}” in this note.`,
        );
      } else {
        // The renderer brings the formula and code modules with it.
        const { fillEmbed } = await import("@/features/embeds/embed-content");
        if (!live || at !== turn) return;
        stopContent();
        stopContent = fillEmbed(body, text, path, context, trail);
      }
      context.resized?.();
    };
    unsubscribe = observer.subscribe((result) => {
      void show(result.data, result.isError);
    });
    const now = observer.getCurrentResult();
    void show(now.data, now.isError);
  })().catch((cause: unknown) => {
    if (live) say(body, cause instanceof Error ? cause.message : String(cause));
  });

  return {
    dom,
    destroy() {
      live = false;
      unsubscribe();
      stopContent();
    },
  };
}
