import { randomUUID } from 'node:crypto';
import express from 'express';
import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import * as mediasoup from 'mediasoup';
import { createAuth } from './auth.js';
import { createRoomAccess } from './rooms.js';
import { createRoomRecording } from './recording.js';
import { createTranscription, createCallBudget, MAX_AUDIO_WAIT_MS } from './transcription.js';
import { createCorrector, DEFAULT_CORRECTION_MODEL } from './transcript-correction.js';
import { createTranscriber, DEFAULT_TRANSCRIBE_MODEL } from './transcript-audio.js';
import { createWhiteboard } from './whiteboard.js';
import { privateMessage } from './chat.js';
import { createAudioTest } from './audio-test.js';
// Who recognizes speech for live captions. gemini (the default when GEMINI_API_KEY is set): pages send their speech to this
// server, which passes it to Google Gemini; nobody installs anything. local: each participant's own computer (speech/service.py),
// and only text reaches this server. Participants are told which before they agree.
const engine = process.env.TRANSCRIPTION_ENGINE || (process.env.GEMINI_API_KEY ? 'gemini' : 'local');
if (!['gemini', 'local'].includes(engine)) throw Error('TRANSCRIPTION_ENGINE must be gemini or local');
const geminiApi = process.env.GEMINI_API_URL ? { api: process.env.GEMINI_API_URL } : {};
const transcribeModel = process.env.TRANSCRIPTION_MODEL || DEFAULT_TRANSCRIBE_MODEL;
const transcriber = engine === 'gemini' ? { model: transcribeModel, transcribe: createTranscriber({ apiKey: process.env.GEMINI_API_KEY, model: transcribeModel, ...geminiApi }) } : null;
// Calls a minute for the whole server, also a spending cap; someone talking non-stop uses about 20. 0 means no limit.
const transcribeBudget = createCallBudget(Number(process.env.TRANSCRIPTION_RPM ?? 60), Date.now, MAX_AUDIO_WAIT_MS);
// The local speech service pages use with TRANSCRIPTION_ENGINE=local, and the audio test page always. Override for tests or a
// non-default port.
const speechService = new URL(process.env.LOCAL_SPEECH_URL || 'http://127.0.0.1:8765').origin;
// With local recognition, the text is corrected by Gemini when GEMINI_API_KEY is set (CAPTION_CORRECTION=off turns it off).
// Participants are told before they agree to transcription. GEMINI_API_URL is for tests only.
const correctionModel = process.env.CAPTION_CORRECTION_MODEL || DEFAULT_CORRECTION_MODEL;
const corrector = engine === 'local' && process.env.GEMINI_API_KEY && process.env.CAPTION_CORRECTION !== 'off' ? { model: correctionModel,
  // Captions wait for their correction, so a slow answer is given up after 4 s (answered pieces took 0.5-1.9 s).
  correct: createCorrector({ apiKey: process.env.GEMINI_API_KEY, model: correctionModel, timeoutMs: 4000, ...geminiApi }) } : null;
