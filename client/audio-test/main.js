// Audio test page: compare Off, Browser and Ours on this machine with measurements only.
import { createOursPipeline, oursSupport } from '../audio/pipeline.js';
import { createPlayout } from '../audio/playout.js';
import { MODES, browserConstraints, readSettings, compareSettings, formatSettings, loadPrefs } from '../audio/modes.js';
import { encodeWav, estimateDelay, Downsampler, meanSquare, powerDb, rmsDbfs, speechToNoise, frameLevels, wordErrorRate } from '../audio/dsp.js';
import { speechLikeClip, pinkNoise, averageTo16k } from './signals.js';
import { SCRIPT } from './script.js';
import { DOUBLE_TALK, doubleTalkSeconds, gateFarEnd, doubleTalkLevels } from './doubletalk.js';
import { SpeechBuffer } from '../../public/speech-buffer.js';
import { createLocalSpeech, speechProblem } from '../local-speech.js';

const RATE = 48000, LEAD_IN = 3, TAKE_SECONDS = 20;
const ECHO_SILENCE = 1.5, ECHO_CLIP = 8, ECHO_TAIL = 0.7;
export { SCRIPT };
const ORDER = ['off', 'browser', 'ours'];
const $ = id => document.getElementById(id);
const results = Object.fromEntries(ORDER.map(mode => [mode, { take: null, echo: null, recognition: null, doubletalk: null, dtRecognition: null }]));
let busy = false, stopRequested = null;
const round = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? null : Number(v.toFixed(d)));

$('script').textContent = $('dtScript').textContent = SCRIPT;
const saved = loadPrefs((() => { try { return localStorage; } catch { return null; } })());
$('echoSwitch').checked = saved.echo; $('noiseSwitch').checked = saved.noise;
const unsupported = oursSupport();
$('capability').textContent = `Browser: ${navigator.userAgent}. ${unsupported ? `Ours cannot run here: ${unsupported}.` : 'AudioWorklet, WebAssembly and Workers are available.'} ${'PressureObserver' in globalThis ? 'CPU pressure readings are available.' : 'This browser offers no CPU pressure readings.'}`;

function setStatus(text) { $('status').textContent = text; }
function setError(text) { $('error').textContent = text || ''; }
function lock(on) {
  busy = on;
  for (const b of document.querySelectorAll('button[data-record]')) b.disabled = on;
  $('echoRun').disabled = $('dtRun').disabled = on; $('werRun').disabled = on || !recordings().length;
  $('echoSwitch').disabled = $('noiseSwitch').disabled = on;
}
const switches = () => ({ echo: $('echoSwitch').checked, noise: $('noiseSwitch').checked });

// ---- Capture per mode. Browser also gets a parallel unprocessed capture when the browser allows it,
// so latency and in-run echo reduction can be measured against the same sound.
async function microphone(constraints) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
  return stream.getAudioTracks()[0];
}
function closeCapture(c) { c.pipeline?.dispose(); c.track?.stop(); if (c.raw !== c.track) c.raw?.stop(); }
// extra: constraint overrides for the mode under test (the benchmark uses { autoGainControl: false } on Browser).
async function openMode(mode, extra = {}) {
  const prefs = { mode, ...switches() }, requested = { ...browserConstraints(prefs), ...extra };
  const c = { mode, prefs, requested, track: null, raw: null, pipeline: null, notes: [], stats: null };
  try {
    if (mode === 'off') { c.track = c.raw = await microphone(requested); }
    else if (mode === 'browser') {
      c.track = await microphone(requested);
      const raw = await microphone(browserConstraints({ mode: 'off' }));
      const processed = readSettings(c.track), unprocessed = readSettings(raw);
      const separate = !compareSettings(requested, processed).ignored.length && ![unprocessed.echoCancellation, unprocessed.noiseSuppression, unprocessed.autoGainControl].includes(true);
      if (separate) c.raw = raw;
      else { raw.stop(); c.notes.push('The browser would not keep an unprocessed copy of the microphone open next to the processed one, so latency and in-run echo reduction were not measured for Browser.'); }
    } else {
      c.raw = await microphone(requested);
      c.pipeline = await createOursPipeline({ source: c.raw, ...switches(), onStats: s => { c.stats = JSON.parse(JSON.stringify(s)); } });
      c.track = c.pipeline.track;
    }
    c.settings = readSettings(mode === 'ours' ? c.raw : c.track);
    c.rawSettings = c.raw && c.raw !== c.track ? readSettings(c.raw) : null;
    return c;
  } catch (error) { closeCapture(c); throw error; }
}

