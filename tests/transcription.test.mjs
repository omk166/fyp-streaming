import test from 'node:test';
import assert from 'node:assert/strict';
import { createTranscription, createCallBudget } from '../transcription.js';
import { exportTranscript, paragraphs } from '../client/transcription.js';
import { createLocalSpeech, speechProblem } from '../client/local-speech.js';

function fixture(options = {}) {
  const owner = { id: 'owner', username: 'Owner', role: 'owner' }, guest = { id: 'guest', username: 'Guest', role: 'guest' };
  const peers = new Set([owner, guest]), events = [];
  const room = createTranscription({ peers, publish: (event, data) => events.push({ event, data }), now: () => 10000, ...options });
  const text = (seq = 0, value = 'مرحبا hello') => ({ id: room.snapshot().id, seq, offset: 0, duration: 4000, text: value });
  const start = () => { room.request(owner); };
  return { room, owner, guest, peers, events, text, start };
}

test('only the owner starts transcription, and it starts without asking anyone', () => {
  const f = fixture();
  try {
    assert.throws(() => f.room.request(f.guest));
    f.room.request(f.owner);
    assert.equal(f.room.snapshot().phase, 'recording');
    assert.deepEqual(f.room.text(f.guest, f.text()), { accepted: true });
    assert.throws(() => f.room.text({ id: 'outsider' }, f.text()), /not running/);
    assert.throws(() => f.room.text(f.owner, { ...f.text(), id: 'old-session' }), /not running/);
    f.room.failed(f.guest, f.room.snapshot().id);
    assert.equal(f.room.snapshot().phase, 'recording', 'one computer failing does not stop the others');
  } finally { f.room.dispose(); }
});

test('shares mixed text under the server identity and rejects replays and malformed segments', () => {
  const f = fixture();
  try {
    f.start();
    assert.deepEqual(f.room.text(f.owner, { ...f.text(), username: 'Forged', peerId: 'guest' }), { accepted: true });
    assert.throws(() => f.room.text(f.owner, f.text()), /sequence/, 'replayed sequence');
    assert.throws(() => f.room.text(f.owner, { ...f.text(1), offset: 999999 }), /sequence/, 'speech from the future');
    assert.throws(() => f.room.text(f.owner, { ...f.text(1), offset: -1 }), /sequence/);
    assert.throws(() => f.room.text(f.owner, { ...f.text(1), duration: 41000 }), /duration/);
    assert.throws(() => f.room.text(f.owner, f.text(1, '   ')), /text/);
    assert.throws(() => f.room.text(f.owner, f.text(1, 'x'.repeat(2001))), /text/);
    assert.throws(() => f.room.text(f.owner, { ...f.text(1), text: 42 }), /text/);
    const segment = f.events.find(e => e.event === 'transcriptSegment').data;
    assert.deepEqual(segment, { id: `${f.room.snapshot().id}:owner:0`, peerId: 'owner', username: 'Owner', start: 0, end: 4000, text: 'مرحبا hello' });
    assert.equal(f.room.snapshot().segments.length, 1);
    f.room.text(f.guest, f.text(5, ' second speaker ')); // sequences are per participant; gaps are skipped silence
    assert.deepEqual(f.room.snapshot().segments.map(s => [s.username, s.text]), [['Owner', 'مرحبا hello'], ['Guest', 'second speaker']]);
  } finally { f.room.dispose(); }
});

test('a new arrival joins the running transcription and a fresh session starts clean', () => {
  const f = fixture();
  try {
    f.start(); const id = f.room.snapshot().id; f.room.text(f.owner, f.text());
    const late = { id: 'late', username: 'Late', role: 'guest' };
    f.room.beforeJoin(); f.peers.add(late); f.room.membershipChanged();
    assert.equal(f.room.snapshot().id, id);
    assert.deepEqual(f.room.text(late, f.text()), { accepted: true });
    f.room.stop(f.owner, id); for (const peer of f.peers) f.room.flushed(peer, id);
    f.start(); assert.deepEqual(f.room.snapshot().segments, []);
    assert.deepEqual(f.room.text(f.owner, f.text()), { accepted: true }, 'sequence numbers restart with the session');
  } finally { f.room.dispose(); }
});

