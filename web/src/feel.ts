// Sound, vibration and keeping the screen on. Everything here is optional: a phone without it still plays.
import type { State } from '../../shared/types.ts';
import { prefs } from './prefs.ts';

let audio: AudioContext | null = null, lock: WakeLockSentinel | null = null;
// browsers allow sound and wake lock only after a touch
async function unlock() {
  audio ??= new AudioContext({ latencyHint: 'interactive' });
  if (audio.state !== 'running') audio.resume().catch(() => {});
  if ((!lock || lock.released) && document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
}
addEventListener('pointerdown', unlock, { capture: true });
document.addEventListener('visibilitychange', () => { if (audio) unlock(); });

/** One note: pitch in Hz, when it starts and how long it lasts in seconds. */
function tone(pitch: number, at: number, length: number, type: OscillatorType = 'square', loud = .12, slideTo = pitch) {
  if (!audio || !prefs().sound) return;
  const from = audio.currentTime + at, wave = audio.createOscillator(), volume = audio.createGain();
  wave.type = type;
  wave.frequency.setValueAtTime(pitch, from); wave.frequency.exponentialRampToValueAtTime(slideTo, from + length);
  volume.gain.setValueAtTime(loud, from); volume.gain.exponentialRampToValueAtTime(.001, from + length);
  wave.connect(volume).connect(audio.destination);
  wave.start(from); wave.stop(from + length);
}
const chord = (notes: number[], at: number, length: number, type?: OscillatorType, loud = .07) => notes.forEach(n => tone(n, at, length, type, loud));
export const vibrate = (pattern: number | number[]) => { navigator.vibrate?.(pattern); };

const SOUNDS = {
  open: () => { tone(660, 0, .09, 'triangle', .2); tone(990, .09, .16, 'triangle', .2); },
  first: () => { chord([392, 494, 587], 0, .14, 'sawtooth'); chord([523, 659, 784], .13, .55, 'sawtooth'); tone(98, 0, .5, 'square', .12); },
  other: () => tone(220, 0, .3, 'triangle', .2, 110),
  correct: () => [523, 659, 784, 1047].forEach((n, i) => tone(n, i * .08, .3, 'triangle', .2)),
  wrong: () => { chord([155, 164], 0, .5, 'sawtooth', .1); },
  time: () => { chord([110, 117], 0, .8, 'square', .08); },
  join: () => { tone(784, 0, .08, 'sine', .2); tone(1175, .08, .2, 'sine', .2); },
  over: () => [392, 523, 659, 784, 1047].forEach((n, i) => tone(n, i * .11, i === 4 ? .9 : .2, 'sawtooth', .09)),
};

/** Plays whatever just happened, by comparing two moments. */
export function react(before: State | null, now: State) {
  if (!before) return;
  const { you } = now;
  if (now.you === now.host && now.players.length > before.players.length) SOUNDS.join();
  if (now.phase === 'answering' && (before.phase !== 'answering' || before.openId !== now.openId)) {
    if (now.buzzer === you) { SOUNDS.first(); vibrate([90, 50, 220]); } else SOUNDS.other();
  } else if (now.timeUp && !before.timeUp) { SOUNDS.time(); if (now.buzzer === you) vibrate(400); }
  else if (now.phase === 'result' && before.phase !== 'result') { if (now.winner) SOUNDS.correct(); else SOUNDS.wrong(); }
  else if (now.phase === 'over' && before.phase !== 'over') SOUNDS.over();
  else if (before.phase === 'answering' && (now.phase === 'open' || now.phase === 'decide')) SOUNDS.wrong();
  else if (now.phase === 'open' && now.openId !== before.openId) { SOUNDS.open(); if (now.canBuzz) vibrate(30); }
}