// ---- Sample-aligned recording of the track under test (and the raw reference) in one AudioContext.
function concat(parts) { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; }
async function record(c, seconds, { onChunk = () => {}, onTime = () => {} } = {}) {
  const ctx = new AudioContext({ sampleRate: RATE });
  try {
    await ctx.resume();
    await ctx.audioWorklet.addModule('/audio/recorder-worklet.js');
    const node = new AudioWorkletNode(ctx, 'pcm-recorder', { numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [1] });
    const mute = ctx.createGain(); mute.gain.value = 0; node.connect(mute).connect(ctx.destination);
    ctx.createMediaStreamSource(new MediaStream([c.track])).connect(node, 0, 0);
    const separateRaw = c.raw && c.raw !== c.track;
    if (separateRaw) ctx.createMediaStreamSource(new MediaStream([c.raw])).connect(node, 0, 1);
    const a = [], b = []; let total = 0, stopping = false;
    stopRequested = () => { if (!stopping) { stopping = true; node.port.postMessage('stop'); } };
    await new Promise(resolve => {
      node.port.onmessage = ({ data }) => {
        if (data.done) return resolve();
        a.push(data.a); b.push(data.b); total += data.a.length;
        onChunk(data.a); onTime(total / RATE);
        if (total >= seconds * RATE) stopRequested();
      };
    });
    const out = concat(a);
    return { out, raw: separateRaw ? concat(b) : c.raw === c.track ? out : null };
  } finally { stopRequested = null; ctx.close().catch(() => {}); }
}

// Delay of `out` relative to `raw`, from the speech part of a take (both recorded in one context).
function measureLatency(raw, out, fromSeconds = 0) {
  const down = x => new Downsampler().process(x.subarray(Math.round(fromSeconds * RATE)));
  const a = down(raw), b = down(out);
  if (a.length < 16000 || powerDb(meanSquare(a)) < -55 || powerDb(meanSquare(b)) < -60) return null;
  const { lag, confidence } = estimateDelay(a, b, Math.round(0.4 * 16000));
  return confidence > 8 ? { ms: lag / 16, confidence: Math.round(confidence) } : null;
}

// ---- Optional noise clip and CPU pressure.
function startNoise(levelDb) {
  const ctx = new AudioContext({ sampleRate: RATE }), buffer = ctx.createBuffer(1, RATE * 10, RATE);
  buffer.copyToChannel(pinkNoise(RATE, 10, levelDb), 0);
  const source = ctx.createBufferSource(); source.buffer = buffer; source.loop = true; source.connect(ctx.destination); source.start();
  return { levelDb, stop: () => { try { source.stop(); } catch { /* stopped */ } ctx.close().catch(() => {}); } };
}
function watchPressure() {
  if (!('PressureObserver' in globalThis)) return { stop: () => null };
  const order = ['nominal', 'fair', 'serious', 'critical']; let worst = null;
  let observer;
  try {
    observer = new PressureObserver(records => { for (const r of records) if (order.indexOf(r.state) > order.indexOf(worst)) worst = r.state; });
    observer.observe('cpu', { sampleInterval: 1000 }).catch(() => {});
  } catch { return { stop: () => null }; }
  return { stop: () => { observer.disconnect(); return worst || 'no reading'; } };
}

