/** Shows a note, a section or a paragraph of it inside another note. */

import { type QueryClient, QueryObserver } from "@tanstack/react-query";
import {
  EMBED_DEPTH,
  embedTarget,
  notePart,
} from "@/features/embeds/note-part";
import { copper } from "@/lib/copper";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import { kindOfName } from "../../../shared/file-kinds";
import "./embed.css";

export interface EmbedContext {
  vaultId: string;
  /** Vault path of the note that shows the embed. */
  path: string;
  client: QueryClient;
  /** Vault path of a named note. */
  resolve: (note: string) => Promise<string | null | undefined>;
  /** Vault path of a linked file that is not a note. */
  file: (from: string, name: string) => Promise<string | undefined>;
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

/** A note, and its part that is shown. Null when there is none. */
interface Found {
  path: string | null;
  text: string | null;
}

const say = (host: HTMLElement, text: string) => {
  const line = document.createElement("p");
  line.className = "note-embed-message";
  line.textContent = text;
  host.replaceChildren(line);
};

/** Shows a file that is not a note. Its module brings the viewers with it. */
function fileEmbed(
  name: string,
  part: string,
  context: EmbedContext,
  trail: readonly string[],
): EmbedView {
  const dom = document.createElement("div");
  let inner: EmbedView | undefined;
  let live = true;
  void Promise.all([
    import("@/features/embeds/file-embed"),
    import("@/features/embeds/react-view"),
    import("react"),
  ]).then(
    ([{ FileEmbed }, { reactView }, { createElement }]) => {
      if (!live) return;
      inner = reactView(
        context.client,
        createElement(FileEmbed, {
          vaultId: context.vaultId,
          from: trail.at(-1) ?? context.path,
          name,
          part,
          note: {
            find: context.resolve,
            show: () =>
              noteEmbed(part ? `${name}#${part}` : name, context, trail, true),
          },
          onOpen: (path, page) =>
            context.open(path, page ? `page=${page}` : ""),
        }),
        context.resized,
      );
      dom.replaceChildren(inner.dom);
      context.resized?.();
    },
    (cause: unknown) => {
      if (live) say(dom, messageOf(cause));
    },
  );
  return {
    dom,
    destroy() {
      live = false;
      inner?.destroy();
    },
  };
}

export function noteEmbed(
  target: string,
  context: EmbedContext,
  trail: readonly string[] = [context.path],
  /** There is no file with this name, so it is a note such as "Node.js". */
  isNote = false,
): EmbedView {
  const { note, part } = embedTarget(target);
  const kind = note && !isNote ? kindOfName(note) : undefined;
  if (kind && kind !== "markdown") return fileEmbed(note, part, context, trail);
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

  let turn = 0;
  let shown: string | undefined;
  /** The note that the button leads to, and whether its text is left out. */
  let led: { path: string; ends: boolean } | undefined;
  const message = (text: string) => {
    stopContent();
    stopContent = () => undefined;
    say(body, text);
  };

  /** Shows which note it is. False when it would repeat a note without end. */
  function lead(path: string) {
    if (led?.path === path) return !led.ends;
    source.textContent = [fileStem(path), part.replace(/^\^.*/, "")]
      .filter(Boolean)
      .join(" › ");
    source.setAttribute("aria-label", `Open ${source.textContent}`);
    source.onclick = () => context.open(path, part);
    // A section of the note itself is fine once. More of it would never end.
    const again = trail.filter((item) => item === path).length;
    const ends =
      trail.length > EMBED_DEPTH ||
      again > (part && trail.length === 1 ? 1 : 0);
    led = { path, ends };
    dom.classList.toggle("note-embed-link", ends);
    dom.replaceChildren(...(ends ? [source] : [body, source]));
    return !ends;
  }

  async function show(found: Found | undefined, failed: boolean) {
    if (!live || (!found && !failed)) return;
    // The last text stays in memory, also after its note is gone.
    const now = failed ? undefined : found;
    const state = JSON.stringify([now?.path, now?.text]);
    if (state === shown) return;
    shown = state;
    const at = ++turn;
    if (!now) {
      led = undefined;
      dom.classList.remove("note-embed-link");
      dom.replaceChildren(body, source);
      message("This note can’t be read.");
    } else if (now.path === null) {
      led = undefined;
      dom.classList.remove("note-embed-link");
      dom.replaceChildren(body);
      message(`There is no note named “${note}”.`);
    } else if (!lead(now.path)) {
      stopContent();
      stopContent = () => undefined;
    } else if (now.text === null)
      message(
        part.startsWith("^")
          ? "This paragraph is no longer in the note."
          : `There is no heading “${part}” in this note.`,
      );
    else {
      // The renderer brings the formula and code modules with it.
      const { fillEmbed } = await import("@/features/embeds/embed-content");
      if (!live || at !== turn) return;
      stopContent();
      stopContent = fillEmbed(body, now.text, now.path, context, trail);
    }
    context.resized?.();
  }

  // Every change of the notes asks again, so a note that comes, moves or goes
  // away is noticed too.
  const observer = new QueryObserver(context.client, {
    queryKey: [
      "vault",
      context.vaultId,
      "notes",
      "embed",
      note ? "name" : "path",
      note || from,
    ],
    queryFn: async () => {
      const path = note ? await context.resolve(note) : from;
      if (!path) return { path: null, body: "" };
      return {
        path,
        body: (await copper.properties.read(context.vaultId, path)).body,
      };
    },
    select: ({ path, body }): Found => ({
      path,
      text: path === null ? null : notePart(body, part),
    }),
  });
  const update = ({ data, isError }: { data?: Found; isError: boolean }) =>
    void show(data, isError).catch((cause: unknown) => {
      if (live) say(body, messageOf(cause));
    });
  const unsubscribe = observer.subscribe(update);
  update(observer.getCurrentResult());

  return {
    dom,
    destroy() {
      live = false;
      unsubscribe();
      stopContent();
    },
  };
}
