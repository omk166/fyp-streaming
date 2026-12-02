// Optional clean-up of recognized text with a small Gemini model, after Omnilingual ASR: fixes misheard or cut-off
// words and adds punctuation, without changing language, dialect or meaning. Only text is sent, never audio.
// Any failure, or an answer that strays too far from the input, keeps the original text.
// gemini-3.5-flash-lite: the fastest reliable small model in speech/MODEL-EXPERIMENTS.md (median 0.9 s per caption).
export const DEFAULT_CORRECTION_MODEL = 'gemini-3.5-flash-lite';
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
export const CORRECTION_LANGUAGES = ['auto', 'apc_Arab', 'arb_Arab', 'eng_Latn'];
// An answer that changes or removes more than half the words is rewriting, not correcting (a whole caption of background
// is dropped only when Gemini answers [OMIT]). Measured 1 Dec: without it, Gemini removed a sentence the speaker had
// really said four times.
const MAX_CHANGED_WORDS = 0.5;

export const LANGUAGE_NAMES = {
  auto: 'Arabic and/or English, possibly mixed in one sentence',
  apc_Arab: 'Lebanese (North Levantine) Arabic, possibly mixed with English',
  arb_Arab: 'Modern Standard Arabic',
  eng_Latn: 'English'
};

// Gemini answers this instead of a caption when nothing in it was said by the speaker in the meeting.
export const OMIT = '[OMIT]';

export const CORRECTION_INSTRUCTIONS = `You correct live meeting captions. A speech recognition model writes them from each participant's \
microphone, a few seconds of speech at a time.

The captions are mostly in Arabic: Lebanese (North Levantine) dialect or Modern Standard Arabic, often mixed with English words in \
the same sentence. Some are in English. The recognizer usually hears correctly, but it sometimes:
- writes a similar-sounding wrong word, cuts a word short, splits or joins words wrongly, or drops a short word;
- starts a caption by repeating the last words of the speaker's previous caption;
- writes down sounds that are not the speaker: people talking or a TV, radio, video or song in the background, another \
participant's voice coming out of the speaker's loudspeakers, or noise turned into words. Distant talkers, and speech in another \
language than the one the recognizer was set to, come out as real words that make no sense together ("the river was ordered at the \
window than a cold of the money");
- gets stuck and repeats a phrase on and on ("and then the road and then the road and then the road").

Rules:
- A caption may start or end in the middle of a sentence. Read the earlier part of the meeting to follow the topic, the names and \
the speaker's unfinished sentence, and use it to decide which word was meant.
- Fix only words that are clearly wrong in context, choosing the word that sounds closest to what was written.
- Keep everything else as spoken: the same language and dialect (never turn Lebanese or another dialect into Modern Standard \
Arabic), the same mix of Arabic and English, the same word order. Do not translate, summarise, rephrase or add content.
- An English word that came out in Arabic letters (for example ميتينغ for "meeting") may be written in English.
- Add punctuation, and standard spelling (for example hamza) where a word is otherwise right.
- Remove words that clearly are not the speaker's own talk: at the very start of the caption, words that only repeat the end of the \
speaker's previous caption; words that repeat, word for word, what another participant said just before (their voice picked up \
from a loudspeaker); text that has nothing to do with the conversation, such as a TV or radio broadcast, a song, a video's \
sign-off, or a meaningless syllable over and over.
- People do repeat themselves ("لا لا لا", "yes yes", a sentence said twice): keep those repetitions.
- A phrase looping on and on is the recognizer stuck: keep it once, or leave it out if it makes no sense.
- If nothing in the caption is the speaker's own talk, reply with exactly ${OMIT}. That includes a caption that makes no sense at \
all, in any language, even read with the earlier part of the meeting. A caption with mistakes that still says something is the \
speaker: correct it.
- If you are not sure a word is wrong or does not belong, leave it: losing real speech is worse than keeping a stray word.
- Never repeat or correct the earlier part of the meeting: reply with the corrected caption only.`;