// ---- 1. A/B recording.
function buildTakes() {
  for (const mode of ORDER) {
    const box = document.createElement('section'); box.className = 'take'; box.setAttribute('aria-label', `${MODES[mode].label} recording`);
    box.innerHTML = `<h3>${MODES[mode].label}</h3><button data-record="${mode}">Record</button><button class="secondary" data-stop="${mode}" disabled>Stop</button>
      <p class="cue" id="cue-${mode}" role="status"></p><div class="meter" aria-hidden="true"><span id="meter-${mode}"></span></div>
      <p class="note" id="take-${mode}"></p><div id="playback-${mode}"></div><canvas id="graph-${mode}" width="600" height="70" aria-label="Level over time" hidden></canvas>`;
    $('takes').append(box);
    box.querySelector('[data-record]').onclick = () => recordTake(mode);
    box.querySelector('[data-stop]').onclick = () => stopRequested?.();
  }
}
function meter(mode, chunk) {
  const db = powerDb(meanSquare(chunk));
  $(`meter-${mode}`).style.width = `${Math.max(0, Math.min(100, (db + 70) / 70 * 100))}%`;
}
function drawLevels(mode, samples) {
  const canvas = $(`graph-${mode}`), ctx = canvas.getContext('2d'), levels = frameLevels(samples, RATE, 50);
  canvas.hidden = false; ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#b5f1dd';
  const w = canvas.width / Math.max(1, levels.length);
  levels.forEach((db, i) => { const h = Math.max(0, Math.min(1, (db + 70) / 70)) * canvas.height; ctx.fillRect(i * w, canvas.height - h, Math.max(1, w - 1), h); });
}
function playback(mode, samples) {
  const url = URL.createObjectURL(new Blob([encodeWav(samples, RATE)], { type: 'audio/wav' }));
  const holder = $(`playback-${mode}`); holder.replaceChildren();
  const audio = document.createElement('audio'); audio.controls = true; audio.src = url;
  const link = document.createElement('a'); link.href = url; link.download = `audio-test-${mode}.wav`; link.textContent = 'Download WAV';
  holder.append(audio, link);
}
async function recordTake(mode) {
  if (busy) return;
  lock(true); setError('');
  const stopButton = document.querySelector(`[data-stop="${mode}"]`);
  setStatus(`Opening the microphone for ${MODES[mode].label}…`);
  let c;
  try { c = await openMode(mode); }
  catch (error) {
    results[mode].take = { error: error.message };
    setError(`${MODES[mode].label} could not start: ${error.message}`); setStatus('Nothing was recorded.'); lock(false); render(); return;
  }
  const noise = $('noiseClip').checked ? startNoise(Number($('noiseLevel').value)) : null;
  const pressure = watchPressure();
  stopButton.disabled = false;
  setStatus(`Recording ${MODES[mode].label}.`);
  try {
    const rec = await record(c, TAKE_SECONDS, {
      onChunk: chunk => meter(mode, chunk),
      onTime: t => {
        $(`cue-${mode}`).textContent = t < LEAD_IN ? `Stay silent… ${Math.ceil(LEAD_IN - t)}` : `Read the script now (${Math.ceil(TAKE_SECONDS - t)} s left, Stop when done)`;
        $('script').classList.toggle('reading', t >= LEAD_IN);
      },
    });
    const pressureState = pressure.stop(), stats = c.stats;
    noise?.stop(); closeCapture(c);
    const snr = speechToNoise(rec.out, RATE, LEAD_IN);
    // Noise in the same lead-in before processing (Ours always has it; Browser only with a parallel raw capture).
    const rawLeadInDb = rec.raw && rec.raw !== rec.out ? rmsDbfs(rec.raw, Math.round(0.25 * RATE), Math.round((LEAD_IN - 0.25) * RATE)) : null;
    const latency = mode === 'off' ? { ms: 0, baseline: true } : rec.raw ? measureLatency(rec.raw, rec.out, LEAD_IN) : null;
    results[mode].take = {
      out: rec.out, seconds: round(rec.out.length / RATE), requested: c.requested, settings: c.settings, rawSettings: c.rawSettings,
      prefs: c.prefs, noiseClipDb: noise?.levelDb ?? null, snr, rawLeadInDb, latency, pressure: pressureState, notes: c.notes,
      pipeline: c.pipeline ? { loadMs: c.pipeline.info.loadMs, stages: c.pipeline.info.stages.map(s => s.model), stats } : null,
    };
    $(`take-${mode}`).textContent = `${formatSettings(c.settings)}.${c.notes.length ? ` ${c.notes.join(' ')}` : ''}`;
    playback(mode, rec.out); drawLevels(mode, rec.out);
    setStatus(`${MODES[mode].label} recorded (${round(rec.out.length / RATE)} s).`);
  } catch (error) {
    pressure.stop(); noise?.stop(); closeCapture(c);
    setError(`Recording failed: ${error.message}`);
  } finally {
    stopButton.disabled = true; $(`cue-${mode}`).textContent = ''; $('script').classList.remove('reading'); $(`meter-${mode}`).style.width = '0';
    lock(false); render();
  }
}

