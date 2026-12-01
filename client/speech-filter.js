// Keeps other people's background talk and recognizer loops out of the captions, on this computer, before any text
// is sent. Used by client/transcription.js; tests in tests/speech-filter.test.mjs.

const BLOCK = 320; // 20 ms at 16 kHz

// How loud a window's speech is: the 90th percentile of its 20 ms block levels, in dBFS (the loud parts are speech).
export function speechLevel(samples) {
  const levels = [];
  for (let i = 0; i + BLOCK <= samples.length; i += BLOCK) {
    let sum = 0;
    for (let j = i; j < i + BLOCK; j++) sum += samples[j] * samples[j];
    levels.push(10 * Math.log10(sum / BLOCK + 1e-12));
  }
  levels.sort((a, b) => a - b);
  return levels.length ? levels[Math.floor(0.9 * (levels.length - 1))] : -120;
}

// Other people in the room reach this microphone much quieter than the person sitting at it. This person's speaking
// level is taken as the 90th percentile of the last `keep` windows (about two minutes of speech; they only need to
// talk in one window in ten), and a window more than `marginDb` below it is treated as background and not recognized.
// Until `minWindows` windows have been heard, every window is recognized.
export function createLevelGate({ marginDb = 12, keep = 40, minWindows = 5 } = {}) {
  let levels = [];
  return {
    // { accept, level, voice } for one window's samples.
    check(samples) {
      const level = speechLevel(samples), sorted = [...levels].sort((a, b) => a - b);
      const voice = sorted.length >= minWindows ? sorted[Math.floor(0.9 * (sorted.length - 1))] : null;
      levels.push(level); if (levels.length > keep) levels.shift();
      return { accept: voice === null || level >= voice - marginDb, level, voice };
    },
    reset() { levels = []; },
  };
}

// A person says at most about 4 words a second. When a window's text has more than that, the recognizer has got
// stuck repeating itself ("it was a final way it was a final way …"): a phrase of 2-3 words repeated 3 or more times
// in a row, or of 4-12 words repeated twice or more, is kept once. Slower text is left alone, so people repeating
// themselves ("لا لا لا", "we need to go, we need to go") keep every word.
export const MAX_WORDS_PER_SECOND = 4;
const word = w => w.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function collapseLoops(text, seconds) {
  const words = text.split(/\s+/).filter(Boolean);
  if (!seconds || words.length <= MAX_WORDS_PER_SECOND * seconds) return text;
  const kept = [];
  for (let i = 0; i < words.length;) {
    let skip = 0;
    // Shortest phrase first, so a loop is not taken at twice its length and kept twice.
    for (let n = 2; n <= 12 && !skip; n++) {
      let reps = 1;
      while (i + (reps + 1) * n <= words.length && words.slice(i + reps * n, i + (reps + 1) * n).every((w, k) => word(w) === word(words[i + k]))) reps++;
      if (reps >= (n >= 4 ? 2 : 3)) { kept.push(...words.slice(i, i + n)); skip = reps * n; }
    }
    if (skip) i += skip; else kept.push(words[i++]);
  }
  return kept.join(' ');
}
