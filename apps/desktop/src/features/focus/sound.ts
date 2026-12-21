import { useEffect } from "react";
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
