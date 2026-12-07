import { createRoomRecording } from './recording.js';
import { CORRECTION_LANGUAGES } from './transcript-correction.js';

// Speech recognition runs on each participant's own computer (speech/service.py, Omnilingual ASR).
// Audio never reaches this server: browsers send only recognized text, and the server
// stamps the authenticated speaker and shares the text with the room.
const FINISH_TIMEOUT_MS = 120000; // Local recognition may lag behind speech on slower computers.
// Optional correction (transcript-correction.js): each caption is held until Gemini's correction comes back (about
// 0.65 s), and only the corrected text is shared. If Gemini fails, is too slow or the call budget is used up, the
// recognized text is shared instead, so no speech is lost. Gemini gets the earlier captions as context, with speakers
// as "Speaker 1", "Speaker 2" (never their names).
const CONTEXT_LINES = 8, CONTEXT_CHARS = 800; // about the last 20-30 s of conversation
const MAX_CORRECTING = 6; // calls in flight per room; past that, captions are shared as recognized
const LIMIT_PAUSE_MS = 60000; // after Gemini says its request limit is reached without saying for how long
const MAX_WAIT_MS = 2000; // a caption waits this long at most for a call in the budget, then is shared as recognized

// Calls allowed per minute, shared by every room on this server (Gemini's limits are per API key):
// { take(): ms to wait for the next call, or Infinity when it is further away than MAX_WAIT_MS }. 0 means no limit.
export function createCallBudget(perMinute, now = Date.now) {
  const calls = [];
  return {
    take() {
      if (!perMinute) return 0;
      const t = now();
      while (calls.length && calls[0] <= t - 60000) calls.shift();
      const at = calls.length < perMinute ? t : calls[calls.length - perMinute] + 60000;
      if (at - t > MAX_WAIT_MS) return Infinity;
      calls.push(at); return at - t;
    },
  };
}

