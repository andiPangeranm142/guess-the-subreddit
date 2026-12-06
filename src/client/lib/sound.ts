/**
 * Correct-answer chime via WebAudio — two quiet ascending sine notes
 * (C5 then G5). Only ever called from a user gesture (an answer tap),
 * never on autoplay. Every failure is swallowed: silence is an
 * acceptable fallback.
 */

let audioContext: AudioContext | undefined;

const getContext = (): AudioContext | undefined => {
  try {
    if (audioContext === undefined) {
      if (typeof window.AudioContext === 'undefined') {
        return undefined;
      }
      audioContext = new window.AudioContext();
    }
    if (audioContext.state === 'suspended') {
      void audioContext.resume();
    }
    return audioContext;
  } catch {
    return undefined;
  }
};

const note = (
  ctx: AudioContext,
  frequency: number,
  startAt: number,
  durationSeconds: number
): void => {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSeconds);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + durationSeconds + 0.05);
};

export const playCorrectChime = (): void => {
  const ctx = getContext();
  if (ctx === undefined) {
    return;
  }
  try {
    const now = ctx.currentTime;
    note(ctx, 523.25, now, 0.5);
    note(ctx, 783.99, now + 0.09, 0.7);
  } catch {
    // Silence is fine.
  }
};
