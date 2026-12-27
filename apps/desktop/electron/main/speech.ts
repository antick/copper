import path from "node:path";
import { utilityProcess } from "electron";
import {
  SPEECH_RATE,
  SPEECH_WINDOW_SECONDS,
  type SpokenText,
} from "../../shared/speech";
import { CopperError } from "../native/errors";
import { type SpeechModel, speechModel } from "../native/speech/model";
import { type SpeechProcess, speechService } from "../native/speech/service";
import { appState } from "./state";

let model: SpeechModel | undefined;
const theModel = () => {
  model ??= speechModel(appState.dataDir);
  return model;
};

const service = speechService(
  () =>
    utilityProcess.fork(
      path.join(import.meta.dirname, "speech-worker.js"),
      [],
      { serviceName: "Copper speech", stdio: "ignore" },
    ) as unknown as SpeechProcess,
);

const MOST_BYTES = SPEECH_RATE * SPEECH_WINDOW_SECONDS * 2;

/** The sound comes as 16-bit samples, half a minute at most. */
export function samplesOf(data: string): Int16Array {
  const bytes = Buffer.from(data, "base64");
  if (!bytes.length || bytes.length % 2 || bytes.length > MOST_BYTES)
    throw CopperError.invalid("This is not a piece of sound");
  return new Int16Array(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  );
}

export async function handleSpeech(
  command: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const own = theModel();
  switch (command) {
    case "speech_model":
      return own.state();
    case "download_speech_model":
      await own.download();
      return own.state();
    case "cancel_speech_download":
      own.cancel();
      return null;
    case "remove_speech_model":
      service.stop();
      own.remove();
      return own.state();
    case "stop_speech":
      service.stop();
      return null;
    default: {
      const sound = samplesOf(String(args.sound));
      if (!own.state().ready)
        throw CopperError.notFound("The speech model is not on this computer");
      try {
        const text: SpokenText = await service.write(
          own.folder,
          sound,
          typeof args.language === "string" ? args.language : undefined,
        );
        return text;
      } catch (error) {
        if ((error as Error).message !== "damaged") throw error;
        own.remove();
        throw CopperError.io(
          "The speech model on this computer is damaged. Download it again.",
        );
      }
    }
  }
}

export const SPEECH_COMMANDS = new Set([
  "speech_model",
  "download_speech_model",
  "cancel_speech_download",
  "remove_speech_model",
  "stop_speech",
  "write_speech",
]);
