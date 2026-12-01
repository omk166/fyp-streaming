import test from 'node:test';
import assert from 'node:assert/strict';
import { speechLevel, createLevelGate, collapseLoops } from '../client/speech-filter.js';

// 4 s of a 200 Hz tone at the given peak level (dBFS), with 1 s of silence first, like a window with a pause in it.
const windowAt = db => Float32Array.from({ length: 64000 }, (_, i) => i < 16000 ? 0 : 10 ** (db / 20) * Math.sin(2 * Math.PI * 200 * i / 16000));

test('speech level is the loud part of the window, not its average', () => {
  assert.ok(Math.abs(speechLevel(windowAt(-20)) - -23) < 0.5, 'a sine is 3 dB below its peak'); // the silent second doesn't pull it down
  assert.equal(speechLevel(new Float32Array(100)), -120);
});

test('the level gate leaves out talk much quieter than this person’s voice, once it has heard them', () => {
  const gate = createLevelGate();
  assert.equal(gate.check(windowAt(-45)).accept, true, 'nothing heard yet: background passes at first');
  for (let i = 0; i < 6; i++) assert.equal(gate.check(windowAt(-20 - i)).accept, true, 'their own speech');
  assert.equal(gate.check(windowAt(-45)).accept, false, '25 dB quieter: someone else in the room');
  assert.equal(gate.check(windowAt(-30)).accept, true, '10 dB quieter: still them, speaking softly');
  // A long stretch of only background: their level is still in the last two minutes, so background stays out.
  for (let i = 0; i < 20; i++) gate.check(windowAt(-45));
  assert.equal(gate.check(windowAt(-45)).accept, false);
  gate.reset(); assert.equal(gate.check(windowAt(-45)).accept, true, 'a new session starts fresh');
});

test('a stuck recognizer’s loop is kept once; people repeating themselves are left alone', () => {
  const stuck = 'on the final of the final way is the world way it was a final of the final way it was a final of the final way it was a final way it was a final way it was a final way it was a final way';
  assert.equal(collapseLoops(stuck, 4), 'on the final of the final way is the world way it was a final of the final way it was a final way');
  assert.equal(collapseLoops('yes '.repeat(17).trim(), 4), 'yes yes yes');
  for (const real of ['لا لا لا مش هيك بدنا نعملها', 'we need to go we need to go', 'okay okay okay let us start'])
    assert.equal(collapseLoops(real, 4), real, 'at a speaking pace nothing is touched');
  assert.equal(collapseLoops(stuck, 0), stuck, 'no audio length (saved test texts): nothing is touched');
});
