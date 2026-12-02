import { createLocalSpeech, speechProblem } from './local-speech.js';
import { createMeetingSpeech } from './meeting-speech.js';
import { createMerger } from './transcript-merge.js';
import { createLevelGate, collapseLoops } from './speech-filter.js';

export function timestamp(ms, srt = false) {
  const n = Math.max(0, Math.floor(ms));
  return `${String(Math.floor(n / 3600000)).padStart(2, '0')}:${String(Math.floor(n / 60000) % 60).padStart(2, '0')}:${String(Math.floor(n / 1000) % 60).padStart(2, '0')}${srt ? ',' + String(n % 1000).padStart(3, '0') : ''}`;
}
// Captions in speech order, with each person's uninterrupted run of captions joined into one paragraph:
// a new paragraph starts only when someone else speaks.
export function paragraphs(segments) {
  const result = [];
  for (const s of [...segments].sort((a, b) => a.start - b.start)) {
    const last = result.at(-1), speaker = s.peerId ?? s.username;
    if (last && last.speaker === speaker) { last.text += ` ${s.text}`; last.end = Math.max(last.end, s.end); }
    else result.push({ speaker, username: s.username, start: s.start, end: s.end, text: s.text });
  }
  return result;
}
// TXT: the paragraphs shown in the meeting. SRT: one timed subtitle per caption.
export function exportTranscript(segments, format) {
  if (format === 'srt') return [...segments].sort((a, b) => a.start - b.start)
    .map((s, i) => `${i + 1}\n${timestamp(s.start, true)} --> ${timestamp(s.end, true)}\n${s.username}: ${s.text}\n`).join('\n');
  return paragraphs(segments).map(p => `[${timestamp(p.start)}] ${p.username}: ${p.text}`).join('\n');
}

export const correctionNotice = model => `Before captions are shown, the meeting server sends the recognized text to Google Gemini (${model}) to fix misheard words and leave out background sound, with the last few captions as context and speakers as “Speaker 1”, “Speaker 2”, not names. On Gemini’s free tier, Google may use this text to improve its products.`;

// What people read before they agree, when Gemini recognizes the speech: their voice itself goes to Google.
export const geminiConsent = model => `The host wants to transcribe everyone’s microphones. While you speak, your microphone audio is sent a few seconds at a time to the meeting server and on to Google Gemini (${model}), which writes it down, with the last few captions as context and speakers as “Speaker 1”, “Speaker 2”, not names. People talking near your microphone may be heard too. The text is shared with everyone in this call. On Gemini’s free tier, Google may use the audio and text to improve its products.`;

// Speech waiting for this computer's recognizer: 120 windows is about six minutes of continuous speech
// (each 4 s window brings 3 s of new speech).
const MAX_QUEUE = 120;

