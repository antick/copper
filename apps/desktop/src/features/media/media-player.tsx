import { useEffect, useRef, useState } from "react";
import { mediaUrl } from "@/features/media/media-url";
import { copper } from "@/lib/copper";
import { fileName } from "@/lib/paths";
import { kindOfName } from "../../../shared/file-kinds";
import "./media.css";

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
/** Where the user stopped in long files, for this run of the app. */
const places = new Map<string, number>();
const LONG_SECONDS = 60;

/** Plays a sound or video file of the Vault. */
export function MediaPlayer({
  vaultId,
  path,
  embedded = false,
}: {
  vaultId: string;
  path: string;
  /** Shown inside a note, so without the space of a whole pane. */
  embedded?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const key = `${vaultId}\n${path}`;
  useEffect(() => {
    if (player.current) player.current.playbackRate = speed;
  }, [speed]);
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
    </figure>
  );
}