// ---- 2. Echo test: a generated far-end clip through a local WebRTC loopback, played like a remote participant.
async function loopback() {
  const ctx = new AudioContext({ sampleRate: RATE }); await ctx.resume();
  const dest = ctx.createMediaStreamDestination();
  const a = new RTCPeerConnection(), b = new RTCPeerConnection();
  a.onicecandidate = e => { if (e.candidate) b.addIceCandidate(e.candidate).catch(() => {}); };
  b.onicecandidate = e => { if (e.candidate) a.addIceCandidate(e.candidate).catch(() => {}); };
  const remote = new Promise(resolve => { b.ontrack = e => resolve(e.track); });
  a.addTrack(dest.stream.getAudioTracks()[0], dest.stream);
  await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription);
  await b.setLocalDescription(await b.createAnswer()); await a.setRemoteDescription(b.localDescription);
  const track = await Promise.race([remote, new Promise((_, reject) => setTimeout(() => reject(Error('local WebRTC loopback did not connect')), 10000))]);
  const el = document.createElement('audio'); el.autoplay = true; el.srcObject = new MediaStream([track]); el.hidden = true; document.body.append(el);
  await el.play().catch(() => {});
  return {
    track, el,
    play(samples) {
      const buffer = ctx.createBuffer(1, samples.length, RATE); buffer.copyToChannel(samples, 0);
      const source = ctx.createBufferSource(); source.buffer = buffer; source.connect(dest); source.start();
    },
    close() { el.remove(); a.close(); b.close(); ctx.close().catch(() => {}); },
  };
}
async function echoTest() {
  if (busy) return;
  lock(true); setError('');
  const clip = speechLikeClip(RATE, ECHO_CLIP);
  let link;
  try { link = await loopback(); }
  catch (error) { setError(`Echo test could not start: ${error.message}`); lock(false); return; }
  for (const mode of ORDER) {
    $('echoStatus').textContent = `${MODES[mode].label}: stay silent…`;
    let c;
    try { c = await openMode(mode); } catch (error) { results[mode].echo = { error: error.message }; render(); continue; }
    let playout = null;
    if (c.pipeline && c.prefs.echo) {
      // Same routing as in a meeting: the far-end plays through Web Audio and feeds the echo canceller.
      playout = createPlayout(); playout.add('far-end', link.el, link.track);
      c.pipeline.connectReference(playout.route(c.pipeline.ctx));
    }
    let started = false;
    try {
      const rec = await record(c, ECHO_SILENCE + ECHO_CLIP + ECHO_TAIL, { onTime: t => { if (!started && t >= ECHO_SILENCE) { started = true; link.play(clip); } } });
      const quiet = [Math.round(0.25 * RATE), Math.round((ECHO_SILENCE - 0.1) * RATE)];
      const active = [Math.round((ECHO_SILENCE + 0.5) * RATE), Math.round((ECHO_SILENCE + ECHO_CLIP) * RATE)];
      const level = (x, [s, e]) => (x ? powerDb(meanSquare(x, s, e)) : null);
      results[mode].echo = { echoPath: rec.raw ? echoPresence(clip, rec.raw) : null,
        floorDb: level(rec.out, quiet), residualDb: level(rec.out, active),
        rawFloorDb: level(rec.raw, quiet), rawEchoDb: level(rec.raw, active), notes: c.notes, stats: c.stats, settings: c.settings,
      };
    } catch (error) { results[mode].echo = { error: error.message }; }
    finally { playout?.clear(); closeCapture(c); }
    render();
  }
  link.close();
  // Validity: in the Off run the microphone must contain the clip itself (correlated with it, not just any sound)
  // clearly above the room noise; otherwise there was no echo to remove (headphones, muted speakers, someone talking).
  const off = results.off.echo;
  const correlated = Boolean(off?.echoPath);
  const audible = correlated && off.rawEchoDb !== null && off.rawFloorDb !== null && off.rawEchoDb - off.rawFloorDb >= 10;
  for (const mode of ORDER) if (results[mode].echo && !results[mode].echo.error) results[mode].echo.valid = audible;
  $('echoStatus').textContent = audible ? `Echo test finished. The echo reached the microphone about ${round(off.echoPath.ms, 0)} ms after playback.`
    : !correlated ? 'Echo test finished, but in the Off run the microphone did not pick up the played clip (it did not correlate with it: headphones, muted speakers, or other sound such as speech?). The echo results are not valid.'
      : 'Echo test finished, but in the Off run the clip was less than 10 dB above the room noise (speakers too quiet?). The echo results are not valid.';
  lock(false); render();
}

// Does the microphone recording contain the far-end clip? GCC-PHAT between the clip and the recording.
function echoPresence(clip, recorded, startSeconds = ECHO_SILENCE) {
  const start = Math.round(startSeconds * RATE);
  const a = new Downsampler().process(clip), b = new Downsampler().process(recorded.subarray(start, start + clip.length + Math.round(0.5 * RATE)));
  const n = Math.min(a.length, b.length);
  const { lag, confidence } = estimateDelay(a.subarray(0, n), b.subarray(0, n), Math.round(0.5 * 16000));
  return confidence > 8 ? { ms: lag / 16, confidence: Math.round(confidence) } : null;
}

