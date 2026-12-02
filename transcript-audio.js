// Speech recognition by Gemini: one clip of a participant's microphone in, its caption out. Used instead of the local
// speech service (speech/) when TRANSCRIPTION_ENGINE is gemini. The meeting server makes the call, so the API key never
// reaches a browser. The clip goes to Google, and participants are told so before they agree (client/transcription.js).
// One call does what Omnilingual ASR and the caption correction did in two: it hears the audio and knows the meeting so far.
import { LANGUAGE_NAMES } from './transcript-correction.js';

export const DEFAULT_TRANSCRIBE_MODEL = 'gemini-3.5-flash-lite';
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
// Gemini answers this when the participant says nothing in the clip.
export const NONE = '[NONE]';

export const TRANSCRIBE_INSTRUCTIONS = `You write live captions for a meeting. You get a few seconds of audio from one participant's own \
microphone. Write down, word for word, what that participant says in it.

Whose voice:
- The participant sits at the microphone: theirs is the closest, loudest and clearest voice.
- The microphone may also pick up other people in the room, a TV, radio, video or song, or another meeting participant coming out of \
the loudspeakers. They are quieter, further away or echoing. Never write what they say, even when you understand every word and the \
participant is silent.
- If the participant says nothing in the clip (only other voices, noise, breathing, typing, music or silence), reply with exactly ${NONE}.

How to write it:
- Keep the language and dialect as spoken. The participants speak mostly Arabic, Lebanese (North Levantine) dialect or Modern Standard \
Arabic, often mixed with English words in the same sentence, and sometimes English. Never turn dialect into Modern Standard Arabic and never \
translate. Write Arabic in Arabic letters and English words in English letters.
- Keep repetitions people really make ("لا لا لا"). Leave out "um" and "uh".
- The clip may start or end in the middle of a sentence. Write only the words you hear in it: never complete or guess what comes \
before or after.
- Use the earlier part of the meeting only to recognise names, terms and the topic. Never copy it into your answer.
- Add punctuation. Reply with the caption only: no speaker name, no notes, no quotation marks.`;

export function transcribePrompt({ language = 'auto', context = [], speaker = '', continues = false } = {}) {
  const lines = [`Spoken language: ${LANGUAGE_NAMES[language] || LANGUAGE_NAMES.auto}`];
  if (context.length) lines.push(`Earlier in the meeting (context only, do not repeat it):\n${context.map(c => `${c.speaker}: ${c.text}`).join('\n')}`);
  if (continues) lines.push('The participant may still be talking when the clip ends: do not finish their last sentence.');
  lines.push(`Write what the participant${speaker ? ` (${speaker})` : ''} at the microphone says in this clip:`);
  return lines.join('\n');
}

// Google's dedicated speech models (gemini-3.5-transcribe) take the audio alone: no instructions and no context.
const audioOnly = model => /transcribe/.test(model);

// transcribe(wav: Buffer, options) -> { text, ms, usage }; text is '' when the participant said nothing.
// Throws an Error with .status and, for a request limit, .retryAfterMs.
export function createTranscriber({ apiKey, model = DEFAULT_TRANSCRIBE_MODEL, thinking = 'minimal', timeoutMs = 10000, fetch = globalThis.fetch, api = API }) {
  if (!apiKey) throw Error('Set GEMINI_API_KEY to transcribe with Gemini');
  return async function transcribe(wav, options = {}) {
    const started = performance.now();
    const response = await fetch(`${api}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(audioOnly(model) ? { contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } }] }] } : {
        systemInstruction: { parts: [{ text: TRANSCRIBE_INSTRUCTIONS }] },
        contents: [{ role: 'user', parts: [{ text: transcribePrompt(options) }, { inlineData: { mimeType: 'audio/wav', data: wav.toString('base64') } }] }],
        // A few seconds of speech is well under 400 tokens: a runaway answer is cut off.
        generationConfig: { maxOutputTokens: 400, ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) }
      }),
      signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const delay = (data.error?.details || []).find(d => d.retryDelay)?.retryDelay;
      throw Object.assign(Error(`Gemini ${response.status}: ${data.error?.message || 'error'}`), { status: response.status, ...(delay ? { retryAfterMs: Math.ceil(parseFloat(delay) * 1000) } : {}) });
    }
    const answer = (data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').replace(/\s+/g, ' ').trim();
    let text = answer.replaceAll(NONE, '').trim();
    if (!/[\p{L}\p{N}]/u.test(text)) text = '';
    // The sentence goes on in the next clip: a full stop at the cut would split it.
    if (options.continues) text = text.replace(/[.,;:!?،؛؟…]+$/u, '');
    return { text, ms: Math.round(performance.now() - started), usage: { inputTokens: data.usageMetadata?.promptTokenCount, outputTokens: data.usageMetadata?.candidatesTokenCount } };
  };
}
