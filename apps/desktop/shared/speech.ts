/** Turning recordings into text on this computer. */

/** The rate and the length of the sound that the model hears at once. */
export const SPEECH_RATE = 16_000;
export const SPEECH_WINDOW_SECONDS = 30;

export interface SpeechFile {
  name: string;
  path: string;
  size: number;
  sha256: string;
}

/** One fixed version of the model, so that everybody gets the same files. */
export const SPEECH_MODEL = {
  name: "Whisper base",
  license: "Apache 2.0",
  source: "huggingface.co",
  address:
    "https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c",
  /** Changes with the files, so an old model is not taken for this one. */
  folder: "whisper-base-27a07b4b",
  files: [
    {
      name: "encoder.onnx",
      path: "onnx/encoder_model_quantized.onnx",
      size: 23_201_314,
      sha256:
        "5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46",
    },
    {
      name: "decoder.onnx",
      path: "onnx/decoder_model_merged_quantized.onnx",
      size: 53_693_315,
      sha256:
        "fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b",
    },
    {
      name: "vocab.json",
      path: "vocab.json",
      size: 1_036_584,
      sha256:
        "50d6a919f0a0601d56a04eb583c780d18553aa388254ba3158eb6a00f13e2c1a",
    },
  ] satisfies SpeechFile[],
};
export const SPEECH_MODEL_SIZE = SPEECH_MODEL.files.reduce(
  (sum, { size }) => sum + size,
  0,
);

export interface SpeechModelState {
  ready: boolean;
  /** Bytes that are there, while it downloads. */
  downloading?: number;
}

export interface SpokenPart {
  /** Seconds from the start of the sound that was sent. */
  from: number;
  to: number;
  text: string;
}
export interface SpokenText {
  parts: SpokenPart[];
  /** Where the next piece of sound should start, in seconds. */
  next: number;
  language: string;
}

/** Languages of the model, in the order of their numbers in it. */
export const SPEECH_LANGUAGES =
  "en zh de es ru ko fr ja pt tr pl ca nl ar sv it id hi fi vi he uk el ms cs ro da hu ta no th ur hr bg lt la mi ml cy sk te fa lv bn sr az sl kn et mk br eu is hy ne mn bs kk sq sw gl mr pa si km sn yo so af oc ka be tg sd gu am yi lo uz fo ht ps tk nn mt sa lb my bo tl mg as tt haw ln ha ba jw su".split(
    " ",
  );
/** Those that it writes well. The others are left to the detection. */
export const OFFERED_LANGUAGES =
  "en es fr de it pt nl pl ru uk tr sv da no fi cs ro hu el id vi ja zh ko ar he hi".split(
    " ",
  );