// ---- 2b. Double-talk test: the far end talks every other 1.5 s window while the tester reads the script.
function buildDoubleTalk() {
  for (const mode of ORDER) {
    const box = document.createElement('section'); box.className = 'take'; box.setAttribute('aria-label', `${MODES[mode].label} double-talk recording`);
    box.innerHTML = `<h3>${MODES[mode].label}</h3><div class="meter" aria-hidden="true"><span id="dtMeter-${mode}"></span></div><div id="dtPlayback-${mode}"></div>`;
    $('dtTakes').append(box);
  }
}
async function doubleTalkTest() {
  if (busy) return;
  lock(true); setError('');
  const p = DOUBLE_TALK, far = gateFarEnd(speechLikeClip(RATE, p.window * p.windows, 11), RATE, p), total = doubleTalkSeconds(p);
  let link;
  try { link = await loopback(); }
  catch (error) { setError(`Double-talk test could not start: ${error.message}`); lock(false); return; }
  try {
    for (const mode of ORDER) {
      $('dtStatus').textContent = `${MODES[mode].label}: opening the microphone…`;
      let c;
      try { c = await openMode(mode); } catch (error) { results[mode].doubletalk = { error: error.message }; render(); continue; }
      let playout = null;
      if (c.pipeline && c.prefs.echo) {
        // Same routing as in a meeting: the far end plays through Web Audio and feeds the echo canceller.
        playout = createPlayout(); playout.add('far-end', link.el, link.track);
        c.pipeline.connectReference(playout.route(c.pipeline.ctx));
      }
      let playedAt = null;
      $('dtStatus').textContent = `Recording ${MODES[mode].label}.`;
      try {
        const rec = await record(c, total, {
          onChunk: chunk => { $(`dtMeter-${mode}`).style.width = `${Math.max(0, Math.min(100, (powerDb(meanSquare(chunk)) + 70) / 70 * 100))}%`; },
          onTime: t => {
            if (playedAt === null && t >= p.start) { playedAt = t; link.play(far); }
            $('dtCue').textContent = t < p.lead ? `${MODES[mode].label}: stay silent… ${Math.ceil(p.lead - t)}`
              : `${MODES[mode].label}: read the script aloud and keep reading while the other voice talks over you (${Math.ceil(total - t)} s left; start again from the top if you finish)`;
            $('dtScript').classList.toggle('reading', t >= p.lead);
          },
        });
        results[mode].doubletalk = { out: rec.out, raw: rec.raw, playedAt, notes: c.notes, stats: c.stats, settings: c.settings };
        results[mode].dtRecognition = null;
        const holder = $(`dtPlayback-${mode}`); holder.replaceChildren(...wavPlayer(rec.out, `audio-test-doubletalk-${mode}.wav`));
      } catch (error) { results[mode].doubletalk = { error: error.message }; }
      finally { playout?.clear(); closeCapture(c); $('dtScript').classList.remove('reading'); $(`dtMeter-${mode}`).style.width = '0'; }
      render();
    }
  } finally { link.close(); $('dtCue').textContent = ''; }
  const valid = analyseDoubleTalk(far);
  $('dtStatus').textContent = valid ? 'Double-talk test finished. Listen to the three recordings below as well: the numbers do not tell you how natural your voice sounds.'
    : 'Double-talk test finished, but in the Off run the microphone did not pick up the other voice (headphones or muted speakers?). The double-talk results are not valid.';
  lock(false); render();
}
// Line the windows up with the recording: the far end reaches the microphone after the echo path delay (measured
// from the raw microphone, where there is one; else from the Off run or the echo test), and the processed output
// trails the raw microphone by the mode's own delay.
function analyseDoubleTalk(far) {
  const p = DOUBLE_TALK, off = results.off.doubletalk;
  const offEcho = off?.out && off.playedAt !== null ? echoPresence(far, off.out, off.playedAt) : null;
  const valid = Boolean(offEcho) || Boolean(results.off.echo?.valid);
  const fallbackMs = offEcho?.ms ?? results.off.echo?.echoPath?.ms ?? 150;
  for (const mode of ORDER) {
    const d = results[mode].doubletalk;
    if (!d?.out) continue;
    const separateRaw = d.raw && d.raw !== d.out;
    const own = mode === 'off' ? offEcho : separateRaw && d.playedAt !== null ? echoPresence(far, d.raw, d.playedAt) : null;
    d.echoDelayMs = own?.ms ?? fallbackMs;
    d.latencyMs = mode === 'off' ? 0 : (separateRaw ? measureLatency(d.raw, d.out, p.lead)?.ms : null) ?? results[mode].take?.latency?.ms ?? 0;
    const floorDb = powerDb(meanSquare(d.out, Math.round(0.25 * RATE), Math.round((p.lead - 0.1) * RATE)));
    d.levels = doubleTalkLevels(d.out, RATE, { playedAt: d.playedAt, shift: (d.echoDelayMs + d.latencyMs) / 1000, floorDb });
    d.valid = valid;
  }
  return valid;
}
function wavPlayer(samples, name) {
  const url = URL.createObjectURL(new Blob([encodeWav(samples, RATE)], { type: 'audio/wav' }));
  const audio = document.createElement('audio'); audio.controls = true; audio.src = url;
  const link = document.createElement('a'); link.href = url; link.download = name; link.textContent = 'Download WAV';
  return [audio, link];
}

