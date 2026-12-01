// Joins overlapping windows' text the way the meeting page does, from speech/benchmark.py --save output,
// and, given a reference text, reports the word error rate of the joined text (against the joined text's
// best-matching start, so words past the end of the reference are not counted). It also reports the
// character error rate. Both texts are normalized first: punctuation and Arabic diacritics/tatweel are
// removed and Arabic letter variants unified (أ إ آ → ا, ى → ي, ة → ه), so spelling conventions don't count.
// With --correct the joined text is also sent to Gemini (transcript-correction.js; needs GEMINI_API_KEY, e.g. in .env)
// and the corrected text is scored the same way. With --live each window's shown text is corrected on its own, in
// order, the way the meeting server does it (transcription.js): the earlier corrected pieces go in as context
// (--context-lines, 0 for none) and a piece cut mid-speech is marked as continuing. Pieces are sent --every ms
// (default 3000: a window brings 3 s of new speech), as they would arrive in a meeting.
//   node scripts/merge-windows.mjs windows.json ["reference text" | reference.txt]
//   node --env-file-if-exists=.env scripts/merge-windows.mjs windows.json reference.txt --correct [--live [--context-lines 8]]
//     [--language arb_Arab] [--model gemini-3.5-flash-lite] [--glossary "name, term"]
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createMerger } from '../client/transcript-merge.js';
import { collapseLoops } from '../client/speech-filter.js';
import { createCorrector, DEFAULT_CORRECTION_MODEL } from '../transcript-correction.js';

const { positionals: [windowsFile, referenceArg], values: opts } = parseArgs({
  allowPositionals: true,
  options: {
    correct: { type: 'boolean', default: false },
    live: { type: 'boolean', default: false },
    'context-lines': { type: 'string', default: '8' },
    every: { type: 'string', default: '3000' },
    language: { type: 'string', default: 'auto' },
    model: { type: 'string', default: DEFAULT_CORRECTION_MODEL },
    glossary: { type: 'string', default: '' }
  }
});
const windows = JSON.parse(await readFile(windowsFile, 'utf8'));
const merger = createMerger();
// As the page does: a recognizer loop (far more words than anyone says in the window) is kept once.
const shown = windows.map((w, i) => merger.add(collapseLoops(w.text, w.samples / 16000), { ...w, continues: w.continues && i < windows.length - 1 }).text);
for (const [i, w] of windows.entries()) console.log(`window ${i + 1}: ${w.text}\n   shown: ${shown[i]}`);
const joined = shown.filter(Boolean).join(' ');
console.log(`\njoined: ${joined}`);

// Edit distance from ref to the best-matching start of hyp.
function edits(ref, hyp) {
  let row = Array.from({ length: hyp.length + 1 }, (_, j) => j);
  for (let i = 1; i <= ref.length; i++) {
    const next = [i];
    for (let j = 1; j <= hyp.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1));
    row = next;
  }
  return Math.min(...row);
}
const normalize = text => text.toLocaleLowerCase()
  .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ');
const words = text => normalize(text).split(/\s+/).filter(Boolean);

const reference = referenceArg?.endsWith('.txt') ? await readFile(referenceArg, 'utf8') : referenceArg;
function score(text, label = '') {
  if (!reference) return;
  const ref = words(reference), hyp = words(text);
  const wordEdits = edits(ref, hyp), refChars = [...ref.join(' ')], charEdits = edits(refChars, [...hyp.join(' ')]);
  console.log(`${label}word error rate: ${(100 * wordEdits / ref.length).toFixed(1)}% (${wordEdits} edits over ${ref.length} reference words)`);
  console.log(`${label}character error rate: ${(100 * charEdits / refChars.length).toFixed(1)}% (${charEdits} edits over ${refChars.length} reference characters)`);
}
score(joined);

if (opts.correct) {
  const correct = createCorrector({ apiKey: process.env.GEMINI_API_KEY, model: opts.model });
  const glossary = opts.glossary.split(',').map(term => term.trim()).filter(Boolean);
  const tokens = result => result.usage ? `, ${result.usage.inputTokens} in / ${result.usage.outputTokens} out tokens` : '';
  if (opts.live) {
    const pieces = [], lines = Number(opts['context-lines']);
    for (const [i, text] of shown.entries()) {
      if (!text) continue;
      if (pieces.length) await new Promise(resolve => setTimeout(resolve, Number(opts.every)));
      const context = lines ? pieces.slice(-lines).map(piece => ({ speaker: 'Speaker 1', text: piece })) : [];
      const result = await correct(text, { language: opts.language, glossary, speaker: 'Speaker 1', context, continues: windows[i].continues && i < windows.length - 1 });
      console.log(`\npiece ${i + 1} (${result.ms} ms${tokens(result)}): ${text}\n   corrected: ${result.omitted ? '[omitted as background]' : result.text}${result.kept ? `\n   kept the original: ${result.kept}` : ''}`);
      // An omitted piece is not shown and not used as context, as on the meeting server.
      if (!result.omitted) pieces.push(result.text);
    }
    console.log(`\ncorrected piece by piece (${opts.model}, ${lines} context lines): ${pieces.join(' ')}`);
    score(pieces.join(' '), 'corrected ');
  } else {
    const result = await correct(joined, { language: opts.language, glossary });
    console.log(`\ncorrected (${opts.model}, ${result.ms} ms${tokens(result)}): ${result.text}`);
    if (result.kept) console.log(`kept the original: ${result.kept}`);
    score(result.text, 'corrected ');
  }
}
