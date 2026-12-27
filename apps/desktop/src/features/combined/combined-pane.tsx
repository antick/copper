import { EditorView } from "@codemirror/view";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  FileDown,
  FileText,
  IndentDecrease,
  IndentIncrease,
  X,
} from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { CopperEditor } from "@/features/editor/copper-editor";
import { fileKeys } from "@/features/editor/file-keys";
import { noteFinder } from "@/features/editor/note-finder";
import { loadNoteLinks, noteLinks } from "@/features/editor/note-links";
import { useVaultTree } from "@/features/file-tree/queries";
import {
  collectSupportedFilePaths,
  type FileTreeNode,
} from "@/features/file-tree/types";
import { changeNote } from "@/features/library/change-note";
import { useNoteList } from "@/features/search/queries";
import { vaultKeys } from "@/features/vault/queries";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import { indexSavedFile } from "@/lib/copper/index-saved";
import { messageOf } from "@/lib/message-of";
import { fileStem, noteLink } from "@/lib/paths";
import { countWords } from "../../../shared/count-words";
import { fitsWikiLink } from "../../../shared/note-links";
import {
  addPart,
  COMBINED,
  indentPart,
  movePart,
  type NotePart,
  noteParts,
  relinkPart,
  removePart,
  renamePart,
  siblingOf,
} from "../../../shared/note-parts";
import { resolveVaultPath } from "../../../shared/vault-links";
import "./combined.css";

const DRAG = "application/x-copper-note-part";
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const isCombined = (contents: string) =>
  new RegExp(`^${COMBINED}:\\s*true\\s*$`, "m").test(
    FRONTMATTER.exec(contents)?.[1] ?? "",
  );
const readFile = (vaultId: string, path: string) => ({
  queryKey: fileKeys.detail(vaultId, path),
  queryFn: () => copper.files.read(vaultId, path),
});

interface CombinedProps {
  vaultId: string;
  path: string;
  focused: boolean;
  livePreview: boolean;
  onOpen: (path: string) => void;
}

/** The editor of a note, or all notes that it lists when it is `combined`. */
export function CombinedPane({
  editor,
  ...props
}: CombinedProps & { editor: ReactNode }) {
  const { data } = useQuery(readFile(props.vaultId, props.path));
  const combined = data ? isCombined(data[0]) : false;
  const [list, setList] = useState(false);
  return (
    <>
      {combined ? (
        <fieldset className="copper-file-view-switch copper-combined-switch">
          <legend className="sr-only">Show this note as</legend>
          {[false, true].map((one) => (
            <button
              key={String(one)}
              type="button"
              aria-pressed={list === one}
              onClick={() => setList(one)}
            >
              {one ? "List" : "One page"}
            </button>
          ))}
        </fieldset>
      ) : null}
      {combined && !list && data ? (
        <CombinedPage {...props} contents={data[0]} />
      ) : (
        editor
      )}
    </>
  );
}

type Shown = NotePart & {
  at: number;
  path?: string;
  /** Why there is no editor. */
  reason?: "plan" | "missing" | "again" | "self";
};

/** Vault path of a part whose link is a path. */
const placeOf = ({ relative, target }: NotePart, list: string) =>
  relative && target
    ? resolveVaultPath(list.split("/").slice(0, -1).join("/"), target)
    : null;

