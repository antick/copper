import { copperInvoke } from "@/lib/copper/invoke";
import type { SpeechModelState, SpokenText } from "../../../shared/speech";

export const model = () => copperInvoke<SpeechModelState>("speech_model");
/** Ends when all files are there and checked. */
export const downloadModel = () =>
  copperInvoke<SpeechModelState>("download_speech_model");
export const cancelDownload = () =>
  copperInvoke<null>("cancel_speech_download");
export const removeModel = () =>
  copperInvoke<SpeechModelState>("remove_speech_model");

/** Up to half a minute of 16-bit samples in base64. */
export const write = (sound: string, language?: string) =>
  copperInvoke<SpokenText>("write_speech", { sound, language });
export const stop = () => copperInvoke<null>("stop_speech");

/** The bytes of a recording in the Vault. */
export const readSound = (vaultId: string, path: string) =>
  copperInvoke<Uint8Array>("read_sound", { vaultId, path });
