import { BookOpen, ExternalLink, Pin, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { commandFromKeyboard } from "@/app/commands/registry";
import { NoticeBar, showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { CopperEditor } from "@/features/editor/copper-editor";
import { flushDocumentSaves } from "@/features/editor/document-save-queue";
import { moveFolds } from "@/features/editor/extensions/lasting-folds";
import { followMarks } from "@/features/editor/note-marks";
import { togglePrivateMode } from "@/features/editor/private-mode";
import { useVaultTree } from "@/features/file-tree/queries";
import { takeWaitingTime } from "@/features/media/media-time";
import {
  useSearchPageRequests,
  useVaultSearchRequests,
} from "@/features/search/open-search";
import { useNoteList } from "@/features/search/queries";
import { TemplateQuestions } from "@/features/templates/template-questions";
import { requestApp, useAppRequest } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import {
  type FileSystemEvent,
  handleNoteWindowEvent,
  markCopperSave,
} from "@/lib/copper/events";
import { messageOf } from "@/lib/message-of";
import { fileStem } from "@/lib/paths";
import type { NoteWindowTarget } from "../../shared/note-window";
import "./note-window.css";

const inMain = (action: "search" | "create", text: string) =>
  void copper.system
    .inMainWindow(action, text)
    .catch((cause: unknown) => showNotice({ text: messageOf(cause) }));
const search = (query: string) => inMain("search", query);

/** One note in a window of its own. */
export function NoteWindow({ target }: { target: NoteWindowTarget }) {
  const { vaultId, float } = target;
  const [path, setPath] = useState(target.path);
  const [reading, setReading] = useState(false);
  const [pinned, setPinned] = useState(float);
  // Links and embeds look names up in these lists.
  useVaultTree(vaultId);
  useNoteList(vaultId, "all", "");
  useEffect(
    () =>
      window.copperDesktop?.on("vault://fs", (payload) => {
        const event = payload as FileSystemEvent;
        if (event.type === "renamed" && event.from === path) {
          // The new file is Copper's own change, and no conflict for the text
          // that is typed next.
          markCopperSave(vaultId, event.to);
          moveFolds(vaultId, event.from, event.to);
          setPath(event.to);
        }
        void handleNoteWindowEvent(vaultId, event);
      }),
    [vaultId, path],
  );
  useEffect(() => followMarks(vaultId), [vaultId]);
  /** Text that was typed just now is saved first. */
  const close = useCallback(
    () =>
      void flushDocumentSaves(vaultId)
        .catch(() => undefined)
        .then(() => copper.system.noteWindow("close")),
    [vaultId],
  );
  const openMain = useCallback(
    (note?: string) =>
      void copper.system.noteWindow(
        "main",
        note,
        // The recording opens there, so it also plays there.
        note === undefined ? undefined : takeWaitingTime(vaultId, note),
      ),
    [vaultId],
  );
  useAppRequest("open-note", ({ path: note }) => openMain(note));
  useAppRequest("new-note", ({ title }) => inMain("create", title));
  useVaultSearchRequests(search);
  useSearchPageRequests(search);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (
        (event.key === "Escape" && float) ||
        ((event.ctrlKey || event.metaKey) && event.key === "w")
      ) {
        event.preventDefault();
        close();
      } else if (commandFromKeyboard(event) === "private-mode") {
        event.preventDefault();
        togglePrivateMode();
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [float, close]);
  return (
    <main className="copper-note-window" data-float={float || undefined}>
      <header>
        <strong>{fileStem(path)}</strong>
        <Tooltip content="Reading mode">
          <IconButton
            label="Reading mode"
            aria-pressed={reading}
            onClick={() => setReading(!reading)}
          >
            <BookOpen size={15} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
        <Tooltip content={pinned ? "Stop staying on top" : "Stay on top"}>
          <IconButton
            label="Stay on top of other windows"
            aria-pressed={pinned}
            onClick={() => void copper.system.noteWindow("pin").then(setPinned)}
          >
            <Pin
              size={15}
              strokeWidth={1.75}
              fill={pinned ? "currentColor" : "none"}
            />
          </IconButton>
        </Tooltip>
        <Tooltip content="Open in the main window">
          <IconButton
            label="Open in the main window"
            onClick={() => openMain()}
          >
            <ExternalLink size={15} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
        <Tooltip content={float ? "Hide" : "Close"}>
          <IconButton
            label={float ? "Hide the floating note" : "Close window"}
            onClick={close}
          >
            <X size={15} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>
      </header>
      <div className="copper-pane-editor copper-note-window-body">
        <CopperEditor
          key={path}
          vaultId={vaultId}
          path={path}
          fileKind="markdown"
          reading={reading}
          onEdit={() => setReading(false)}
          onLink={(note) => requestApp("open-note", { path: note })}
          focused
        />
      </div>
      <TemplateQuestions />
      <NoticeBar />
    </main>
  );
}
