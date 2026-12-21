// Audio can be suspended again after a phone locks or the app loses focus.
// Keep one pending cue and resume it on the next permitted interaction.
export function createNotificationSound(createContext: () => AudioContext) {
  let context: AudioContext | undefined;
  let pending = false, stopped = false, lastToneAt = -Infinity;
  const play = () => {
    if (!context || context.state !== 'running' || stopped) return;
    pending = false;
    const now = context.currentTime;
    if (now - lastToneAt < 1.2) return;
    lastToneAt = now;
    [659.25, 783.99, 1046.5].forEach((frequency, index) => {
      const start = now + index * 0.145;
      const oscillator = context!.createOscillator(), shimmer = context!.createOscillator();
      const gain = context!.createGain(), shimmerGain = context!.createGain();
      oscillator.type = 'sine'; shimmer.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      shimmer.frequency.setValueAtTime(frequency * 2, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.10 - index * 0.014, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.50);
      shimmerGain.gain.setValueAtTime(0.0001, start);
      shimmerGain.gain.exponentialRampToValueAtTime(0.012, start + 0.009);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.20);
      oscillator.connect(gain).connect(context!.destination);
      shimmer.connect(shimmerGain).connect(context!.destination);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      shimmer.onended = () => { shimmer.disconnect(); shimmerGain.disconnect(); };
      oscillator.start(start); shimmer.start(start);
      oscillator.stop(start + 0.52); shimmer.stop(start + 0.22);
    });
  };
  const unlock = async () => {
    if (stopped) return;
    try {
      if (!context || context.state === 'closed') { context = createContext(); lastToneAt = -Infinity; }
      if (context.state !== 'running') {
        const resumed = context.resume();
        // Safari needs a source started in the trusted touch/click call stack.
        const source = context.createBufferSource();
        source.buffer = context.createBuffer(1, 1, context.sampleRate);
        source.connect(context.destination); source.onended = () => source.disconnect(); source.start();
        await resumed;
      }
      if (pending) play();
    } catch { /* Keep the cue queued until a real gesture permits playback. */ }
  };
  return {
    unlock,
    notify: () => { if (stopped) return; pending = true; if (context?.state === 'running') play(); else void unlock(); },
    cancel: () => { pending = false; },
    dispose: () => { stopped = true; pending = false; if (context && context.state !== 'closed') void context.close().catch(() => {}); },
  };
}