test('normal stop waits for every computer to finish its remaining speech', () => {
  const f = fixture();
  try {
    f.start(); const id = f.room.snapshot().id;
    f.room.text(f.owner, f.text(0, 'first'));
    f.room.stop(f.owner, id); assert.equal(f.room.snapshot().phase, 'finishing');
    assert.ok(f.events.some(e => e.event === 'transcriptionFlush' && e.data.id === id));
    f.room.text(f.owner, f.text(1, 'late but captured before stop'));
    f.room.flushed(f.owner, id);
    assert.throws(() => f.room.text(f.owner, f.text(2, 'after flush')), /not running/);
    assert.equal(f.room.snapshot().phase, 'finishing');
    f.room.text(f.guest, f.text(0, 'guest last words'));
    f.room.flushed(f.guest, id);
    assert.equal(f.room.snapshot().phase, 'idle');
    assert.deepEqual(f.room.snapshot().segments.map(s => s.text), ['first', 'late but captured before stop', 'guest last words']);
  } finally { f.room.dispose(); }
});

test('a computer that never finishes cannot hold the session open', async () => {
  const f = fixture({ finishTimeoutMs: 20 });
  try {
    f.start(); const id = f.room.snapshot().id;
    f.room.stop(f.owner, id); f.room.flushed(f.owner, id);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(f.room.snapshot().phase, 'idle');
    assert.match(f.events.find(e => e.event === 'transcriptionWarning').data.message, /did not finish/);
  } finally { f.room.dispose(); }
});

test('a participant leaving while finishing does not block the end', () => {
  const f = fixture();
  try {
    f.start(); const id = f.room.snapshot().id;
    f.room.stop(f.owner, id); f.room.flushed(f.owner, id);
    f.peers.delete(f.guest); f.room.memberLeft(f.guest.id);
    assert.equal(f.room.snapshot().phase, 'idle');
  } finally { f.room.dispose(); }
});

const tick = () => new Promise(resolve => setImmediate(resolve));

test('captions are shared only once corrected, with earlier captions as context', async () => {
  const calls = [];
  const corrector = { model: 'small-model', correct: (text, options) => new Promise(resolve => calls.push({ text, options, resolve })) };
  const f = fixture({ corrector });
  const shared = () => f.events.filter(e => e.event === 'transcriptSegment').map(e => e.data.text);
  try {
    f.start();
    assert.deepEqual(f.room.snapshot().correction, { model: 'small-model' }, 'pages can tell people their text goes to Gemini');
    f.room.text(f.guest, { ...f.text(0, 'سنناقش اليوم'), language: 'apc_Arab', continues: true });
    f.room.text(f.owner, { ...f.text(0, 'قطة المشروع'), language: 'made-up' });
    await tick();
    assert.deepEqual(shared(), [], 'nothing is shown before Gemini answers');
    assert.deepEqual(f.room.snapshot().segments, [], 'not to people who join meanwhile either');
    assert.deepEqual(calls[0].options, { language: 'apc_Arab', continues: true, speaker: 'Speaker 1', context: [] });
    assert.deepEqual(calls[1].options, { language: 'auto', continues: false, speaker: 'Speaker 2', context: [{ speaker: 'Speaker 1', text: 'سنناقش اليوم' }] });
    assert.ok(!JSON.stringify(calls).includes('Guest'), 'names are not sent');
    calls[1].resolve({ text: 'خطة المشروع', changed: true });
    calls[0].resolve({ text: 'سنناقش اليوم', changed: false, kept: 'timeout' });
    await tick();
    assert.deepEqual(shared(), ['خطة المشروع', 'سنناقش اليوم'], 'the corrected text; the recognized text when the correction failed');
    assert.ok(!f.events.some(e => JSON.stringify(e.data).includes('قطة')), 'the recognized version of a corrected caption is never sent');
    assert.deepEqual(f.room.snapshot().segments.map(s => s.text), ['سنناقش اليوم', 'خطة المشروع']);

    // Gemini's request limit: captions are shared as recognized, without waiting, until the time Gemini gives.
    f.room.text(f.owner, f.text(1, 'one'));
    calls[2].resolve({ text: 'one', changed: false, kept: 'Gemini 429: quota', retryAfterMs: 20000 }); await tick();
    f.room.text(f.owner, f.text(2, 'two'));
    assert.equal(calls.length, 3, 'no calls while paused');
    assert.deepEqual(shared().slice(-2), ['one', 'two']);
    assert.match(f.events.find(e => e.event === 'transcriptionWarning').data.message, /request limit/);
  } finally { f.room.dispose(); }
});

