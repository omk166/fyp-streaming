import assert from 'node:assert/strict';
import test from 'node:test';
import { createCorrector, correctionRequest, CORRECTION_INSTRUCTIONS } from '../transcript-correction.js';

const answering = (text, status = 200) => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: status === 200, status, json: async () => status === 200
      ? { candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 12 } }
      : { error: { message: 'bad request' } } };
  };
  return { fetch, calls };
};

test('sends the text with the language and returns the correction', async () => {
  const { fetch, calls } = answering('سنناقش خطة المشروع.');
  const correct = createCorrector({ apiKey: 'test-key', model: 'small-model', fetch });
  const result = await correct('سنناقش قطة المشروع', { language: 'arb_Arab', glossary: ['mediasoup'] });
  assert.equal(result.text, 'سنناقش خطة المشروع.');
  assert.equal(result.changedWords, 1);
  assert.deepEqual(result.usage, { inputTokens: 90, outputTokens: 12 });
  assert.match(calls[0].url, /\/models\/small-model:generateContent$/);
  assert.equal(calls[0].init.headers['x-goog-api-key'], 'test-key');
  const sent = calls[0].body.contents[0].parts[0].text;
  assert.match(sent, /Modern Standard Arabic/);
  assert.match(sent, /mediasoup/);
  assert.match(sent, /سنناقش قطة المشروع$/);
  assert.match(calls[0].body.systemInstruction.parts[0].text, /never turn Lebanese/);
});

test('keeps the original when the answer rewrites most of it', async () => {
  const { fetch } = answering('this is a completely different sentence now');
  const result = await createCorrector({ apiKey: 'k', fetch })('we are testing the meeting system');
  assert.equal(result.text, 'we are testing the meeting system');
  assert.equal(result.changed, false);
  assert.match(result.kept, /rewrote/);
});

test('keeps the original when Gemini fails or times out', async () => {
  const { fetch } = answering('', 400);
  const failed = await createCorrector({ apiKey: 'k', fetch })('hello there');
  assert.deepEqual([failed.text, failed.kept], ['hello there', 'Gemini 400: bad request']);
  const slow = (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  const late = await createCorrector({ apiKey: 'k', fetch: slow, timeoutMs: 20 })('hello there');
  assert.deepEqual([late.text, late.kept], ['hello there', 'timeout']);
});

test('sends nothing for empty text and needs a key', async () => {
  const { fetch, calls } = answering('x');
  assert.equal((await createCorrector({ apiKey: 'k', fetch })('  ')).kept, 'empty');
  assert.equal(calls.length, 0);
  assert.throws(() => createCorrector({ apiKey: '' }), /GEMINI_API_KEY/);
  assert.doesNotMatch(correctionRequest('hi'), /Names and terms/);
});

test('earlier captions go in as context, with the cut sentence left open', () => {
  const request = correctionRequest('قطة المشروع', { context: [{ speaker: 'Speaker 1', text: 'سنناقش اليوم' }, { speaker: 'Speaker 2', text: 'okay' }], speaker: 'Speaker 1', continues: true });
  assert.match(request, /Earlier in the meeting \(context only, do not repeat it\):\nSpeaker 1: سنناقش اليوم\nSpeaker 2: okay\n/);
  assert.match(request, /do not finish or close its last sentence/);
  assert.match(request, /Caption to correct \(Speaker 1\): قطة المشروع$/);
  assert.doesNotMatch(correctionRequest('hi', { context: [] }), /Earlier|still talking/);
  assert.match(correctionRequest('hi', { context: 'plain earlier text' }), /\nplain earlier text\n/);
});

test('a caption cut mid-speech keeps its sentence open, and a request limit says when to retry', async () => {
  const { fetch } = answering('شكراً.');
  assert.equal((await createCorrector({ apiKey: 'k', fetch })('شكرا', { continues: true })).text, 'شكراً');
  assert.equal((await createCorrector({ apiKey: 'k', fetch })('شكرا')).text, 'شكراً.');
  const limited = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'quota', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '23.5s' }] } }) });
  const result = await createCorrector({ apiKey: 'k', fetch: limited })('hello');
  assert.deepEqual([result.text, result.retryAfterMs], ['hello', 23500]);
});

test('background is removed, a caption that is all background is dropped, rewriting is still refused', async () => {
  assert.match(CORRECTION_INSTRUCTIONS, /mostly in Arabic: Lebanese/);
  assert.match(CORRECTION_INSTRUCTIONS, /\[OMIT\]/);
  const answer = text => createCorrector({ apiKey: 'k', fetch: answering(text).fetch });
  const trimmed = await answer('okay the budget is ready')('okay the budget is ready اشتركوا في القناة');
  assert.deepEqual([trimmed.text, trimmed.kept], ['okay the budget is ready', undefined], 'removing some words is allowed');
  const most = await answer('okay the budget')('okay the budget okay the budget okay the budget');
  assert.deepEqual([most.text, most.kept], ['okay the budget okay the budget okay the budget', 'rewrote 6 of 9 words'], 'removing most of them is not');
  const dropped = await answer('[OMIT]')('اشتركوا في القناة');
  assert.deepEqual([dropped.text, dropped.omitted, dropped.changed], ['', true, true]);
  assert.equal((await answer('"[OMIT]".')('noise words')).omitted, true);
  assert.match((await answer('okay the price is high now')('okay the budget')).kept, /rewrote 4 of 3/, 'added words count too');
});
