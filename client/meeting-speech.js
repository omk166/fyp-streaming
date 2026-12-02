// Speech recognition through the meeting server, which passes each speech segment to Google Gemini (transcript-audio.js).
// Same shape as the local speech service (local-speech.js), so client/transcription.js uses either one.
import { encodeWav } from './audio/dsp.js';

export function createMeetingSpeech({ model, peerId }, fetcher = (...args) => fetch(...args)) {
  const health = { status: 'ready', engine: 'gemini', model, languageHints: true };
  return {
    url: null, health,
    async status() { return health; },
    // { text, otherVoiceSeconds }; session is the transcription's id. The server checks consent for every segment.
    async recognize(samples, language, { signal, session, continues = false } = {}) {
      const response = await fetcher('/api/transcribe', { method: 'POST', signal, body: encodeWav(samples, 16000),
        headers: { 'Content-Type': 'audio/wav', 'X-Meeting-Peer': peerId, 'X-Speech-Session': session, 'X-Speech-Language': language, 'X-Speech-Continues': continues ? '1' : '0' } });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(body.error || `the meeting server answered HTTP ${response.status}`);
      return { text: typeof body.text === 'string' ? body.text.trim() : '', otherVoiceSeconds: 0 };
    },
  };
}