function CombinedPage({
  vaultId,
  path,
  contents,
  focused,
  livePreview,
  onOpen,
}: CombinedProps & { contents: string }) {
  const queryClient = useQueryClient();
  const tree = useVaultTree(vaultId);
  const notes = useNoteList(vaultId, "all", "");
  const page = useRef<HTMLDivElement>(null);
  const outline = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState("");
  const [over, setOver] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  /** Label of the part that was moved last. */
  const moved = useRef<string>(undefined);
  const parts = useMemo(() => {
    const find = noteFinder(tree.data, notes.data);
    const known = new Set([
      ...collectSupportedFilePaths(tree.data),
      ...notes.data.map((note) => note.path),
    ]);
    const seen = new Set<string>();
    return noteParts(contents).map((part, at): Shown => {
      const place = placeOf(part, path);
      const found = place
        ? [place].find((note) => known.has(note))
        : part.target
          ? find(part.target)
          : undefined;
      const reason = !part.target
        ? "plan"
        : !found
          ? "missing"
          : found === path
            ? "self"
            : seen.has(found)
              ? "again"
              : undefined;
      if (found) seen.add(found);
      return { ...part, at, path: found, reason };
    });
  }, [contents, tree.data, notes.data, path]);
  const shown = parts.filter((part) => part.path && !part.reason);
  const texts = useQueries({
    queries: shown.map((part) => readFile(vaultId, part.path ?? "")),
  });
  const titled = new Set(
    shown.flatMap((part, at) =>
      /^\s*# /.test((texts[at]?.data?.[0] ?? "").replace(FRONTMATTER, ""))
        ? [part.at]
        : [],
    ),
  );
  const words = new Map(
    shown.map((part, at) => [
      part.path,
      countWords((texts[at]?.data?.[0] ?? "").replace(FRONTMATTER, "")),
    ]),
  );
  const total = [...words.values()].reduce((sum, count) => sum + count, 0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the list has its new order
  useEffect(() => {
    const at = parts.findIndex(({ label }) => label === moved.current);
    if (at < 0) return;
    moved.current = undefined;
    outline.current?.querySelector<HTMLElement>(`[data-part="${at}"]`)?.focus();
  }, [contents]);

  /** Writes the list. The focus stays on the part that moved. */
  async function edit(
    change: (contents: string) => string,
    follow?: Pick<NotePart, "label">,
  ) {
    if (busy) return;
    setBusy(true);
    try {
      moved.current = follow?.label;
      await changeNote(queryClient, vaultId, path, change);
    } catch (cause) {
      showNotice({ text: `Couldn’t change the list: ${messageOf(cause)}` });
    } finally {
      setBusy(false);
    }
  }
  function move(part: Shown, by: -1 | 1) {
    const to = siblingOf(parts, part.at, by);
    if (to >= 0)
      void edit(
        (text) => movePart(text, part.at, to, by < 0 ? "before" : "after"),
        part,
      );
  }
  const indent = (part: Shown, by: -1 | 1) =>
    void edit((text) => indentPart(text, part.at, by), part);
  function onKeyDown(event: KeyboardEvent, part: Shown) {
    if (!event.altKey) return;
    const { key } = event;
    if (key === "ArrowUp" || key === "ArrowDown")
      move(part, key === "ArrowUp" ? -1 : 1);
    else if (key === "ArrowLeft" || key === "ArrowRight")
      indent(part, key === "ArrowLeft" ? -1 : 1);
    else return;
    event.preventDefault();
  }
  const sectionOf = (part: Shown) =>
    page.current?.querySelector<HTMLElement>(`[data-section="${part.at}"]`);

  async function create(part: Shown) {
    // A link can name a folder. Without one, the note goes beside the list.
    const linked = part.relative ? placeOf(part, path) : part.target;
    const names = (linked?.replace(/\.md$/i, "").split("/") ?? [part.label])
      .map((name) => name.replace(/[\s\\/:*?"<>|#^[\]]+/g, " ").trim())
      .filter((name) => name && !/^\.+$/.test(name));
    const file = names.at(-1);
    if (!file) return;
    const place = names.join("/");
    const folder = path.split("/").slice(0, -1).join("/");
    const whole = names.length > 1 || !folder || part.relative;
    const created = `${whole ? "" : `${folder}/`}${place}.md`;
    try {
      await copper.files.createFile(vaultId, created, "");
      await indexSavedFile(vaultId, created);
      await queryClient.invalidateQueries({ queryKey: ["vault", vaultId] });
    } catch (cause) {
      showNotice({ text: `Couldn’t create the note: ${messageOf(cause)}` });
      return;
    }
    if (!part.target) {
      const files = collectSupportedFilePaths(
        queryClient.getQueryData<FileTreeNode>(vaultKeys.tree(vaultId)),
      );
      const links = await loadNoteLinks(vaultId, [...files, created]).catch(
        () => noteLinks([]),
      );
      const link = links.write(path, created);
      await edit((text) => renamePart(text, part.at, link));
    }
    // A file name can’t hold every sign that a link can.
    else if (part.relative) {
      if (created !== linked)
        await edit((text) =>
          relinkPart(text, part.at, noteLink(created, path)),
        );
    } else if (part.target.replace(/\.md$/i, "") !== place)
      await edit((text) =>
        relinkPart(text, part.at, `[[${place}|${part.label}]]`),
      );
  }

  return (
    <div className="copper-combined">
      <nav aria-label="Notes on this page">
        <p role="status">
          {total.toLocaleString()} words in {shown.length}{" "}
          {shown.length === 1 ? "note" : "notes"}
        </p>
        <ol ref={outline}>
          {parts.map((part) => (
            <li
              key={`${part.at}:${part.label}`}
              data-active={active === part.path || undefined}
              data-over={
                over.startsWith(`${part.at}:`) ? over.split(":")[1] : undefined
              }
              onDragOver={(event) => {
                if (!event.dataTransfer.types.includes(DRAG)) return;
                event.preventDefault();
                const box = event.currentTarget.getBoundingClientRect();
                setOver(
                  `${part.at}:${event.clientY < box.top + box.height / 2 ? "before" : "after"}`,
                );
              }}
              onDragLeave={() => setOver("")}
              onDrop={(event) => {
                event.preventDefault();
                const from = Number(event.dataTransfer.getData(DRAG));
                const place = over.endsWith("after") ? "after" : "before";
                setOver("");
                void edit(
                  (text) => movePart(text, from, part.at, place),
                  parts[from],
                );
              }}
            >
              <button
                type="button"
                data-part={part.at}
                data-plan={part.reason === "plan" || undefined}
                draggable
                style={{ paddingLeft: 8 + part.depth * 14 }}
                title="Drag it, or hold Alt and press an arrow key"
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData(DRAG, String(part.at));
                }}
                onKeyDown={(event) => onKeyDown(event, part)}
                onClick={() =>
                  sectionOf(part)?.scrollIntoView({ block: "start" })
                }
              >
                <span>{part.label}</span>
                <small>
                  {part.reason
                    ? part.reason === "plan"
                      ? "planned"
                      : ""
                    : words.get(part.path)?.toLocaleString()}
                </small>
              </button>
            </li>
          ))}
        </ol>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const text = name.trim();
            if (!text) return;
            const known = noteFinder(tree.data, notes.data)(text);
            // A name such as “C# basics” can't stand in a wiki link.
            const odd = fitsWikiLink(text)
              ? undefined
              : notes.data.find(({ path: note }) => fileStem(note) === text);
            setName("");
            void edit((list) =>
              addPart(
                list,
                odd
                  ? noteLink(odd.path, path)
                  : known && fitsWikiLink(text)
                    ? `[[${text}]]`
                    : text,
              ),
            );
          }}
        >
          <input
            aria-label="Add a note or a plan"
            placeholder="Add a note or a plan"
            list="copper-combined-names"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <datalist id="copper-combined-names">
            {notes.data.slice(0, 500).map(({ path: note }) => (
              <option key={note} value={fileStem(note)} />
            ))}
          </datalist>
        </form>
        <div className="copper-combined-export">
          <button
            type="button"
            className="copper-text-button"
            disabled={!shown.length}
            onClick={() =>
              requestApp("export-notes", {
                title: fileStem(path),
                parts: shown.map((part) => ({
                  path: part.path ?? "",
                  label: part.label,
                })),
              })
            }
          >
            <FileDown size={13} aria-hidden /> Export…
          </button>
        </div>
      </nav>
      <div className="copper-combined-page" ref={page}>
        {parts.length ? null : (
          <p className="copper-empty">
            Add notes to the list. They show here as one page.
          </p>
        )}
        {parts.map((part) => (
          <section
            key={part.path && !part.reason ? part.path : `${part.at}`}
            data-section={part.at}
            aria-label={part.label}
            onFocusCapture={() => setActive(part.path ?? "")}
            onKeyDown={(event) => crossSections(event, page.current)}
          >
            <header>
              <h2
                data-depth={Math.min(part.depth, 3)}
                data-titled={titled.has(part.at) || undefined}
              >
                {part.label}
              </h2>
              <PartTools
                part={part}
                parts={parts}
                busy={busy}
                onMove={(by) => move(part, by)}
                onIndent={(by) => indent(part, by)}
                onOpen={() => part.path && onOpen(part.path)}
                onRemove={() => void edit((text) => removePart(text, part.at))}
              />
            </header>
            {part.path && !part.reason ? (
              <LazyEditor
                vaultId={vaultId}
                path={part.path}
                livePreview={livePreview}
                focused={focused && active === part.path}
                onOpen={onOpen}
              />
            ) : (
              <p className="copper-combined-empty">
                {part.reason === "again"
                  ? "This note is already on the page."
                  : part.reason === "self"
                    ? "This is the list itself."
                    : part.reason === "missing"
                      ? "There is no note with this name. "
                      : "Only a plan so far. "}
                {part.reason === "plan" || part.reason === "missing" ? (
                  <button
                    type="button"
                    className="copper-text-button"
                    disabled={busy}
                    onClick={() => void create(part)}
                  >
                    Create the note
                  </button>
                ) : null}
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function PartTools({
  part,
  parts,
  busy,
  onMove,
  onIndent,
  onOpen,
  onRemove,
}: {
  part: Shown;
  parts: readonly Shown[];
  busy: boolean;
  onMove: (by: -1 | 1) => void;
  onIndent: (by: -1 | 1) => void;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const before = siblingOf(parts, part.at, -1) >= 0;
  const tools = [
    ["Move up", ArrowUp, () => onMove(-1), before],
    [
      "Move down",
      ArrowDown,
      () => onMove(1),
      siblingOf(parts, part.at, 1) >= 0,
    ],
    ["Put under the note above", IndentIncrease, () => onIndent(1), before],
    ["Move out", IndentDecrease, () => onIndent(-1), part.depth > 0],
    ["Open on its own", FileText, onOpen, Boolean(part.path)],
    ["Take off this page", X, onRemove, true],
  ] as const;
  return (
    <div className="copper-combined-tools">
      {tools.map(([label, Icon, run, possible]) => (
        <Tooltip key={label} content={label}>
          <IconButton
            label={`${label}: ${part.label}`}
            disabled={busy || !possible}
            onClick={run}
          >
            <Icon size={14} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
      ))}
    </div>
  );
}

/** Up and down go on in the next note at the end of one. */
function crossSections(event: KeyboardEvent, page: HTMLElement | null) {
  if (
    (event.key !== "ArrowDown" && event.key !== "ArrowUp") ||
    event.altKey ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey ||
    !page
  )
    return;
  const element = (event.target as HTMLElement).closest<HTMLElement>(
    ".cm-editor",
  );
  const view = element && EditorView.findFromDOM(element);
  if (!view?.hasFocus) return;
  const { main } = view.state.selection;
  const down = event.key === "ArrowDown";
  if (main.head !== (down ? view.state.doc.length : 0)) return;
  if (!element) return;
  const editors = [...page.querySelectorAll<HTMLElement>(".cm-editor")];
  const next = editors[editors.indexOf(element) + (down ? 1 : -1)];
  const other = next && EditorView.findFromDOM(next);
  if (!other) return;
  event.preventDefault();
  other.focus();
  other.dispatch({
    selection: { anchor: down ? 0 : other.state.doc.length },
    scrollIntoView: true,
  });
}

/** Many editors at once are slow, so each starts when it is almost visible. */
function LazyEditor({
  vaultId,
  path,
  livePreview,
  focused,
  onOpen,
}: {
  vaultId: string;
  path: string;
  livePreview: boolean;
  focused: boolean;
  onOpen: (path: string) => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !place.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) setNear(true);
      },
      { rootMargin: "900px" },
    );
    observer.observe(place.current);
    return () => observer.disconnect();
  }, [near]);
  return near ? (
    <CopperEditor
      vaultId={vaultId}
      path={path}
      fileKind="markdown"
      livePreviewEnabled={livePreview}
      focused={focused}
      onLink={onOpen}
    />
  ) : (
    <div ref={place} className="copper-combined-waiting" />
  );
}