// Live transcription. The microphone is cut into speech segments in an AudioWorklet and recognized by Gemini through the
// meeting server (meeting-speech.js) or by the speech service on this computer (local-speech.js). The page joins the
// segments' texts and sends them to the meeting server, which shares them with the room.
export function setupTranscription({ $, state, rpc, microphone, notice, createSpeech = createLocalSpeech }) {
  let current = { phase: 'idle' }, segments = new Map(), ctx, source, capture, silent, generation = 0, starting = false, captureTrack = null;
  let speech = null, gemini = null, health = { status: 'unknown' }, healthTimer = null, queue = [], working = null, idleWaiters = [];
  const merger = createMerger();
  // Speech much quieter than this person's own voice is other people in the room: not recognized (speech-filter.js).
  const gate = createLevelGate();
  let skipped = 0, otherVoices = 0;
  const render = () => {
    const active = current.phase === 'recording', pending = current.phase === 'consent', finishing = current.phase === 'finishing', owner = state.room?.role === 'owner';
    $('transcriptionStatus').textContent = finishing ? 'Finishing: each computer is transcribing its remaining speech…' : active ? 'Transcription active' : pending ? 'Waiting for everyone to agree…' : 'Transcription stopped';
    $('transcriptionService').textContent = gemini ? `Speech is recognized by Google Gemini (${gemini.model}). Nothing to install on this computer.` : health.status === 'ready' ? `Speech recognized on this computer: ${health.model} (${health.device}).${health.languageHints === false ? ' This model detects the language itself, so the language choice does not change it.' : ''}`
      : health.status === 'unknown' || !speech ? 'Speech is recognized on each participant’s own computer.' : speechProblem(health, speech.url, location.origin);
    if (gemini) $('transcriptionConsentText').textContent = geminiConsent(gemini.model);
    if (health.status === 'ready') $('transcriptionService').textContent += { on: ' Only your voice is captioned: other people talking near your microphone are left out.',
      unavailable: ' The voice filter did not load (see the speech service window), so people talking near your microphone may be captioned too.' }[health.voiceFilter] || '';
    $('transcriptionConsentNote').textContent = health.status === 'unknown' || health.status === 'ready' || !speech ? '' : speechProblem(health, speech.url, location.origin);
    // The meeting server sends the text to Google to correct it: say so wherever people decide or watch.
    const corrected = current.correction ? correctionNotice(current.correction.model) : '';
    for (const note of ['transcriptionCorrection', 'transcriptionConsentCorrection']) { $(note).textContent = corrected; $(note).hidden = !corrected; }
    $('transcriptionStart').hidden = !owner || active || pending || finishing;
    $('transcriptionStart').disabled = !state.joined || !globalThis.AudioWorkletNode;
    $('transcriptionStop').hidden = !owner || (!active && !pending && !finishing);
    $('transcriptionStop').disabled = finishing;
    $('transcriptionConsent').hidden = !state.joined || !pending || current.approvedPeerIds?.includes(state.peerId);
    $('transcriptionWithdraw').hidden = !state.joined || (!active && !finishing);
    for (const format of ['txt', 'srt']) $(`transcript-${format}`).disabled = !segments.size;
  };
  // Only checked when transcription is about to involve this person: on a deployed site the browser may ask
  // for permission to reach this computer, which should not happen to people who never use transcription.
  async function checkService() {
    clearTimeout(healthTimer);
    if (!speech) return 'Join the meeting first.';
    health = await speech.status(); render();
    if (health.status === 'loading' && state.joined) healthTimer = setTimeout(checkService, 5000);
    return speechProblem(health, speech.url, location.origin);
  }
  const progress = () => {
    const jobs = [...queue, ...(working ? [working.job] : [])], seconds = Math.round(jobs.reduce((sum, job) => sum + job.duration, 0) / 1000);
    $('transcriptionQueue').textContent = [jobs.length ? `${gemini ? 'Gemini' : 'This computer'} is transcribing ${jobs.length} speech segment(s), about ${seconds} s of audio. Captions may be delayed.` : '',
      skipped ? `Left out ${skipped} segment(s) much quieter than your voice (people talking in the background).` : '',
      otherVoices >= 1 ? `Left out ${Math.round(otherVoices)} s of other people’s voices.` : ''].filter(Boolean).join(' ');
  };
  function enqueue(job) {
    if (queue.length >= MAX_QUEUE) { warning(`${gemini ? 'Gemini' : 'This computer'} cannot keep up with live transcription, so some speech was skipped.`); return; }
    queue.push(job); progress();
    if (!working) pump();
  }
  // One segment at a time, in order, so a slow computer delays captions but does not reorder or drop them.
  async function pump() {
    while (queue.length) {
      const job = queue.shift(), controller = new AbortController();
      working = { job, controller }; progress();
      try {
        // Only a service with the voice filter accepts the session header (an older one would refuse the request).
        const { text: recognized, otherVoiceSeconds } = await speech.recognize(job.samples, job.language, { signal: controller.signal, continues: job.continues, session: gemini || health.voiceFilter ? job.id : undefined });
        otherVoices += otherVoiceSeconds;
        if (controller.signal.aborted || job.id !== current.id) { merger.reset(); continue; }
        // Overlapping windows repeat about a second of speech; show each word once.
        // A stuck recognizer repeats a phrase far faster than anyone talks: keep it once.
        const { text, joined } = merger.add(collapseLoops(recognized, job.duration / 1000), { seq: job.seq, overlapSamples: job.overlapSamples, continues: job.continues });
        const end = job.offset + job.duration, start = Math.min(joined ? job.offset + job.overlapSamples / 16 : job.offset, end - 100);
        // continues: the speaker was still talking at the cut, so the server's corrector leaves the last sentence open.
        if (text) await rpc('transcriptionText', { id: job.id, seq: job.seq, offset: start, duration: end - start, text, language: job.language, continues: job.continues });
      } catch (error) {
        merger.reset();
        if (!controller.signal.aborted && job.id === current.id && current.phase !== 'idle') warning(`Some speech could not be transcribed: ${error.message}.`);
      }
    }
    working = null; progress();
    for (const resolve of idleWaiters.splice(0)) resolve();
  }
  const whenIdle = () => (working || queue.length ? new Promise(resolve => idleWaiters.push(resolve)) : Promise.resolve());
  function cancelQueue() { queue = []; working?.controller.abort(); merger.reset(); progress(); }
  // Tell the server once every segment captured before Stop has been transcribed and sent.
  function finish(id) {
    whenIdle().then(() => { if (current.id === id && current.phase === 'finishing') return rpc('transcriptionFlushed', { id }); })
      .catch(error => notice(error.message));
  }
  function stopCapture() {
    generation++; starting = false;
    if (capture) { capture.port.onmessage = null; capture.disconnect(); }
    source?.disconnect(); silent?.disconnect(); capture = source = silent = null;
    const old = ctx; ctx = null; old?.close().catch(() => {});
  }
  async function prepare() {
    if (!ctx) ctx = new AudioContext();
    await ctx.resume();
  }
  async function startCapture() {
    if (capture || starting || !state.joined) return;
    starting = true; const token = generation, id = current.id;
    try {
      await prepare(); const context = ctx;
      await context.audioWorklet.addModule('/transcription-worklet.js');
      if (token !== generation || current.id !== id || !state.joined) return;
      captureTrack = microphone(); if (!captureTrack) throw Error('Microphone unavailable');
      source = context.createMediaStreamSource(new MediaStream([captureTrack]));
      capture = new AudioWorkletNode(context, 'speech-capture');
      silent = context.createGain(); silent.gain.value = 0;
      source.connect(capture); capture.connect(silent); silent.connect(context.destination);
      let seq = 0; merger.reset(); gate.reset();
      const captureOffset = Math.max(0, Date.now() - current.startedAt);
      capture.port.onmessage = ({ data }) => {
        if (data.flushed) { stopCapture(); finish(id); return; }
        const { samples, startSample, overlapSamples = 0, continues = false } = data;
        const offset = captureOffset + startSample / 16, sequence = seq++;
        const muted = state.producers.find(p => p.appData.source === 'microphone')?.paused;
        if (muted || captureTrack?.readyState !== 'live' || token !== generation) return;
        if (!gate.check(samples).accept) { skipped++; progress(); return; }
        enqueue({ id, seq: sequence, offset, duration: samples.length / 16, samples, overlapSamples, continues, language: $('transcriptionLanguage').value });
      };
    } catch (error) {
      stopCapture(); notice(`Transcription capture failed: ${error.message}`);
      if (current.id === id && state.joined) rpc('transcriptionFailed', { id }).catch(() => {});
    } finally { if (token === generation) starting = false; }
  }
  function draw() {
    const list = $('transcript'), following = list.scrollHeight - list.scrollTop - list.clientHeight < 40; list.replaceChildren();
    for (const s of paragraphs(segments.values())) {
      const p = document.createElement('p'); p.dir = 'auto'; p.textContent = `[${timestamp(s.start)}] ${s.username}: ${s.text}`; list.append(p);
    }
    if (following) list.scrollTop = list.scrollHeight;
    render();
  }
  function segment(entry) {
    if (segments.has(entry.id)) return;
    segments.set(entry.id, { ...entry });
    if (segments.size > 2000) segments.delete(segments.keys().next().value);
    draw();
  }
  function update(next) {
    if (next.id && next.id !== current.id) { segments.clear(); $('transcript').replaceChildren(); $('transcriptionWarning').textContent = ''; skipped = otherVoices = 0; progress(); }
    const asked = next.phase === 'consent' && current.phase !== 'consent' && !next.approvedPeerIds?.includes(state.peerId);
    current = next; for (const entry of next.segments || []) segment(entry);
    render();
    if (current.phase === 'recording') startCapture();
    else if (current.phase === 'idle') { stopCapture(); cancelQueue(); }
    if (asked && state.joined) checkService().catch(() => {});
    if (next.reason) notice(next.reason);
  }
  const act = async (method, data, needsSpeech = false) => {
    try {
      if (needsSpeech) {
        const problem = await checkService();
        if (problem) throw Error(problem);
        await prepare();
      }
      await rpc(method, data);
    } catch (error) { notice(error.message); if (current.phase === 'idle') stopCapture(); }
  };
  $('transcriptionStart').onclick = () => act('transcriptionRequest', {}, true);
  $('transcriptionAllow').onclick = () => act('transcriptionConsent', { id: current.id, allow: true }, true);
  $('transcriptionDecline').onclick = $('transcriptionWithdraw').onclick = () => act('transcriptionConsent', { id: current.id, allow: false });
  $('transcriptionStop').onclick = () => act('transcriptionStop', { id: current.id });
  for (const format of ['txt', 'srt']) $(`transcript-${format}`).onclick = () => {
    const url = URL.createObjectURL(new Blob([exportTranscript([...segments.values()], format)], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `meeting-transcript.${format}`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  render();
  function warning(message) { $('transcriptionWarning').textContent = message; notice(message); }
  return { update, segment, warning,
    // The meeting server tells each page who recognizes speech: Gemini ({ model, peerId }), or the local speech service
    // expected at url (LOCAL_SPEECH_URL).
    configure(url, meeting = null) {
      gemini = meeting; speech = meeting ? createMeetingSpeech(meeting) : url ? createSpeech(url) : null;
      health = speech?.health || { status: 'unknown' }; render();
    },
    downloads() { return segments.size ? { txt: exportTranscript([...segments.values()], 'txt'), srt: exportTranscript([...segments.values()], 'srt') } : null; },
    flush({ id }) {
      if (id !== current.id) return;
      if (capture) capture.port.postMessage('flush');
      else finish(id);
    },
    resetAudio() { capture?.port.postMessage('reset'); },
    // The audio panel swapped the published microphone track: keep the same capture (and sequence) running on it.
    replaceMicrophone(track) {
      if (!capture || !ctx || !track) return;
      source?.disconnect();
      captureTrack = track; source = ctx.createMediaStreamSource(new MediaStream([track])); source.connect(capture);
    },
    leave() { stopCapture(); cancelQueue(); clearTimeout(healthTimer); current = { ...current, phase: 'idle' }; render(); },
  };
}
