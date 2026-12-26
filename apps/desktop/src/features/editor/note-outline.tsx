import type { EditorView } from "@codemirror/view";
import * as Popover from "@radix-ui/react-popover";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  editorHeadingResolver,
  goToHeading,
  headingAt,
  type NoteHeading,
  noteHeadings,
} from "@/features/editor/extensions/note-headings";
import { OUTLINE_EVENT } from "@/features/editor/outline-event";
import { copper } from "@/lib/copper";
import { BacklinkButton } from "../backlinks/backlink-button";
import { fileKeys } from "./file-keys";
import { SECTION_JUMP } from "./reading-location";

const MAX_TICKS = 40;

/** Short lines at the edge of a note, one for each heading. */
export function NoteOutline({
  view,
  vaultId,
  path,
  onOpen,
}: {
  view: EditorView;
  vaultId: string;
  path: string;
  onOpen?: (path: string) => void;
}) {
  const links = useQuery({
    queryKey: fileKeys.backlinks(vaultId, path),
    queryFn: () => copper.backlinks.list(vaultId, path),
  });
  const [headings, setHeadings] = useState<NoteHeading[]>(() =>
    noteHeadings(view.state),
  );
  const resolveHeading = useMemo(
    () => editorHeadingResolver(view.state, headings),
    [view, headings],
  );
  const references = new Map<number, NonNullable<typeof links.data>>();
  for (const link of links.data ?? []) {
    if (!link.targetHeading) continue;
    const heading = resolveHeading(link.targetHeading);
    if (!heading) continue;
    const group = references.get(heading.from) ?? [];
    group.push(link);
    references.set(heading.from, group);
  }
  const [active, setActive] = useState<number>();
  const list = useRef(headings);
  list.current = headings;

  useEffect(() => {
    let timer = 0;
    let frame = 0;
    const read = () => setHeadings(noteHeadings(view.state));
    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, 200);
    };
    const follow = () => {
      frame = 0;
      const { scrollTop } = view.scrollDOM;
      const top = view.lineBlockAtHeight(scrollTop + 24).from;
      setActive((headingAt(list.current, top) ?? list.current[0])?.from);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(follow);
    };
    read();
    onScroll();
    view.dom.addEventListener(OUTLINE_EVENT, onChange);
    view.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      view.dom.removeEventListener(OUTLINE_EVENT, onChange);
      view.scrollDOM.removeEventListener("scroll", onScroll);
    };
  }, [view]);

  if (!headings.length || (headings.length < 2 && !references.size))
    return null;
  const top = Math.min(...headings.map(({ level }) => level));
  const current = headings.some(({ from }) => from === active)
    ? active
    : headings[0]?.from;
  return (
    <nav className="copper-note-outline" aria-label="Note outline">
      <div className="copper-note-outline-ticks" aria-hidden="true">
        {headings.slice(0, MAX_TICKS).map((heading) => (
          <i
            key={heading.from}
            data-level={Math.min(heading.level - top, 2)}
            data-active={heading.from === current || undefined}
          />
        ))}
      </div>
      <ol className="copper-menu">
        {headings.map((heading) => {
          const sources = references.get(heading.from);
          return (
            <li key={heading.from} style={{ display: "flex" }}>
              <button
                type="button"
                className="copper-menu-item"
                aria-current={heading.from === current ? "location" : undefined}
                style={{
                  paddingLeft: 8 + Math.min(heading.level - top, 3) * 12,
                }}
                onClick={() => {
                  // A heading can have moved since the list was read.
                  const currentHeadings = noteHeadings(view.state);
                  const at =
                    currentHeadings.find(
                      ({ from, text }) =>
                        from === heading.from && text === heading.text,
                    ) ??
                    currentHeadings.find(({ text }) => text === heading.text);
                  if (at) {
                    window.dispatchEvent(
                      new CustomEvent(SECTION_JUMP, {
                        detail: { vault: vaultId, path },
                      }),
                    );
                    goToHeading(view, at.from);
                  }
                }}
              >
                {heading.text}
              </button>
              {sources && (
                <Popover.Root>
                  <Popover.Trigger
                    className="copper-reference-count"
                    aria-label={`${sources.length} reference${sources.length === 1 ? "" : "s"} to ${heading.text}`}
                  >
                    {sources.length}
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      side="left"
                      className="copper-menu copper-heading-references"
                      aria-label={`References to ${heading.text}`}
                      collisionPadding={10}
                    >
                      {sources.map((link) => (
                        <BacklinkButton
                          key={JSON.stringify(link)}
                          vaultId={vaultId}
                          link={link}
                          onOpen={onOpen}
                        />
                      ))}
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
