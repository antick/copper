import { useEffect, useRef, useState } from "react";
import { listenForMediaTime } from "@/features/media/media-time";
import { mediaUrl } from "@/features/media/media-url";
import { TranscribeControl } from "@/features/media/transcribe-control";
import { requestApp } from "@/lib/app-requests";
import { copper } from "@/lib/copper";
import { fileName } from "@/lib/paths";
import { REVEAL_EVENT } from "@/reader/sections";
import { kindOfName } from "../../../shared/file-kinds";
import "./media.css";

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
/** Where the user stopped in long files, for this run of the app. */
const places = new Map<string, number>();
const LONG_SECONDS = 60;

/** A page over the tabs, a folded section or a closed callout. */
const COVERED = "[hidden], details:not([open])";
const EDITOR = ".copper-editor-host";

function uncover(element: Element) {
  for (
    let around = element.closest("details");
    around;
    around = around.parentElement?.closest("details") ?? null
  )
    around.open = true;
  element.dispatchEvent(new CustomEvent(REVEAL_EVENT, { bubbles: true }));
  if (element.closest("[hidden]")) requestApp("show-tabs", {});
}

/** Plays a sound or video file of the Vault. */
export function MediaPlayer({
  vaultId,
  path,
  embedded = false,
  note,
}: {
  vaultId: string;
  path: string;
  /** Shown inside a note, so without the space of a whole pane. */
  embedded?: boolean;
  /** The note around it, which can get the text of the recording. */
  note?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const key = `${vaultId}\n${path}`;
  useEffect(() => {
    if (player.current) player.current.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    const stateOf = () => {
      const element = player.current;
      // The reading view keeps the editor, with a second player in it.
      if (element?.closest<HTMLElement>(EDITOR)?.style.display === "none")
        return "unseen";
      return element?.closest(COVERED) ? "covered" : "shown";
    };
    return listenForMediaTime(
      vaultId,
      path,
      (seconds) => {
        const element = player.current;
        if (!element) return;
        // Sound without a player on screen could not be stopped.
        const covered = stateOf() === "covered";
        if (covered) uncover(element);
        // Before the file is known, the place would be lost.
        const go = () => {
          // The reading view can have opened since.
          if (stateOf() === "unseen") return;
          element.currentTime = seconds;
          void element.play().catch(() => undefined);
          const show = () => element.scrollIntoView?.({ block: "nearest" });
          // It has no place on screen until it is drawn again.
          if (covered) requestAnimationFrame(show);
          else show();
        };
        if (element.readyState) go();
        else
          element.addEventListener("loadedmetadata", () => setTimeout(go), {
            once: true,
          });
      },
      stateOf,
    );
  }, [vaultId, path]);
  const name = fileName(path);
  if (failed)
    return (
      <div className="copper-image-state" role="alert">
        <strong>Copper can’t play {name}</strong>
        <span>
          The file is missing, or this computer can’t read its format.
        </span>
        <button
          type="button"
          className="copper-text-button"
          onClick={() =>
            void copper.files.openInApp(vaultId, path).catch(() => undefined)
          }
        >
          Open in another app
        </button>
      </div>
    );
  const shared = {
    ref: player,
    src: mediaUrl(vaultId, path),
    controls: true,
    preload: "metadata",
    "aria-label": name,
    onError: () => setFailed(true),
    onLoadedMetadata: () => {
      const element = player.current;
      const last = places.get(key);
      if (element && last && last < element.duration - 5)
        element.currentTime = last;
    },
    onTimeUpdate: () => {
      const element = player.current;
      if (element && element.duration > LONG_SECONDS)
        places.set(key, element.currentTime);
    },
  };
  return (
    <figure className="copper-media" data-embedded={embedded || undefined}>
      {kindOfName(path) === "video" ? (
        <video {...shared} />
      ) : (
        <audio {...shared} />
      )}
      <figcaption>
        <strong>{name}</strong>
        <label>
          Speed
          <select
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
          >
            {SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
        </label>
      </figcaption>
      {note && !window.copperDesktop?.note ? (
        <TranscribeControl vaultId={vaultId} recording={path} note={note} />
      ) : null}
    </figure>
  );
}