export function createTranscription({ peers, publish, now = Date.now, finishTimeoutMs = FINISH_TIMEOUT_MS, corrector = null, budget = createCallBudget(0) }) {
  let history = [], sequences = new Map(), finishing = null, speakers = new Map(), correcting = 0, pausedUntil = 0;
  const held = new Set(); // captions waiting for their correction: in the history (for context), not yet shared
  const correction = corrector ? { model: corrector.model } : null;
  const shared = () => history.filter(entry => !held.has(entry));
  const snapshot = () => ({ ...policy.snapshot(), ...(finishing ? { phase: 'finishing' } : {}), segments: shared(), correction });
  const cancel = () => {
    if (finishing) clearTimeout(finishing.timer);
    finishing = null;
  };
  const policy = createRoomRecording({ peers, now, requireConsent: false, publish(data) {
    if (data.phase === 'idle') cancel();
    publish('transcriptionState', { ...data, segments: shared(), correction,
      reason: data.reason?.replaceAll('recording', 'transcription').replaceAll('Recording', 'Transcription') });
  } });
  const speaker = peerId => {
    if (!speakers.has(peerId)) speakers.set(peerId, `Speaker ${speakers.size + 1}`);
    return speakers.get(peerId);
  };
  // The captions before this one, oldest first (corrected, except ones whose correction is still on its way), with each
  // speaker's uninterrupted captions joined into one line, as the pages show them.
  function earlier(entry) {
    const lines = []; let chars = 0, count = 0;
    for (let i = history.indexOf(entry) - 1; i >= 0 && count < CONTEXT_LINES; i--, count++) {
      chars += history[i].text.length; if (chars > CONTEXT_CHARS) break;
      const line = { speaker: speaker(history[i].peerId), text: history[i].text };
      if (lines[0]?.speaker === line.speaker) lines[0].text = `${line.text} ${lines[0].text}`;
      else lines.unshift(line);
    }
    return lines;
  }
  // A caption from an earlier session, or one already dropped from the history, is not brought back.
  function share(entry) {
    held.delete(entry);
    if (history.includes(entry)) publish('transcriptSegment', { ...entry });
  }
  async function correct(entry, { language, continues }) {
    const wait = correcting < MAX_CORRECTING && now() >= pausedUntil ? budget.take() : Infinity;
    if (wait === Infinity) return share(entry);
    held.add(entry); correcting++;
    try {
      if (wait) await new Promise(resolve => setTimeout(resolve, wait).unref?.());
      const result = await corrector.correct(entry.text, { language, continues, speaker: speaker(entry.peerId), context: earlier(entry) });
      if (result.kept?.startsWith('Gemini 429')) {
        pausedUntil = now() + (result.retryAfterMs || LIMIT_PAUSE_MS);
        publish('transcriptionWarning', { message: 'Gemini’s request limit was reached, so captions are shown as recognized for now.' });
      }
      // All background, another participant's voice or noise: not shown, and not used as context.
      if (result.omitted) { const at = history.indexOf(entry); if (at >= 0) history.splice(at, 1); }
      else if (result.changed) entry.text = result.text.slice(0, 2000);
    } catch {} finally { correcting--; share(entry); maybeFinish(); }
  }
  // The session ends once every computer has sent its last speech and every correction has come back.
  function maybeFinish() {
    if (!finishing || finishing.waiting.size || held.size) return;
    const { peer, id, timer } = finishing; clearTimeout(timer); finishing = null;
    policy.stop(peer, id);
  }
  return {
    snapshot,
    request(peer) {
      if (!peers.has(peer) || peer.role !== 'owner' || policy.snapshot().phase !== 'idle') throw Error('Only the owner can start an idle transcription session');
      history = []; sequences.clear(); speakers.clear(); held.clear(); return policy.request(peer);
    },
    stop(peer, id) {
      const active = policy.snapshot();
      if (!peers.has(peer) || peer.role !== 'owner' || active.id !== id || active.phase !== 'recording') throw Error('Only the owner can stop the current transcription');
      if (finishing) return snapshot();
      finishing = { peer, id, waiting: new Set([...peers].map(p => p.id)) };
      finishing.timer = setTimeout(() => {
        if (!finishing) return;
        publish('transcriptionWarning', { message: 'A participant’s computer did not finish transcribing in time; their last sentences may be missing.' });
        finishing.waiting.clear(); maybeFinish();
      }, finishTimeoutMs); finishing.timer.unref?.();
      publish('transcriptionState', snapshot()); publish('transcriptionFlush', { id });
      return snapshot();
    },
    // The participant's computer has transcribed all of its remaining speech.
    flushed(peer, id) {
      if (!peers.has(peer) || finishing?.id !== id) throw Error('No matching transcription is finishing');
      finishing.waiting.delete(peer.id); maybeFinish(); return {};
    },
    failed(peer, id) {
      if (!peers.has(peer) || policy.snapshot().id !== id) throw Error('No matching transcription session');
      publish('transcriptionWarning', { message: 'A participant’s computer could not capture their speech, so it is missing from the transcript.' });
      finishing?.waiting.delete(peer.id); maybeFinish(); return {};
    },
    // One recognized speech segment from a participant's own computer.
    text(peer, data) {
      const active = policy.snapshot();
      if (!peers.has(peer) || active.phase !== 'recording' || active.id !== data?.id || (finishing && !finishing.waiting.has(peer.id))) throw Error('Transcription is not running for you');
      // offset is when the speech started (ms since the session began). Recognition may finish much later.
      if (!Number.isInteger(data.seq) || data.seq <= (sequences.get(peer.id) ?? -1) || !Number.isFinite(data.offset) || data.offset < 0 || data.offset > now() - active.startedAt + 1000) throw Error('Invalid speech sequence');
      if (!Number.isFinite(data.duration) || data.duration < 100 || data.duration > 40000) throw Error('Invalid speech duration');
      if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 2000) throw Error('Invalid transcript text');
      sequences.set(peer.id, data.seq);
      // Speaker identity comes from the authenticated session, never from the client.
      const entry = { id: `${active.id}:${peer.id}:${data.seq}`, peerId: peer.id, username: peer.username,
        start: data.offset, end: data.offset + data.duration, text: data.text.trim() };
      history.push(entry); if (history.length > 2000) history.shift();
      if (corrector) correct(entry, { language: CORRECTION_LANGUAGES.includes(data.language) ? data.language : 'auto', continues: data.continues === true });
      else share(entry);
      return { accepted: true };
    },
    // People who join while it is running are transcribed too.
    beforeJoin() {}, membershipChanged() {},
    memberLeft(id) { if (finishing) finishing.waiting.delete(id); policy.memberLeft(id); maybeFinish(); },
    dispose() { cancel(); history = []; held.clear(); policy.dispose(); },
  };
}
