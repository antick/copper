import { useEffect } from "react";
import type { EndSound } from "../../../shared/focus";
export function useSound(sound: string) {
  useEffect(() => {
    if (sound === "Off") return;
    const audio = new AudioContext();
    const buffer = audio.createBuffer(
      1,
      audio.sampleRate * 8,
      audio.sampleRate,
    );
    const samples = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < samples.length; i++) {
      const noise = Math.random() * 2 - 1;
      low = 0.985 * low + 0.015 * noise;
      samples[i] =
        sound === "Rain"
          ? noise * 0.028
          : low * 0.5 +
            (sound === "Fireplace" && Math.random() < 0.0005
              ? noise * 0.24
              : 0);
    }
    const source = audio.createBufferSource();
    source.loop = true;
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start();
    return () => {
      source.stop();
      void audio.close();
    };
  }, [sound]);
}

/** Notes of each sound: frequency, start and length in seconds. */
const NOTES: Record<
  Exclude<EndSound, "Off">,
  { wave: OscillatorType; notes: [number, number, number][] }
> = {
  Bell: {
    wave: "sine",
    notes: [
      [880, 0, 1.6],
      [2210, 0, 0.7],
    ],
  },
  Chime: {
    wave: "sine",
    notes: [
      [523, 0, 0.9],
      [659, 0.16, 0.9],
      [784, 0.32, 1.3],
    ],
  },
  Wood: {
    wave: "triangle",
    notes: [
      [420, 0, 0.09],
      [560, 0.17, 0.11],
    ],
  },
};

/** Plays a short sound. A device without sound stays silent. */
export function playEnd(sound: EndSound) {
  if (sound === "Off" || typeof AudioContext === "undefined") return;
  const audio = new AudioContext();
  const { wave, notes } = NOTES[sound];
  let end = 0;
  for (const [frequency, start, length] of notes) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const at = audio.currentTime + start;
    tone.type = wave;
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.22, at + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + length);
    end = Math.max(end, start + length);
  }
  setTimeout(() => void audio.close(), (end + 0.2) * 1000);
}