test('stop waits for corrections on their way, and one from an earlier session is dropped', async () => {
  const calls = [];
  const f = fixture({ corrector: { model: 'm', correct: () => new Promise(resolve => calls.push(resolve)) } });
  try {
    f.start(); const id = f.room.snapshot().id;
    f.room.text(f.owner, f.text(0, 'last words'));
    f.room.stop(f.owner, id); f.room.flushed(f.owner, id); f.room.flushed(f.guest, id);
    assert.equal(f.room.snapshot().phase, 'finishing', 'the last caption is still being corrected');
    calls[0]({ text: 'Last words.', changed: true }); await tick();
    assert.equal(f.room.snapshot().phase, 'idle');
    assert.deepEqual(f.room.snapshot().segments.map(s => s.text), ['Last words.']);

    f.start(); f.room.text(f.owner, f.text(0, 'old')); f.room.memberLeft(f.owner.id); f.start();
    calls[1]({ text: 'Old.', changed: true }); await tick();
    assert.ok(!f.events.some(e => e.event === 'transcriptSegment' && /old/i.test(e.data.text)));
  } finally { f.room.dispose(); }
});

test('a caption that is all background is not shown and not used as context; context joins each speaker\u2019s run', async () => {
  const calls = [];
  const f = fixture({ corrector: { model: 'm', correct: (text, options) => new Promise(resolve => calls.push({ text, options, resolve })) } });
  try {
    f.start();
    f.room.text(f.owner, f.text(0, 'we start')); calls[0].resolve({ text: 'we start', changed: false }); await tick();
    f.room.text(f.owner, f.text(1, 'with the budget')); calls[1].resolve({ text: 'with the budget', changed: false }); await tick();
    f.room.text(f.guest, f.text(0, 'subscribe to the channel')); calls[2].resolve({ text: '', changed: true, omitted: true }); await tick();
    f.room.text(f.guest, f.text(1, 'okay'));
    assert.deepEqual(calls[3].options.context, [{ speaker: 'Speaker 1', text: 'we start with the budget' }]);
    calls[3].resolve({ text: 'Okay.', changed: true }); await tick();
    assert.deepEqual(f.events.filter(e => e.event === 'transcriptSegment').map(e => e.data.text), ['we start', 'with the budget', 'Okay.']);
    assert.deepEqual(f.room.snapshot().segments.map(s => s.text), ['we start', 'with the budget', 'Okay.']);
  } finally { f.room.dispose(); }
});

test('one person speaking without interruption is one paragraph, on screen and in TXT; SRT keeps each caption', () => {
  const entries = [
    { peerId: 'a', username: 'Ali', start: 0, end: 3000, text: 'مرحبا بكم،' }, { peerId: 'a', username: 'Ali', start: 3000, end: 6000, text: 'سنناقش خطة المشروع.' },
    { peerId: 'b', username: 'Sam', start: 6500, end: 8000, text: 'okay' }, { peerId: 'a', username: 'Ali', start: 9000, end: 10000, text: 'شكراً' }];
  assert.deepEqual(paragraphs([...entries].reverse()).map(p => [p.username, p.start, p.end, p.text]),
    [['Ali', 0, 6000, 'مرحبا بكم، سنناقش خطة المشروع.'], ['Sam', 6500, 8000, 'okay'], ['Ali', 9000, 10000, 'شكراً']]);
  assert.equal(exportTranscript(entries, 'txt'), '[00:00:00] Ali: مرحبا بكم، سنناقش خطة المشروع.\n[00:00:06] Sam: okay\n[00:00:09] Ali: شكراً');
  assert.equal(exportTranscript(entries, 'srt').match(/-->/g).length, 4);
});

