import { useQueryClient } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useId, useState } from "react";
import {
  stopTranscribing,
  type Transcribing,
  useTranscribing,
  writeAsText,
} from "@/features/media/transcribe";
import { fileSize } from "../../../shared/file-size";
import {
  OFFERED_LANGUAGES,
  SPEECH_MODEL,
  SPEECH_MODEL_SIZE,
} from "../../../shared/speech";

const KEY = "copper:speech-language";
const savedLanguage = () => {
  try {
    const language = localStorage.getItem(KEY) ?? "";
    return OFFERED_LANGUAGES.includes(language) ? language : "";
  } catch {
    return "";
  }
};
const names = new Intl.DisplayNames(undefined, { type: "language" });
const LANGUAGES = OFFERED_LANGUAGES.map((id) => ({
  id,
  name: names.of(id) ?? id,
})).sort((a, b) => a.name.localeCompare(b.name));

const DOING: Partial<Record<Transcribing["phase"], string>> = {
  downloading: "Downloading the speech model",
  preparing: "Reading the recording",
  writing: "Writing the text",
};

/** Turns a recording in a note into text below it. */
export function TranscribeControl({
  vaultId,
  recording,
  note,
}: {
  vaultId: string;
  recording: string;
  note: string;
}) {
  const client = useQueryClient();
  const about = useId();
  const state = useTranscribing();
  const [language, setLanguage] = useState(savedLanguage);
  const own =
    state.vaultId === vaultId &&
    state.recording === recording &&
    state.note === note;
  const start = (agreed: boolean) =>
    void writeAsText(
      client,
      { vaultId, recording, note, ...(language ? { language } : {}) },
      agreed,
    );
  if (own && state.phase === "asking")
    return (
      <section className="copper-transcribe-ask" aria-label="Speech model">
        <p id={about}>
          Copper needs a speech model first: {SPEECH_MODEL.name}, an open model
          of {fileSize(SPEECH_MODEL_SIZE)} from {SPEECH_MODEL.source}. It is
          downloaded once. After that it works without the internet, and your
          recordings stay on this computer.
        </p>
        <button
          type="button"
          className="copper-text-button"
          autoFocus
          aria-describedby={about}
          onClick={() => start(true)}
        >
          Download and write
        </button>
        <button
          type="button"
          className="copper-text-button"
          onClick={stopTranscribing}
        >
          Not now
        </button>
      </section>
    );
  const doing = own ? DOING[state.phase] : undefined;
  if (doing)
    return (
      <div className="copper-transcribe">
        <span role="status">{doing}…</span>
        <progress
          aria-label={doing}
          max={100}
          value={
            state.phase === "preparing"
              ? undefined
              : Math.round(state.part * 100)
          }
        />
        {state.phase === "preparing" ? null : (
          <span>{Math.round(state.part * 100)}%</span>
        )}
        <button
          type="button"
          className="copper-text-button"
          onClick={stopTranscribing}
        >
          Stop
        </button>
      </div>
    );
  return (
    <div className="copper-transcribe">
      <button
        type="button"
        className="copper-text-button"
        onClick={() => start(false)}
      >
        <FileText size={13} aria-hidden />
        Write as text
      </button>
      <label>
        <span className="sr-only">Language of the recording</span>
        <select
          value={language}
          onChange={(event) => {
            setLanguage(event.target.value);
            try {
              localStorage.setItem(KEY, event.target.value);
            } catch {
              // It then holds for this player only.
            }
          }}
        >
          <option value="">Find the language</option>
          {LANGUAGES.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