// Gemini's free tier allows few calls a minute per model; set CAPTION_CORRECTION_RPM=0 on a paid key for no limit.
const correctionBudget = createCallBudget(Number(process.env.CAPTION_CORRECTION_RPM ?? 15));
console.log(transcriber ? `Speech is transcribed by Google Gemini (${transcribeModel}).` : corrector ? `Speech is recognized on participants' computers. Captions are corrected with ${correctionModel}.` : 'Speech is recognized on participants\' computers. Caption correction is off (set GEMINI_API_KEY to turn it on).');

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const mediaIp = process.env.MEDIA_IP || '127.0.0.1';
const announcedAddress = process.env.ANNOUNCED_ADDRESS || (mediaIp === '0.0.0.0' ? '127.0.0.1' : undefined);
if (Boolean(process.env.TLS_CERT) !== Boolean(process.env.TLS_KEY)) throw Error('Set both TLS_CERT and TLS_KEY');
const tls = process.env.TLS_CERT ? { cert: readFileSync(process.env.TLS_CERT), key: readFileSync(process.env.TLS_KEY) } : null;
const worker = await mediasoup.createWorker({ logLevel: 'warn' });
worker.on('died', () => process.exit(1));
const webRtcServer = await worker.createWebRtcServer({ listenInfos: [
  { protocol: 'udp', ip: mediaIp, announcedAddress, port: Number(process.env.MEDIA_PORT || 40000) },
  { protocol: 'tcp', ip: mediaIp, announcedAddress, port: Number(process.env.MEDIA_PORT || 40000) }
] });
const mediaCodecs = [
  { kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2 },
  { kind: 'video', mimeType: 'video/H264', clockRate: 90000, parameters: {
    'packetization-mode': 1, 'profile-level-id': '42e01f', 'level-asymmetry-allowed': 1
  } },
  { kind: 'video', mimeType: 'video/VP9', clockRate: 90000, parameters: { 'profile-id': 0 } }
];
const rooms = new Map();
const creating = new Map();
async function getRoom(id) {
  if (rooms.has(id)) return rooms.get(id);
  if (!creating.has(id)) creating.set(id, (async () => {
    const room = { router: await worker.createRouter({ mediaCodecs }), peers: new Set(), activeSpeaker: null, board: { strokes: [], index: new Map(), points: 0, frozen: new Map() } };
    room.whiteboard = createWhiteboard();
    room.recording = createRoomRecording({ peers: room.peers, publish: data => broadcast(room, null, 'recordingState', data) });
    room.transcription = createTranscription({ peers: room.peers, corrector, budget: correctionBudget, transcriber, audioBudget: transcribeBudget, publish: (event, data) => broadcast(room, null, event, data) });
    room.audioLevels = await room.router.createAudioLevelObserver({ maxEntries: 1, threshold: -65, interval: 300 });
    room.audioLevels.on('volumes', volumes => {
      const producer = volumes[0]?.producer;
      if (!producer || producer.closed || producer.paused) return;
      setActiveSpeaker(room, producer.appData.peerId);
    });
    room.audioLevels.on('silence', () => setActiveSpeaker(room, null));
    rooms.set(id, room);
    return room;
  })());
  try { return await creating.get(id); } finally { creating.delete(id); }
}
const app = express();
let wss;
const auth = createAuth({ secureCookies: Boolean(tls), onRevoke(hash) {
  for (const ws of wss?.clients || []) if (ws.sessionHash === hash) ws.close(1008, 'Session ended');
} });
app.disable('x-powered-by');
app.use((_req, res, next) => { res.set('Referrer-Policy', 'no-referrer'); res.set('X-Content-Type-Options', 'nosniff'); next(); });
app.use(auth.router);
const roomAccess = createRoomAccess({ auth, onChange(data) {
  const room = rooms.get(data.id);
  if (!room) return;
  broadcast(room, null, data.ended ? 'roomEnded' : 'roomSettings', { id: data.id, locked: data.locked, ended: data.ended });
  if (data.ended) for (const peer of room.peers) peer.ws.close(4000, 'Room ended');
} });
app.use(roomAccess.router);
app.get(['/auth', '/auth.html'], (_req, res) => res.set({ 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" }).sendFile(fileURLToPath(new URL('./public/auth.html', import.meta.url))));
app.get(['/', '/index.html', '/home'], auth.requireSession, (req, res) => {
  // Preserve existing invitation URLs while making the root the actual homepage.
  if (req.query.room) return res.redirect(`/meeting${req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : ''}`);
  res.set('Cache-Control', 'no-store').sendFile(fileURLToPath(new URL('./public/home.html', import.meta.url)));
});
app.get('/meeting', auth.requireSession, (_req, res) => res.set('Cache-Control', 'no-store').sendFile(fileURLToPath(new URL('./public/index.html', import.meta.url))));
// One speech segment of a participant who agreed to transcription (mono 16 kHz 16-bit WAV, up to 10 s): { text }. Over HTTP
// because a connection's WebSocket messages are handled one at a time, and waiting for Gemini would hold up mute and chat.
app.post('/api/transcribe', (req, res, next) => {
  const session = auth.getSession(req);
  if (!session) return res.status(401).json({ error: 'Please log in or continue as guest.' });
  if (!auth.sameOrigin(req)) return res.status(403).json({ error: 'Please use the meeting website.' });
  req.peer = [...rooms.values()].flatMap(room => [...room.peers]).find(p => p.id === req.headers['x-meeting-peer'] && p.ws.sessionHash === session.hash);
  if (!req.peer) return res.status(403).json({ error: 'Join the meeting first.' });
  next();
}, express.raw({ type: 'audio/wav', limit: 44 + 10 * 32000 }), async (req, res) => {
  const wav = req.body;
  if (!Buffer.isBuffer(wav) || wav.length < 44 + 3200 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.readUInt16LE(22) !== 1 || wav.readUInt32LE(24) !== 16000 || wav.readUInt16LE(34) !== 16) return res.status(400).json({ error: 'Expected mono 16 kHz 16-bit WAV' });
  // The page gives up (withdrawn consent, left the call): stop the call to Gemini too.
  const gone = new AbortController();
  res.on('close', () => { if (!res.writableEnded) gone.abort(); });
  try {
    res.set('Cache-Control', 'no-store').json(await req.peer.room.transcription.audio(req.peer, { id: req.headers['x-speech-session'], language: req.headers['x-speech-language'],
      continues: req.headers['x-speech-continues'] === '1', signal: gone.signal }, wav));
  } catch (error) { if (!gone.signal.aborted) res.status(/consent/.test(error.message) ? 403 : 502).json({ error: error.message }); }
});
app.use(createAudioTest({ auth, speechService }));
app.use(express.static('public', { index: false }));
app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size }));
const server = tls ? createHttpsServer(tls, app) : createServer(app);
// 1 MiB so a paused screen's still image (a JPEG data URL, capped below) fits in one message.
wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const session = auth.getSession(req);
  if (!auth.sameOrigin(req) || !session) {
    socket.end(`HTTP/1.1 ${session ? '403 Forbidden' : '401 Unauthorized'}\r\nConnection: close\r\n\r\n`); return;
  }
  req.session = session;
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});
function emit(peer, event, data) {
  if (peer.ws.readyState === WebSocket.OPEN) peer.ws.send(JSON.stringify({ event, data }));
}
function broadcast(room, except, event, data) {
  for (const peer of room.peers) if (peer !== except) emit(peer, event, data);
}
function setActiveSpeaker(room, peerId) {
  if (room.activeSpeaker === peerId) return;
  room.activeSpeaker = peerId;
  broadcast(room, null, 'activeSpeaker', { peerId });
}
function owned(map, id) {
  const item = map.get(id);
  if (!item || item.closed) throw Error('Object unavailable or not owned by this connection');
  return item;
}
function participant(peer) {
  return { peerId: peer.id, username: peer.username, kind: peer.identity.kind, role: peer.role, micMuted: peer.micMuted, handRaised: peer.handRaised };
}
function sharing(room, target) {
  return typeof target === 'string' && [...room.peers].some(p => p.id === target && [...p.producers.values()].some(pr => pr.appData.source === 'screen'));
}
function dropStroke(board, stroke) {
  board.strokes.splice(board.strokes.indexOf(stroke), 1); board.index.delete(stroke.key); board.points -= stroke.pts.length;
}
function clearStrokes(room, target) {
  for (const stroke of room.board.strokes.filter(s => s.target === target)) dropStroke(room.board, stroke);
}
// Share stopped or sharer left: drop the drawings AND the pause.
function clearTarget(room, target) {
  room.board.frozen.delete(target);
  clearStrokes(room, target);
}
const STILL = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/]+=*$/;
async function action(peer, method, data) {
  if (method === 'join') {
    if (peer.room || !/^[a-zA-Z0-9_-]{1,48}$/.test(data.room)) throw Error('Invalid room');
    const access = roomAccess.authorize(peer.identity, data.room, data.invitation);
    // Identity comes from the authenticated/guest session, never a client-supplied label.
    peer.username = peer.identity.name;
    const room = await getRoom(data.room);
    try { roomAccess.authorize(peer.identity, data.room, data.invitation); }
    catch (error) { if (!room.peers.size) { room.router.close(); rooms.delete(data.room); } throw error; }
    peer.role = access.role; peer.room = room;
    peer.roomId = data.room;
    room.recording.beforeJoin();
    room.transcription.beforeJoin();
    peer.room.peers.add(peer);
    peer.visitId = roomAccess.joined(peer.identity, data.room);
    room.recording.membershipChanged();
    room.transcription.membershipChanged();
    broadcast(peer.room, peer, 'participant', participant(peer));
    return { whiteboard: room.whiteboard.snapshot(), transcription: room.transcription.snapshot(), speechService, transcriber: transcriber && { model: transcribeModel }, room: access, recording: room.recording.snapshot(), activeSpeaker: peer.room.activeSpeaker, routerRtpCapabilities: peer.room.router.rtpCapabilities, peerId: peer.id, username: peer.username, participants: [...peer.room.peers].map(participant), board: peer.room.board.strokes, frozen: [...peer.room.board.frozen].map(([target, image]) => ({ target, image })) };
  }
  const room = peer.room;
  if (!room) throw Error('Join first');
  switch (method) {
    case 'whiteboardAdd':
    case 'whiteboardUndo':
    case 'whiteboardShow':
    case 'whiteboardClear': {
      const now = Date.now();
      if (!peer.boardWindow || now - peer.boardWindow > 1000) { peer.boardWindow = now; peer.boardCount = 0; }
      if (++peer.boardCount > 20) throw Error('Please slow down whiteboard changes');
      const operation = method === 'whiteboardAdd' ? 'add' : method === 'whiteboardUndo' ? 'undo' : method === 'whiteboardShow' ? 'show' : 'clear';
      const result = room.whiteboard[operation](peer, data);
      broadcast(room, null, method, result); return {};
    }
    case 'transcriptionRequest': return room.transcription.request(peer);
    case 'transcriptionConsent': return room.transcription.consent(peer, data.id, data.allow);
    case 'transcriptionStop': return room.transcription.stop(peer, data.id);
    case 'transcriptionText': return room.transcription.text(peer, data);
    case 'transcriptionFlushed': return room.transcription.flushed(peer, data.id);
    case 'transcriptionFailed': return room.transcription.failed(peer, data.id);
    case 'recordingRequest': return room.recording.request(peer);
    case 'recordingConsent': return room.recording.consent(peer, data.id, data.allow);
    case 'recordingStop': return room.recording.stop(peer, data.id);
    case 'recordingFailed': return room.recording.failed(peer, data.id);
    case 'transport': {
      if (peer.transports.size >= 2 || !['send', 'recv'].includes(data.direction)) throw Error('Invalid transport');
      const transport = await room.router.createWebRtcTransport({ webRtcServer, appData: { direction: data.direction } });
      peer.transports.set(transport.id, transport);
      return { id: transport.id, iceParameters: transport.iceParameters, iceCandidates: transport.iceCandidates, dtlsParameters: transport.dtlsParameters };
    }
    case 'connect':
      await owned(peer.transports, data.id).connect({ dtlsParameters: data.dtlsParameters }); return {};
    case 'produce': {
      const transport = owned(peer.transports, data.transportId);
      if (transport.appData.direction !== 'send' || peer.producers.size >= 4) throw Error('Invalid producer');
      const source = data.source || (data.kind === 'audio' ? 'microphone' : 'camera');
      if (!['microphone','camera','screen','screenAudio'].includes(source) || (['microphone','screenAudio'].includes(source) ? data.kind !== 'audio' : data.kind !== 'video') || [...peer.producers.values()].some(p => p.appData.source === source)) throw Error('Invalid media source');
      if (source === 'screenAudio' && ![...peer.producers.values()].some(p => p.appData.source === 'screen')) throw Error('Share a screen before publishing its sound');
      if (data.paused !== undefined && typeof data.paused !== 'boolean') throw Error('Invalid initial pause state');
      const producer = await transport.produce({ kind: data.kind, rtpParameters: data.rtpParameters, paused: data.paused === true, appData: { source, peerId: peer.id, username: peer.username } });
      peer.producers.set(producer.id, producer);
      if (source === 'microphone') { peer.micMuted = producer.paused; broadcast(room, null, 'participant', participant(peer)); }
      if (source === 'microphone') await room.audioLevels.addProducer({ producerId: producer.id });
      broadcast(room, peer, 'producer', { producerId: producer.id });
      return { id: producer.id };
    }
    case 'closeProducer': {
      const producer = owned(peer.producers, data.id);
      if (producer.appData.source === 'screen') {
        const sound = [...peer.producers.values()].find(p => p.appData.source === 'screenAudio');
        if (sound) { sound.close(); peer.producers.delete(sound.id); }
      }
      producer.close(); peer.producers.delete(producer.id);
      if (producer.appData.source === 'microphone' && room.activeSpeaker === peer.id) setActiveSpeaker(room, null);
      if (producer.appData.source === 'screen') { clearTarget(room, peer.id); broadcast(room, null, 'wbClear', { target: peer.id, silent: true }); }
      return {};
    }
    case 'list':
      return [...room.peers].filter(p => p !== peer).flatMap(p => [...p.producers.keys()]);
    case 'consume': {
      const producer = [...room.peers].filter(p => p !== peer).flatMap(p => [...p.producers.values()]).find(p => p.id === data.producerId);
      if (!producer || !room.router.canConsume({ producerId: producer.id, rtpCapabilities: data.rtpCapabilities })) throw Error('Cannot consume');
      const transport = owned(peer.transports, data.transportId);
      if (transport.appData.direction !== 'recv' || peer.consumers.size >= 48) throw Error('Invalid consumer');
      const consumer = await transport.consume({ producerId: producer.id, rtpCapabilities: data.rtpCapabilities, paused: true });
      peer.consumers.set(consumer.id, consumer);
      consumer.on('producerpause', () => emit(peer, 'consumerPaused', { id: consumer.id, paused: true }));
      consumer.on('producerresume', () => emit(peer, 'consumerPaused', { id: consumer.id, paused: false }));
      consumer.on('producerclose', () => { peer.consumers.delete(consumer.id); emit(peer, 'consumerClosed', { id: consumer.id }); });
      return { id: consumer.id, producerId: producer.id, kind: consumer.kind, rtpParameters: consumer.rtpParameters, appData: producer.appData };
    }
    case 'resume': {
      const consumer = owned(peer.consumers, data.id);
      await consumer.resume(); return { producerPaused: consumer.producerPaused };
    }
    case 'pauseProducer': {
      const producer = owned(peer.producers, data.id);
      if (typeof data.paused !== 'boolean') throw Error('Invalid pause state');
      await (data.paused ? producer.pause() : producer.resume());
      if (producer.appData.source === 'microphone') {
        if (data.paused && room.activeSpeaker === peer.id) setActiveSpeaker(room, null);
        peer.micMuted = data.paused; broadcast(room, null, 'participant', participant(peer));
      }
      return {};
    }
    case 'hand': {
      if (typeof data.raised !== 'boolean') throw Error('Invalid hand state');
      peer.handRaised = data.raised;
      broadcast(room, null, 'participant', participant(peer)); return {};
    }
    case 'reaction': {
      if (!['thumbs-up', 'heart', 'laugh'].includes(data.reaction)) throw Error('Invalid reaction');
      if (Date.now() - peer.lastReaction < 800) throw Error('Please wait before reacting again');
      peer.lastReaction = Date.now();
      broadcast(room, null, 'reaction', { ...participant(peer), reaction: data.reaction }); return {};
    }
    case 'chat': {
      if (typeof data.text !== 'string' || data.text.length > 1000) throw Error('Invalid message');
      broadcast(room, null, 'chat', { text: data.text, username: peer.username, peerId: peer.id, at: new Date().toISOString() }); return {};
    }
    case 'privateChat': {
      // Delivered only to the sender (echo) and the recipient; never broadcast or stored.
      const { recipient, payload } = privateMessage(room, peer, data);
      emit(recipient, 'privateChat', payload); emit(peer, 'privateChat', payload); return {};
    }
    case 'stats': {
      const transports = [];
      for (const t of peer.transports.values()) transports.push({ id: t.id, direction: t.appData.direction, reports: await t.getStats() });
      return { timestamp: new Date().toISOString(), nodeMemory: process.memoryUsage(), nodeCpu: process.cpuUsage(), worker: await worker.getResourceUsage(), peers: room.peers.size, transports };
    }
    case 'wbSegment': {
      const now = Date.now();
      if (now - peer.wbWindow > 1000) { peer.wbWindow = now; peer.wbCount = 0; }
      if (++peer.wbCount > 60) throw Error('Whiteboard rate limit');
      const { id, color, size, pts, target } = data;
      if (!sharing(room, target)) throw Error('That screen is not being shared');
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(id) || !/^#[0-9a-fA-F]{6}$/.test(color) || !(size >= 1 && size <= 40)) throw Error('Invalid stroke');
      if (!Array.isArray(pts) || !pts.length || pts.length > 200 || !pts.every(p => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && n >= 0 && n <= 1))) throw Error('Invalid points');
      const board = room.board, key = `${peer.id}:${id}`;
      let stroke = board.index.get(key);
      if (!stroke) {
        stroke = { key, target, color, size, pts: [] };
        board.index.set(key, stroke); board.strokes.push(stroke);
      }
      stroke.pts.push(...pts); board.points += pts.length;
      while (board.points > 50000 && board.strokes.length > 1) dropStroke(board, board.strokes[0]);
      broadcast(room, peer, 'wbSegment', { key, target, color: stroke.color, size: stroke.size, pts }); return {};
    }
    case 'wbFreeze': {
      // Only the sharer can pause their own screen. The still is the exact frame they paused on, so viewers
      // (and anyone who joins later) all see the same picture under the live drawings.
      if (data.target !== peer.id || !sharing(room, data.target) || typeof data.frozen !== 'boolean') throw Error('Invalid freeze request');
      const image = data.frozen && typeof data.image === 'string' && data.image.length <= 900000 && STILL.test(data.image) ? data.image : null;
      data.frozen ? room.board.frozen.set(data.target, image) : room.board.frozen.delete(data.target);
      broadcast(room, peer, 'wbFreeze', { target: data.target, frozen: data.frozen, image, username: peer.username }); return {};
    }
    case 'wbClear': {
      // Clears drawings only; a paused screen stays paused.
      if (!sharing(room, data.target)) throw Error('That screen is not being shared');
      clearStrokes(room, data.target);
      broadcast(room, peer, 'wbClear', { target: data.target, username: peer.username }); return {};
    }
    case 'wbUndo': {
      if (!sharing(room, data.target)) throw Error('That screen is not being shared');
      const stroke = room.board.strokes.findLast(s => s.target === data.target && s.key.startsWith(`${peer.id}:`));
      if (!stroke) return { key: null };
      dropStroke(room.board, stroke);
      broadcast(room, peer, 'wbRemove', { target: data.target, key: stroke.key }); return { key: stroke.key };
    }
    default: throw Error('Unknown method');
  }
}
wss.on('connection', (ws, req) => {
  ws.sessionHash = req.session.hash;
  const expiry = setTimeout(() => ws.close(1008, 'Session expired'), Math.max(1, req.session.expiresAt - Date.now()));
  expiry.unref();
  const peer = { id: randomUUID(), identity: req.session.identity, micMuted: false, handRaised: false, lastReaction: 0, wbWindow: 0, wbCount: 0, ws, room: null, transports: new Map(), producers: new Map(), consumers: new Map() };
  let queue = Promise.resolve();
  ws.on('message', raw => {
    queue = queue.then(async () => {
      let request;
      try {
        if (ws.readyState !== WebSocket.OPEN) return;
        if (!auth.getSession(req)) { ws.close(1008, 'Session ended'); return; }
        request = JSON.parse(raw.toString());
        const result = await action(peer, request.method, request.data || {});
        if (request.id !== undefined && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ id: request.id, result }));
      } catch (error) {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ id: request?.id, error: error.message }));
      }
    });
  });
  ws.on('close', () => {
    clearTimeout(expiry);
    queue.finally(() => {
      roomAccess.left(peer.visitId);
      for (const t of peer.transports.values()) t.close();
      const room = peer.room;
      if (room) {
        if (room.activeSpeaker === peer.id) setActiveSpeaker(room, null);
        room.peers.delete(peer); room.recording.memberLeft(peer.id); room.transcription.memberLeft(peer.id); clearTarget(room, peer.id);
        broadcast(room, null, 'participantLeft', { peerId: peer.id });
        if (!room.peers.size) { room.recording.dispose(); room.transcription.dispose(); room.router.close(); rooms.delete(peer.roomId); }
      }
    });
  });
});
server.listen(port, host, () => { console.log(`Streaming lab: ${tls ? 'https' : 'http'}://${host}:${port}`); startScreenPen(); });
// Screen pen (overlay/): on the Mac/PC you present from, start the draw-over-any-app helper together with the
// server, so there is nothing extra to run. Skipped on Linux servers; SCREEN_PEN=0 turns it off.
let screenPen = null;
function startScreenPen() {
  if (!['darwin', 'win32'].includes(process.platform) || process.env.SCREEN_PEN === '0') return;
  const dir = fileURLToPath(new URL('./overlay/', import.meta.url)), cli = `${dir}node_modules/electron/cli.js`;
  // electron's cli.js forwards SIGINT/SIGTERM to the app, so stopping the server stops the pen too.
  const run = () => { screenPen = spawn(process.execPath, [cli, '.'], { cwd: dir, stdio: 'inherit' }); screenPen.on('exit', () => { screenPen = null; }); };
  if (existsSync(cli)) return run();
  console.log('[screen pen] Installing (first run only)...');
  spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' })
    .on('exit', code => code ? console.log('[screen pen] Install failed; drawing over other apps is unavailable.') : run());
}
function stop() { screenPen?.kill(); for (const client of wss.clients) client.terminate(); worker.close(); server.close(); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
