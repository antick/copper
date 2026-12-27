/** Turns sound into the picture of its tones that the speech model reads. */
import { SPEECH_RATE, SPEECH_WINDOW_SECONDS } from "../../../shared/speech";

const SIZE = 400;
const HOP = 160;
export const MEL_BANDS = 80;
export const MEL_FRAMES = (SPEECH_WINDOW_SECONDS * SPEECH_RATE) / HOP;
const BINS = SIZE / 2 + 1;

const COS = Float64Array.from({ length: SIZE }, (_, at) =>
  Math.cos((2 * Math.PI * at) / SIZE),
);
const SIN = Float64Array.from({ length: SIZE }, (_, at) =>
  Math.sin((2 * Math.PI * at) / SIZE),
);
const HANN = COS.map((value) => 0.5 - 0.5 * value);

/** Fourier transform of real values. The size is halved while it is even. */
function transform(input: Float64Array): [Float64Array, Float64Array] {
  const size = input.length;
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  const step = SIZE / size;
  if (size % 2) {
    for (let bin = 0; bin < size; bin++)
      for (let at = 0; at < size; at++) {
        const angle = ((bin * at) % size) * step;
        real[bin] += input[at] * COS[angle];
        imaginary[bin] -= input[at] * SIN[angle];
      }
    return [real, imaginary];
  }
  const half = size / 2;
  const [evenReal, evenImaginary] = transform(
    input.filter((_, at) => at % 2 === 0),
  );
  const [oddReal, oddImaginary] = transform(
    input.filter((_, at) => at % 2 === 1),
  );
  for (let bin = 0; bin < half; bin++) {
    const cos = COS[bin * step];
    const sin = -SIN[bin * step];
    const re = cos * oddReal[bin] - sin * oddImaginary[bin];
    const im = cos * oddImaginary[bin] + sin * oddReal[bin];
    real[bin] = evenReal[bin] + re;
    imaginary[bin] = evenImaginary[bin] + im;
    real[bin + half] = evenReal[bin] - re;
    imaginary[bin + half] = evenImaginary[bin] - im;
  }
  return [real, imaginary];
}

const toMel = (hertz: number) =>
  hertz < 1000
    ? (hertz * 3) / 200
    : 15 + (Math.log(hertz / 1000) * 27) / Math.log(6.4);
const toHertz = (mel: number) =>
  mel < 15
    ? (mel * 200) / 3
    : 1000 * Math.exp((Math.log(6.4) / 27) * (mel - 15));

/** How much each band hears of each frequency. */
const FILTERS = (() => {
  const top = toMel(SPEECH_RATE / 2);
  const edges = Array.from({ length: MEL_BANDS + 2 }, (_, at) =>
    toHertz((top * at) / (MEL_BANDS + 1)),
  );
  return Array.from({ length: MEL_BANDS }, (_, band) => {
    const [low, middle, high] = edges.slice(band, band + 3);
    return Float64Array.from({ length: BINS }, (_, bin) => {
      const hertz = (bin * SPEECH_RATE) / SIZE;
      const height = Math.min(
        (hertz - low) / (middle - low),
        (high - hertz) / (high - middle),
      );
      return Math.max(0, height) * (2 / (high - low));
    });
  });
})();

/** The picture of up to 30 seconds. What is missing at the end is silence. */
export function melOf(sound: Float32Array): Float32Array {
  const total = MEL_FRAMES * HOP;
  // The first and the last tones are mirrored outside the sound.
  const sample = (at: number) => {
    const place = at < 0 ? -at : at >= total ? 2 * total - 2 - at : at;
    return sound[place] ?? 0;
  };
  const mel = new Float32Array(MEL_BANDS * MEL_FRAMES);
  const windowed = new Float64Array(SIZE);
  let highest = Number.NEGATIVE_INFINITY;
  for (let frame = 0; frame < MEL_FRAMES; frame++) {
    const start = frame * HOP - SIZE / 2;
    let silent = true;
    for (let at = 0; at < SIZE; at++) {
      const value = sample(start + at);
      if (value) silent = false;
      windowed[at] = value * HANN[at];
    }
    const [real, imaginary] = silent ? [] : transform(windowed);
    for (let band = 0; band < MEL_BANDS; band++) {
      let sum = 0;
      if (real && imaginary) {
        const filter = FILTERS[band];
        for (let bin = 0; bin < BINS; bin++)
          if (filter[bin])
            sum += filter[bin] * (real[bin] ** 2 + imaginary[bin] ** 2);
      }
      const value = Math.log10(Math.max(sum, 1e-10));
      if (value > highest) highest = value;
      mel[band * MEL_FRAMES + frame] = value;
    }
  }
  return mel.map((value) => (Math.max(value, highest - 8) + 4) / 4);
}