test('the call budget spaces calls to the per-minute limit and skips captions that would wait too long', () => {
  let t = 0; const budget = createCallBudget(2, () => t);
  assert.deepEqual([budget.take(), budget.take()], [0, 0]);
  assert.equal(budget.take(), Infinity, 'the next free call is a minute away');
  t = 58000; assert.equal(budget.take(), 2000, 'waits for the oldest call to leave the minute');
  t = 60500; assert.equal(budget.take(), 0);
  assert.equal(createCallBudget(0).take(), 0, '0 means no limit');
});

test('without a corrector nothing is sent anywhere and pages are told so', () => {
  const f = fixture();
  try { f.start(); f.room.text(f.owner, f.text()); assert.equal(f.room.snapshot().correction, null); } finally { f.room.dispose(); }
});

test('local speech client: WAV upload, language hint and service problems', async () => {
  const calls = [];
  const fetcher = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (url.endsWith('/transcribe')) return { ok: true, json: async () => ({ text: '  hello  ', otherVoiceSeconds: 1.5 }) };
    return { ok: true, json: async () => ({ status: 'ready', model: 'omniASR_LLM_1B_v2', device: 'mps (float16)' }) };
  };
  const speech = createLocalSpeech('http://127.0.0.1:8765', fetcher);
  assert.equal((await speech.status()).status, 'ready');
  assert.equal(await speech.transcribe(new Float32Array(16000), 'apc_Arab'), 'hello');
  const upload = calls.at(-1), wav = upload.body;
  assert.equal(upload.url, 'http://127.0.0.1:8765/transcribe');
  assert.equal(upload.headers['X-Speech-Language'], 'apc_Arab');
  assert.equal(Buffer.from(wav).toString('ascii', 0, 4), 'RIFF');
  assert.equal(new DataView(wav.buffer).getUint32(24, true), 16000);
  assert.equal(wav.length, 44 + 32000);
  assert.equal(upload.headers['X-Speech-Session'], undefined);
  assert.deepEqual(await speech.recognize(new Float32Array(16000), 'auto', { session: 'abc' }), { text: 'hello', otherVoiceSeconds: 1.5 });
  assert.equal(calls.at(-1).headers['X-Speech-Session'], 'abc');

  const failing = createLocalSpeech('http://127.0.0.1:8765', async () => ({ ok: false, status: 503, json: async () => ({ error: 'The speech model is still loading' }) }));
  await assert.rejects(failing.transcribe(new Float32Array(16000), 'auto'), /still loading/);
  // CORS refusal: the normal request fails but an opaque one reaches the service.
  const blocked = createLocalSpeech('http://127.0.0.1:8765', async (_url, options) => { if (options.mode !== 'no-cors') throw TypeError('Failed to fetch'); return {}; });
  assert.equal((await blocked.status()).status, 'blocked');
  const offline = createLocalSpeech('http://127.0.0.1:8765', async () => { throw TypeError('Failed to fetch'); });
  assert.equal((await offline.status()).status, 'offline');

  assert.equal(speechProblem({ status: 'ready' }), null);
  assert.match(speechProblem({ status: 'loading' }), /still loading/);
  assert.match(speechProblem({ status: 'blocked' }, 'http://127.0.0.1:8765', 'https://meet.example'), /--allow-origin https:\/\/meet\.example/);
  assert.match(speechProblem({ status: 'offline' }, 'http://127.0.0.1:8765'), /npm run speech/);
});

test('TXT and SRT preserve mixed language and sort by speech time', () => {
  const entries = [{ start: 2000, end: 3100, username: 'B', text: 'hello' }, { start: 0, end: 1500, username: 'A', text: 'مرحبا' }];
  assert.match(exportTranscript(entries, 'txt'), /^\[00:00:00\] A: مرحبا/);
  assert.match(exportTranscript(entries, 'srt'), /1\n00:00:00,000 --> 00:00:01,500\nA: مرحبا/);
});
