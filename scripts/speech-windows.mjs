// Cuts a WAV into the meeting page's overlapping windows, optionally adds white noise, sends each window to the
// running local speech service (npm run speech) and saves the texts in speech/benchmark.py --save format, for
// scripts/merge-windows.mjs. Uses the model the service already has loaded, so no second copy is needed.
//   node scripts/speech-windows.mjs input.wav out.json [--language arb_Arab] [--snr 5] [--seconds 4] [--overlap 1]
//     [--url http://127.0.0.1:8765]
// With --gemini [--model gemini-3.5-flash-lite] each window goes to Gemini instead (transcript-audio.js, needs
// GEMINI_API_KEY, e.g. node --env-file=.env), with the text so far as context, as the meeting server does it.
// --snr is the speech-to-noise ratio in dB, measured over the whole file (pauses included); the noise is seeded,
// so the same command gives the same audio.
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createTranscriber, DEFAULT_TRANSCRIBE_MODEL } from '../transcript-audio.js';
import { createMerger } from '../client/transcript-merge.js';

const { positionals: [input, output], values: opts } = parseArgs({
  allowPositionals: true,
  options: {
    language: { type: 'string', default: 'auto' },
    snr: { type: 'string' },
    seconds: { type: 'string', default: '4' },
    overlap: { type: 'string', default: '1' },
    url: { type: 'string', default: 'http://127.0.0.1:8765' },
    gemini: { type: 'boolean', default: false },
    model: { type: 'string', default: DEFAULT_TRANSCRIBE_MODEL },
  }
});
if (!input || !output) throw Error('Usage: node scripts/speech-windows.mjs input.wav out.json [--language arb_Arab] [--snr 5]');
const RATE = 16000;

function readPcm(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') throw Error('Not a WAV file');
  let format, data;
  for (let at = 12; at + 8 <= buffer.length; at += 8 + buffer.readUInt32LE(at + 4) + (buffer.readUInt32LE(at + 4) & 1)) {
    const id = buffer.toString('ascii', at, at + 4), size = buffer.readUInt32LE(at + 4);
    if (id === 'fmt ') format = { channels: buffer.readUInt16LE(at + 10), rate: buffer.readUInt32LE(at + 12), bits: buffer.readUInt16LE(at + 22) };
    if (id === 'data') data = buffer.subarray(at + 8, at + 8 + size);
  }
  if (!format || !data || format.channels !== 1 || format.rate !== RATE || format.bits !== 16) throw Error('Expected a mono 16 kHz 16-bit WAV');
  return Int16Array.from({ length: data.length / 2 }, (_, i) => data.readInt16LE(2 * i));
}

function wav(samples) {
  const out = Buffer.alloc(44 + 2 * samples.length);
  out.write('RIFF', 0, 'ascii'); out.writeUInt32LE(36 + 2 * samples.length, 4); out.write('WAVEfmt ', 8, 'ascii');
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(RATE, 24);
  out.writeUInt32LE(2 * RATE, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36, 'ascii'); out.writeUInt32LE(2 * samples.length, 40);
  samples.forEach((s, i) => out.writeInt16LE(s, 44 + 2 * i));
  return out;
}

function addNoise(samples, snrDb) {
  let seed = 12345;
  const random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const speechRms = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
  const noiseRms = speechRms / 10 ** (snrDb / 20);
  return samples.map(s => Math.max(-32768, Math.min(32767, Math.round(s + noiseRms * gaussian()))));
}

let samples = readPcm(await readFile(input));
if (opts.snr !== undefined) samples = addNoise(samples, Number(opts.snr));
const size = Math.round(Number(opts.seconds) * RATE), overlap = Math.round(Number(opts.overlap) * RATE), hop = size - overlap;
const transcribe = opts.gemini ? createTranscriber({ apiKey: process.env.GEMINI_API_KEY, model: opts.model, timeoutMs: 20000 }) : null;
const merger = createMerger(); let said = '', inputTokens = 0, outputTokens = 0;
async function local(piece) {
  const response = await fetch(`${opts.url}/transcribe`, {
    method: 'POST', headers: { 'Content-Type': 'audio/wav', 'X-Speech-Language': opts.language, 'X-Speech-Session': session }, body: wav(piece)
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || `Speech service answered ${response.status}`);
  return result;
}
async function gemini(piece, continues) {
  for (let attempt = 1; ; attempt++) {
    try {
      const { text, ms, usage } = await transcribe(wav(piece), { language: opts.language, continues, speaker: 'Speaker 1', context: said ? [{ speaker: 'Speaker 1', text: said }] : [] });
      inputTokens += usage.inputTokens || 0; outputTokens += usage.outputTokens || 0;
      return { text, processingSeconds: ms / 1000 };
    } catch (error) {
      if (attempt >= 6) throw error;
      console.log(`   (${error.message.slice(0, 200)}; trying again)`);
      await new Promise(resolve => setTimeout(resolve, error.retryAfterMs || 3000 * attempt));
    }
  }
}
const windows = [], session = randomUUID(); // one session per run: the service learns the speaker's voice afresh
for (let start = 0, seq = 0; start + overlap < samples.length; start += hop, seq++) {
  const piece = samples.subarray(start, start + size);
  const continues = start + size < samples.length;
  const result = transcribe ? await gemini(piece, continues) : await local(piece);
  console.log(`window ${seq + 1}: ${result.processingSeconds}s${result.otherVoiceSeconds ? `, other voices left out ${result.otherVoiceSeconds}s` : ''}  ${result.text}`);
  windows.push({ seq, text: result.text, overlapSamples: seq ? overlap : 0, samples: piece.length, continues });
  const shown = merger.add(result.text, windows.at(-1)).text;
  if (shown) said = `${said} ${shown}`.trim().slice(-800);
}
await writeFile(output, JSON.stringify(windows, null, 1));
if (transcribe) console.log(`tokens: ${inputTokens} in, ${outputTokens} out`);
console.log(`saved ${windows.length} windows to ${output}`);
