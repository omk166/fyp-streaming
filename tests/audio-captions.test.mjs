import test from 'node:test';
import assert from 'node:assert/strict';
import { DtlnAec, DTLN_BLOCK, DTLN_SHIFT } from '../client/audio/dtln-aec.js';
import { OursEngine, AEC_STAGE_DELAY_48K, CAPTION_HOLD_S } from '../client/audio/engine.js';

// A fake echo canceller that halves everything (mask 0.5), so its output can be told apart from the raw microphone.
const halving = { stateSize1: 4, stateSize2: 4, run1: async (mag, states) => ({ mask: new Float32Array(mag.length).fill(0.5), states }), run2: async (block, states) => ({ block: block.map(v => v * DTLN_SHIFT / DTLN_BLOCK), states }) };
const RATE = 48000;
const tone = seconds => Float32Array.from({ length: seconds * RATE }, (_, i) => 0.3 * Math.sin(2 * Math.PI * 300 * i / RATE));

async function run(engine, mic, refAt) {
  const output = [], caption = [];
  for (let i = 0; i < mic.length; i += 128) {
    const m = mic.subarray(i, i + 128), ref = new Float32Array(m.length).fill(refAt(i / RATE) ? 0.1 : 0);
    const r = await engine.step(m, ref);
    assert.equal(r.caption.length, r.output.length, 'caption and output come in equal lengths');
    output.push(...r.output); caption.push(...r.caption);
  }
  return { output: Float32Array.from(output), caption: Float32Array.from(caption) };
}
// Mean ratio of caption to the raw microphone delayed like the AEC stage, over [from, to) seconds of output.
function ratio(caption, mic, from, to) {
  let num = 0, den = 0;
  for (let k = Math.round(from * RATE); k < Math.round(to * RATE); k++) { const x = mic[k - AEC_STAGE_DELAY_48K]; num += caption[k] * x; den += x * x; }
  return num / den;
}

test('with the far end silent, the caption copy is the raw microphone, exactly delayed like the AEC stage', async () => {
  assert.equal(AEC_STAGE_DELAY_48K, 1247);  // DTLN-aec's 384 samples at 16 kHz plus two 47.5-sample resampling filters
  const mic = tone(2), engine = new OursEngine({ aec: new DtlnAec(halving), now: () => 0 });
  const { output, caption } = await run(engine, mic, () => false);
  for (let k = AEC_STAGE_DELAY_48K; k < caption.length; k++) assert.equal(caption[k], mic[k - AEC_STAGE_DELAY_48K]);
  assert.ok(Math.abs(ratio(output, mic, 0.5, 1.5) - 0.5) < 0.02, 'the call still gets the echo-cancelled signal');
  assert.equal(engine.stats().captionAecShare, 0);
});

test('while the far end plays (and for the hold time after), the caption copy is the echo-cancelled signal', async () => {
  const mic = tone(4), engine = new OursEngine({ aec: new DtlnAec(halving), now: () => 0 });
  const { caption } = await run(engine, mic, t => t >= 1 && t < 2);  // far end from 1 s to 2 s
  assert.ok(Math.abs(ratio(caption, mic, 0.2, 0.9) - 1) < 0.01, 'raw before the far end starts');
  assert.ok(Math.abs(ratio(caption, mic, 1.1, 2 + CAPTION_HOLD_S - 0.05) - 0.5) < 0.02, 'echo-cancelled while it plays and during the hold');
  assert.ok(Math.abs(ratio(caption, mic, 2 + CAPTION_HOLD_S + 0.1, 3.9) - 1) < 0.01, 'raw again after the hold');
  const share = engine.stats().captionAecShare;
  assert.ok(share > 0.35 && share < 0.45, `share of echo-cancelled caption audio ${share}`);
});

test('without the echo canceller the caption copy is the microphone itself', async () => {
  const mic = tone(1), engine = new OursEngine({ ns: { frameLength: 480, process: f => f.map(v => v * 0.25) }, now: () => 0 });
  const { output, caption } = await run(engine, mic, () => true);
  for (let k = 0; k < caption.length; k++) assert.equal(caption[k], mic[k]);
  assert.ok(Math.abs(output[1000] - 0.25 * mic[1000]) < 1e-6);
  assert.equal(engine.stats().captionAecShare, null);
});
