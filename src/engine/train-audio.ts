/** Quiet, opt-in synthesized toy sounds; no assets or autoplay. */
export function createTrainAudio() {
  let context: AudioContext | undefined;
  let enabled = false;
  let last = 0;
  function tone(frequency: number, duration: number, volume: number, type: OscillatorType) {
    if (!enabled || !context || context.state !== 'running') return;
    const start = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.8, start + duration);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }
  return {
    async toggle() {
      enabled = !enabled;
      if (enabled) {
        try {
          context ??= new AudioContext();
          await context.resume();
        } catch {
          enabled = false;
        }
      } else if (context?.state === 'running') await context.suspend();
      return enabled;
    },
    whistle() {
      tone(620, 0.55, 0.065, 'sine');
      tone(830, 0.55, 0.025, 'sine');
    },
    tick(now: number, speed: number) {
      if (Math.abs(speed) < 1 || now - last < Math.max(170, 9000 / Math.abs(speed))) return;
      last = now;
      tone(75, 0.13, 0.022, 'triangle');
    },
    suspend() {
      if (context?.state === 'running') void context.suspend();
    },
    resume() {
      if (enabled && context?.state === 'suspended') void context.resume().catch(() => {});
    },
    dispose() {
      if (context) void context.close().catch(() => {});
    },
  };
}