// ---- 3. Recognition check through this computer's speech service, the recognizer live transcription uses.
// Every recording made so far: the A/B takes and the double-talk takes.
function recordings() {
  return ORDER.flatMap(mode => [
    { mode, out: results[mode].take?.out, key: 'recognition', label: MODES[mode].label },
    { mode, out: results[mode].doubletalk?.out, key: 'dtRecognition', label: `${MODES[mode].label} (double talk)` },
  ]).filter(r => r.out);
}
async function recognition() {
  if (busy) return;
  lock(true); setError('');
  try {
    const { speechService } = await fetch('/api/audio-test/status', { cache: 'no-store' }).then(r => (r.ok ? r.json() : {}));
    const speech = speechService && createLocalSpeech(speechService);
    const problem = speech ? speechProblem(await speech.status(), speechService, location.origin) : 'This server did not say where the local speech service is.';
    if (problem) {
      for (const r of recordings()) results[r.mode][r.key] = { error: 'the speech service on this computer is not ready' };
      $('werStatus').textContent = `Not measured: ${problem} Nothing was sent.`;
      return;
    }
    for (const { mode, out, key, label } of recordings()) {
      // Segment exactly like the meeting transcription worklet: 16 kHz averaging, then SpeechBuffer.
      const chunks = [], buffer = new SpeechBuffer(m => chunks.push(m.samples)), s16 = averageTo16k(out, RATE);
      for (let i = 0; i + 320 <= s16.length; i += 320) buffer.push(s16.subarray(i, i + 320));
      buffer.flush();
      const texts = [];
      for (let i = 0; i < chunks.length; i++) {
        $('werStatus').textContent = `${label}: recognizing segment ${i + 1} of ${chunks.length} on this computer…`;
        const text = await speech.transcribe(chunks[i], 'eng_Latn');
        if (text) texts.push(text);
      }
      const hypothesis = texts.join(' ');
      results[mode][key] = { segments: chunks.length, hypothesis, ...wordErrorRate(SCRIPT, hypothesis) };
      render();
    }
    $('werStatus').textContent = 'Recognition check finished.';
  } catch (error) { setError(`Recognition check failed: ${error.message}`); $('werStatus').textContent = ''; }
  finally { lock(false); render(); }
}

