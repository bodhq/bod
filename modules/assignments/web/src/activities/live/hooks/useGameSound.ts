import { useEffect, useRef, useState } from "react";

const notes = {
  on: [523, 784],
  started: [330, 392, 494, 659],
  open: [523, 659, 1047],
  tick: [740],
  locked: [784, 988],
  closed: [440, 330],
  hit: [523, 659, 784, 1047],
  miss: [440, 392, 330],
  revealed: [392, 523, 659],
  completed: [392, 523, 659, 784, 1047, 1319],
};

function play(ctx: AudioContext | null, key: keyof typeof notes) {
  if (!ctx || document.hidden) return;
  notes[key].forEach((frequency, index) => {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + 0.105 * index;
    oscillator.type = "triangle";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.09, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + (key === "tick" ? 0.1 : 0.34));
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.36);
  });
}

export function useGameSound(cue: keyof typeof notes | "lobby", seconds: number) {
  const audio = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(false);
  useEffect(
    () => () => {
      void audio.current?.close();
      audio.current = null;
    },
    [],
  );
  const tick = cue === "open" && seconds <= 3 ? seconds : null;
  useEffect(() => {
    if (cue !== "lobby") play(audio.current, tick === null ? cue : "tick");
  }, [cue, tick]);
  function toggle() {
    if (audio.current) {
      void audio.current.close();
      audio.current = null;
      setEnabled(false);
    } else {
      audio.current = new AudioContext();
      void audio.current.resume();
      setEnabled(true);
      play(audio.current, "on");
    }
  }
  return { enabled, toggle };
}
