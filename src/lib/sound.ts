let audio: AudioContext | null = null;

/** A short two-note chime, made in the browser so there is no sound file to load. */
export function playChime(volume: number) {
  try {
    audio ??= new AudioContext();
    const ctx = audio;
    void ctx.resume();
    const level = Math.min(1, Math.max(0, volume)) * 0.5;
    [880, 1318.5].forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(level, 0.0002), start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.6);
    });
  } catch {
    // No sound support: the visual alert is still shown.
  }
}