// ---- 4. Results table: measured values, or the reason there is none.
const na = reason => ({ na: reason });
function cell(mode, row) {
  const r = results[mode], take = r.take, echo = r.echo, rec = r.recognition;
  const noTake = take?.error ? na(`could not record: ${take.error}`) : na('not recorded yet');
  switch (row) {
    case 'settings': return take?.settings ? `${formatSettings(take.settings)}${take.notes?.length ? ` (${take.notes.join(' ')})` : ''}` : noTake;
    case 'speech': return !take?.out ? noTake : take.snr?.speechDb === undefined || take.snr.speechDb === null ? na('no speech detected above the lead-in noise') : `${round(take.snr.speechDb)} dBFS`;
    case 'snr': return !take?.out ? noTake : take.snr?.noiseDb < -100
      ? (take.rawLeadInDb !== null && take.rawLeadInDb > -90 && take.snr.speechDb !== undefined
        ? `more than ${round(take.snr.speechDb + 100)} dB: the lead-in noise (${round(take.rawLeadInDb)} dBFS before processing) was removed to below −100 dBFS`
        : na('the silent lead-in was digital silence (no room noise reached the page), so there is no noise level to compare with'))
      : take.snr?.snrDb === null || take.snr?.snrDb === undefined ? na('no speech detected above the lead-in noise') : `${round(take.snr.snrDb)} dB (noise ${round(take.snr.noiseDb)} dBFS${take.noiseClipDb !== null ? `, noise clip ${take.noiseClipDb} dBFS` : ', own room'})`;
    case 'echo': {
      if (!echo) return na('echo test not run');
      if (echo.error) return na(`could not run: ${echo.error}`);
      if (!echo.valid) return na('the Off run did not pick up the played clip clearly, so there was no measurable echo');
      const parts = [`residual ${round(echo.residualDb)} dBFS (room ${round(echo.floorDb)} dBFS)`];
      const offRaw = results.off.echo?.rawEchoDb;
      if (mode !== 'off' && offRaw !== null && offRaw !== undefined) parts.push(`${round(offRaw - echo.residualDb)} dB below the Off run`);
      if (mode !== 'off' && echo.rawEchoDb !== null) parts.push(`in-run ERLE ${round(echo.rawEchoDb - echo.residualDb)} dB`);
      else if (mode === 'browser') parts.push('in-run ERLE not measured (no parallel raw capture)');
      if (echo.residualDb - echo.floorDb < 3) parts.push('residual is at the room noise floor, so the true reduction may be larger');
      return parts.join('; ');
    }
    case 'wer': {
      if (!rec) return take?.out ? na('recognition check not run') : noTake;
      if (rec.error) return na(rec.error);
      return werText(rec);
    }
    case 'dt': {
      const d = r.doubletalk;
      if (!d) return na('double-talk test not run');
      if (d.error) return na(`could not run: ${d.error}`);
      if (!d.valid) return na('the Off run did not pick up the other voice, so there was no echo to cancel');
      if (d.levels?.error) return na(d.levels.error);
      const sign = v => `${v >= 0 ? '+' : '−'}${Math.abs(round(v))} dB`, change = d.levels.changeDb;
      if (mode === 'off') return `${sign(change)} while the other voice talks: the echo adding to your voice (your voice ${round(d.levels.aloneDb)} dBFS)`;
      const offChange = results.off.doubletalk?.levels?.changeDb;
      const verdict = change <= -3 ? 'your voice is turned down while the other voice talks' : change >= 3 ? 'echo comes through on top of your voice' : 'your voice is kept';
      return `${sign(change)} while the other voice talks: ${verdict}${offChange !== undefined ? ` (Off run: ${sign(offChange)})` : ''}`;
    }
    case 'dtWer': {
      const d = r.doubletalk, dr = r.dtRecognition;
      if (!d?.out) return na('double-talk test not run');
      if (!dr) return na('recognition check not run');
      if (dr.error) return na(dr.error);
      return werText(dr);
    }
    case 'cost': {
      if (mode === 'off') return 'none (no processing)';
      if (mode === 'browser') return na('not measurable from a web page: the browser processes audio inside its own audio service');
      const s = take?.pipeline?.stats?.engine || echo?.stats?.engine;
      if (!s) return take?.error ? noTake : na('record a take with Ours first');
      const parts = [];
      if (s.aec) parts.push(`DTLN-aec ${round(s.aec.mean, 2)} ms per ${s.aecBlockMs} ms block (p95 ${round(s.aec.p95, 2)}, max ${round(s.aec.max, 2)})`);
      if (s.ns) parts.push(`DeepFilterNet3 ${round(s.ns.mean, 2)} ms per ${s.nsHopMs} ms frame (p95 ${round(s.ns.p95, 2)}, max ${round(s.ns.max, 2)})`);
      if (!parts.length) parts.push('both stages switched off');
      return parts.join('; ');
    }
    case 'cpu': {
      const pressure = take?.pressure;
      const own = mode === 'ours' ? (take?.pipeline?.stats?.engine?.busyRatio ?? null) : null;
      const parts = [];
      if (own !== null) parts.push(`worker busy ${round(own * 100)}% of real time (≈ share of one core)`);
      if (pressure) parts.push(`system CPU pressure: ${pressure}`);
      return parts.length ? parts.join('; ') : na(!take?.out ? 'not recorded yet' : 'browser exposes no CPU readings');
    }
    case 'latency': {
      if (!take?.out) return noTake;
      if (take.latency?.baseline) return '0 ms (reference)';
      const parts = [];
      if (take.latency) parts.push(`${round(take.latency.ms)} ms vs the raw microphone (track to track, measured)`);
      else parts.push(mode === 'browser' && take.notes?.length ? 'not measured (no parallel raw capture)' : 'not measured (no clear speech to align)');
      const w = take.pipeline?.stats?.worklet, chain = take.pipeline?.stats?.engine?.chainDelay;
      if (w && chain) parts.push(`pipeline: ${round(chain.ms)} ms model + resampling, ${round(w.bufferedMs)} ms buffering`);
      if (w?.underruns) parts.push(`${w.underruns} underrun(s)`);
      if (w?.droppedMs) parts.push(`${round(w.droppedMs)} ms dropped (could not keep up)`);
      return take.latency || parts.length > 1 ? parts.join('; ') : na(parts[0]);
    }
  }
}
const werText = rec => `${round(rec.wer * 100)}% (${rec.substitutions} sub, ${rec.deletions} del, ${rec.insertions} ins of ${rec.referenceWords} words): “${rec.hypothesis}”`;
const ROWS = [['settings', 'Settings the browser reports'], ['speech', 'Speech level'], ['snr', 'Speech-to-noise estimate'], ['echo', 'Residual echo / echo reduction'], ['dt', 'Double talk: your voice level while the other voice talks'], ['wer', 'Word error rate'], ['dtWer', 'Word error rate during double talk'], ['cost', 'Processing time per frame'], ['cpu', 'CPU use'], ['latency', 'Added latency']];
function render() {
  const body = $('results'); body.replaceChildren();
  for (const [row, label] of ROWS) {
    const tr = document.createElement('tr'), th = document.createElement('th'); th.scope = 'row'; th.textContent = label; tr.append(th);
    for (const mode of ORDER) {
      const td = document.createElement('td'), value = cell(mode, row);
      if (value && typeof value === 'object') { td.className = 'na'; td.textContent = `Not measured: ${value.na}`; } else td.textContent = value;
      tr.append(td);
    }
    body.append(tr);
  }
  $('werRun').disabled = busy || !recordings().length;
}
$('exportResults').onclick = () => {
  const data = { createdAt: new Date().toISOString(), userAgent: navigator.userAgent, script: SCRIPT, results: Object.fromEntries(ORDER.map(mode => {
    const { take, echo, recognition: rec, doubletalk, dtRecognition } = results[mode];
    return [mode, { take: take ? { ...take, out: undefined } : null, echo, recognition: rec, doubletalk: doubletalk ? { ...doubletalk, out: undefined, raw: undefined } : null, dtRecognition, table: Object.fromEntries(ROWS.map(([row]) => [row, cell(mode, row)])) }];
  })) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = 'audio-test-results.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('echoRun').onclick = echoTest;
$('dtRun').onclick = doubleTalkTest;
$('werRun').onclick = recognition;
// Offline run of known audio through the same worker and models (used by scripts/audio-processing.mjs).
// mic/ref: Float32Array at 48 kHz. The pipeline's live input is a silent generated track.
// attenLimDb (optional): DeepFilterNet3's attenuation limit for this run.
async function offline({ mic, ref = null, echo = true, noise = false, attenLimDb }) {
  const ctx = new AudioContext({ sampleRate: RATE }), silent = ctx.createMediaStreamDestination();
  const pipeline = await createOursPipeline({ source: silent.stream.getAudioTracks()[0], echo, noise });
  try { return await pipeline.process(mic, ref, attenLimDb === undefined ? {} : { attenLimDb }); } finally { pipeline.dispose(); ctx.close().catch(() => {}); }
}
// One live capture of the microphone in a mode, as a 48 kHz 16-bit WAV in base64 (used by scripts/audio-bench.mjs,
// which feeds Chrome's fake microphone from a file so every mode hears exactly the same input).
// agc: false turns Browser's automatic gain control off, to measure its noise suppression on its own.
async function capture({ mode, seconds, echo = true, noise = true, agc = true }) {
  $('echoSwitch').checked = echo; $('noiseSwitch').checked = noise;
  const c = await openMode(mode, mode === 'browser' && !agc ? { autoGainControl: false } : {});
  try {
    const rec = await record(c, seconds), bytes = encodeWav(rec.out, RATE);
    let text = ''; for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { wav: btoa(text), settings: c.settings, notes: c.notes, stats: c.stats };
  } finally { closeCapture(c); }
}
buildTakes(); buildDoubleTalk(); render(); lock(false);
window.audioTest = { results, SCRIPT, offline, capture };
