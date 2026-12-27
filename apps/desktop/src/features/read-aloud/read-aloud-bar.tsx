import { Pause, Play, SkipBack, SkipForward, Volume2, X } from "lucide-react";
import { useEffect } from "react";
import { IconButton } from "@/components/ui/icon-button";
import {
  SPEEDS,
  setReader,
  stepSentence,
  stopReading,
  togglePause,
  useReadAloud,
} from "@/features/read-aloud/player";
import { guessPlatform } from "@/lib/copper/platform";
import { fileStem } from "@/lib/paths";
import "./read-aloud.css";

const ADD_VOICE: Record<string, string> = {
  macos:
    "Add one in System Settings under Accessibility, Spoken Content, System Voice.",
  windows: "Add one in Settings under Time & language, Speech.",
  linux:
    "Install speech-dispatcher and a voice such as espeak-ng, and start Copper again.",
};

/** Controls of the note that is read aloud. */
export function ReadAloudBar({ vaultId }: { vaultId: string }) {
  const player = useReadAloud();
  const { phase, sentences, index, voices } = player;
  // biome-ignore lint/correctness/useExhaustiveDependencies: Another Vault ends it.
  useEffect(() => stopReading, [vaultId]);
  useEffect(() => {
    // The system would go on after the window is gone.
    window.addEventListener("pagehide", stopReading);
    return () => window.removeEventListener("pagehide", stopReading);
  }, []);
  if (phase === "off") return null;
  const close = (
    <IconButton label="Stop reading aloud" onClick={stopReading}>
      <X size={15} />
    </IconButton>
  );
  if (phase === "no-voice")
    return (
      <section className="copper-read-aloud" aria-label="Read aloud">
        <Volume2 size={15} aria-hidden />
        <p role="alert">
          This computer has no voice that works without the internet.{" "}
          {ADD_VOICE[guessPlatform() ?? "linux"]}
        </p>
        {close}
      </section>
    );
  const playing = phase === "playing";
  return (
    <section className="copper-read-aloud" aria-label="Read aloud">
      <IconButton
        label="Previous sentence"
        disabled={index === 0}
        onClick={() => stepSentence(-1)}
      >
        <SkipBack size={15} />
      </IconButton>
      <IconButton
        label={playing ? "Pause" : "Play"}
        className="copper-read-aloud-play"
        disabled={phase === "starting"}
        onClick={togglePause}
      >
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </IconButton>
      <IconButton
        label="Next sentence"
        disabled={index >= sentences.length - 1}
        onClick={() => stepSentence(1)}
      >
        <SkipForward size={15} />
      </IconButton>
      <span className="copper-read-aloud-text">
        <strong>{fileStem(player.path)}</strong>
        {phase === "failed" ? (
          <span role="alert">The voice doesn’t answer. Try another one.</span>
        ) : (
          <span>
            {phase === "starting" ? "Starting…" : sentences[index]?.text}
          </span>
        )}
      </span>
      <select
        aria-label="Speed"
        value={player.speed}
        onChange={(event) => setReader({ speed: Number(event.target.value) })}
      >
        {SPEEDS.map((speed) => (
          <option key={speed} value={speed}>
            {speed}×
          </option>
        ))}
      </select>
      <select
        className="copper-read-aloud-voice"
        aria-label="Voice"
        value={player.voice}
        onChange={(event) => setReader({ voice: event.target.value })}
      >
        {voices.map(({ voiceURI, name, lang }) => (
          <option key={voiceURI} value={voiceURI}>
            {name} ({lang})
          </option>
        ))}
      </select>
      {close}
    </section>
  );
}