const words = text => text.split(/\s+/).filter(Boolean);
function wordEdits(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
// Punctuation and Arabic spelling variants don't count as changed words.
const plain = text => words(text.toLocaleLowerCase().replace(/[ً-ْٰـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}\s]/gu, ' '));

// context: earlier captions of the meeting, oldest first, as text or [{ speaker, text }].
// continues: the speaker was still talking when this caption was cut, so its last sentence goes on in the next one.
export function correctionRequest(text, { language = 'auto', glossary = [], context = '', speaker = '', continues = false } = {}) {
  const lines = [`Spoken language: ${LANGUAGE_NAMES[language] || LANGUAGE_NAMES.auto}`];
  if (glossary.length) lines.push(`Names and terms that may come up: ${glossary.join(', ')}`);
  const earlier = Array.isArray(context) ? context.map(c => c.speaker ? `${c.speaker}: ${c.text}` : c.text).join('\n') : context;
  if (earlier) lines.push(`Earlier in the meeting (context only, do not repeat it):\n${earlier}`);
  if (continues) lines.push('The speaker was still talking when this caption was cut: do not finish or close its last sentence.');
  lines.push(`Caption to correct${speaker ? ` (${speaker})` : ''}: ${text}`);
  return lines.join('\n');
}

// api: the Gemini REST base URL (tests point it at a fake server).
export function createCorrector({ apiKey, model = DEFAULT_CORRECTION_MODEL, thinking = 'minimal', timeoutMs = 8000, fetch = globalThis.fetch, api = API }) {
  if (!apiKey) throw Error('Set GEMINI_API_KEY to correct captions with Gemini');
  return async function correct(text, options = {}) {
    const started = performance.now();
    const keep = reason => ({ text, changed: false, kept: reason, ms: Math.round(performance.now() - started) });
    if (!words(text).length) return keep('empty');
    let data;
    try {
      const response = await fetch(`${api}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: CORRECTION_INSTRUCTIONS }] },
          contents: [{ role: 'user', parts: [{ text: correctionRequest(text, options) }] }],
          generationConfig: thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}
        }),
        signal: AbortSignal.timeout(timeoutMs)
      });
      data = await response.json();
      if (!response.ok) {
        // A request limit (429) says how long to wait, e.g. { '@type': '...RetryInfo', retryDelay: '23s' }.
        const delay = (data.error?.details || []).find(d => d.retryDelay)?.retryDelay;
        return { ...keep(`Gemini ${response.status}: ${data.error?.message || 'error'}`), ...(delay ? { retryAfterMs: Math.ceil(parseFloat(delay) * 1000) } : {}) };
      }
    } catch (error) {
      return keep(error.name === 'TimeoutError' ? 'timeout' : error.message);
    }
    const usage = { inputTokens: data.usageMetadata?.promptTokenCount, outputTokens: data.usageMetadata?.candidatesTokenCount };
    let answer = (data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
    // Nothing in it was the speaker (background, another participant's voice, noise): the caption is dropped.
    if (answer.replace(/[\s."'`]/g, '') === OMIT) return { text: '', changed: true, omitted: true, changedWords: plain(text).length, ms: Math.round(performance.now() - started), usage };
    // The sentence goes on in the next caption: a full stop or comma at the cut would split it ("شكراً. لكم").
    if (options.continues) answer = answer.replace(/[.,;:!?،؛؟…]+$/u, '');
    if (!answer) return { ...keep('no answer'), usage };
    const before = plain(text), changedWords = wordEdits(before, plain(answer));
    if (changedWords > MAX_CHANGED_WORDS * before.length) return { ...keep(`rewrote ${changedWords} of ${before.length} words`), usage };
    return { text: answer, changed: answer !== text, changedWords, ms: Math.round(performance.now() - started), usage };
  };
}
