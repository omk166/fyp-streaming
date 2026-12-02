"""Keeps other people's voices out of this computer's captions.

The microphone also picks up people talking nearby. Each window's speech (Silero VAD regions) is cut into pieces of
about 1.5 s, and each piece gets a voice fingerprint: a speaker embedding from ECAPA-TDNN (SpeechBrain's
spkrec-ecapa-voxceleb, 192 values, about 15 ms per piece on a CPU). Pieces with the same voice are grouped as they
arrive. The person at this computer is the voice that reaches the microphone loudest and clearest: someone further
away is quieter, and the room's echo fills the dips between their syllables. Each group is scored by its typical level
plus its typical dip depth (both in dB); the first group with MIN_SECONDS of speech becomes this person's voice, and
another group takes over only with a clearly better score (TAKEOVER_DB). Until a voice is chosen everything is kept.

Afterwards a piece unlike that voice is silenced before recognition, unless it is clearly louder than that voice
usually is (then it is most likely the person at the microphone, whose group will take over). When anything is
silenced, so is the window's other non-speech audio, apart from a margin around the speech that is kept: quiet
leftovers of someone else's words are otherwise heard as words. A window with no speech left is not recognized, and
neither is one left with only a sliver of this person's speech at its edge: alone, the model invents a sentence from
it or repeats itself, and the overlapping neighbour window has the same speech.

Fingerprints stay in this process's memory, are never written or sent anywhere, and are cleared when a new
transcription starts (the page sends each transcription's id). Tests: test_speaker.py; measurements: voice_mix.py.
"""
import numpy as np

SAMPLE_RATE = 16000
PIECE = int(1.5 * SAMPLE_RATE)      # longest piece judged on its own
MIN_PIECE = int(0.8 * SAMPLE_RATE)  # a shorter piece is fingerprinted with the audio around it
JOIN_GAP = int(0.3 * SAMPLE_RATE)   # speech regions closer than this are treated as one
MARGIN = int(0.2 * SAMPLE_RATE)     # audio kept around this person's speech when other audio is silenced
EDGE = SAMPLE_RATE                  # when speech runs on, the page repeats a window's last second in the next window
MIN_KEPT = int(1.5 * SAMPLE_RATE)   # less of this person's speech than this, at a window's edge, is left to the neighbour
FADE = 160                          # 10 ms ramps where audio is silenced, so the cut makes no click
BLOCK = 320                         # 20 ms


def levels(samples):
    """(level, dips) of a piece in dB: the 90th percentile of its 20 ms block levels in dBFS, and how far its quiet
    moments (15th percentile) fall below that. Close speech dips deeply between syllables; distant speech in a room
    is smoothed by echo."""
    n = len(samples) // BLOCK
    if not n:
        return -120.0, 0.0
    blocks = np.asarray(samples[:n * BLOCK], dtype=np.float64).reshape(n, BLOCK)
    db = 10 * np.log10((blocks ** 2).mean(axis=1) + 1e-12)
    high, low = np.percentile(db, [90, 15], method='lower')
    return float(high), float(high - low)


def pieces(regions, length):
    """[start, end) sample ranges to judge: VAD regions, joined across short gaps, then split into equal parts of at most PIECE."""
    joined = []
    for region in regions:
        start, end = max(0, int(region['start'])), min(length, int(region['end']))
        if end <= start:
            continue
        if joined and start - joined[-1][1] < JOIN_GAP:
            joined[-1][1] = max(joined[-1][1], end)
        else:
            joined.append([start, end])
    result = []
    for start, end in joined:
        parts = -(-(end - start) // PIECE)
        edges = np.linspace(start, end, parts + 1).round().astype(int)
        result.extend(zip(edges[:-1].tolist(), edges[1:].tolist()))
    return result


def context(start, end, length):
    """The audio to fingerprint for a piece: the piece itself, or MIN_PIECE around it when it is shorter."""
    if end - start >= MIN_PIECE:
        return start, end
    if length <= MIN_PIECE:
        return 0, length
    a = max(0, min((start + end) // 2 - MIN_PIECE // 2, length - MIN_PIECE))
    return a, a + MIN_PIECE


def unit(v):
    return v / (np.linalg.norm(v) or 1)


class Voices:
    """The voices heard in one transcription, grouped by fingerprint, and which one is the person at this computer.

    same: cosine similarity for a piece to join a group. keep: similarity to this person's voice for a piece to be kept.
    On synthetic voices (voice_mix.py) the same voice scored 0.46-0.74 against its group and other voices at most 0.29;
    keep is a little below the best value there (0.28) because real voices vary more than synthetic ones."""

    def __init__(self, same=0.40, keep=0.25, min_seconds=4.0, takeover_db=3.0, max_groups=8, max_levels=60):
        self.same, self.keep, self.min_seconds, self.takeover_db = same, keep, min_seconds, takeover_db
        self.max_groups, self.max_levels = max_groups, max_levels
        self.groups, self.current = [], None

    @staticmethod
    def score(group):
        return float(np.median(group['levels']) + np.median(group['dips']))

    def owner(self):
        """The voice taken to be this person's, or None while still learning."""
        return self.current

    def choose(self):
        ready = [g for g in self.groups if g['seconds'] >= self.min_seconds and g is not self.current]
        best = max(ready, key=self.score, default=None)
        if best is not None and (self.current is None or self.score(best) >= self.score(self.current) + self.takeover_db):
            self.current = best

    def judge(self, embedding, level, seconds, dips=0.0):
        """(keep, similarity to this person's voice or None) for one piece, which is then added to its group."""
        e = unit(np.asarray(embedding, dtype=np.float64).reshape(-1))
        owner = self.current
        if owner is None:
            keep, similarity = True, None
        else:
            similarity = float(e @ unit(owner['sum']))
            keep = similarity >= self.keep or level >= np.median(owner['levels']) + self.takeover_db
        self.learn(e, level, dips, seconds)
        self.choose()
        return keep, similarity

    def learn(self, e, level, dips, seconds):
        best = max(self.groups, key=lambda g: e @ unit(g['sum']), default=None)
        if best is None or e @ unit(best['sum']) < self.same:
            best = {'sum': np.zeros_like(e), 'seconds': 0.0, 'levels': [], 'dips': []}
            self.groups.append(best)
        best['sum'] = best['sum'] + seconds * e
        best['seconds'] += seconds
        best['levels'] = (best['levels'] + [level])[-self.max_levels:]
        best['dips'] = (best['dips'] + [dips])[-self.max_levels:]
        if len(self.groups) > self.max_groups:
            smallest = min((g for g in self.groups if g is not self.current and g is not best), key=lambda g: g['seconds'])
            self.groups = [g for g in self.groups if g is not smallest]  # by identity: groups hold arrays


class SpeakerFilter:
    """Silences the speech of anyone but the person at this computer. embed(samples) returns a speaker embedding."""

    def __init__(self, embed, **options):
        self.embed, self.options = embed, options
        self.session, self.voices = None, Voices(**options)
        self.decisions = []  # (start, end, kept, similarity) for the pieces of the last window, for voice_mix.py

    def apply(self, samples, regions, session=None):
        """(samples to recognize, or None when no speech is left; seconds of other voices silenced)."""
        if session != self.session:
            self.session, self.voices = session, Voices(**self.options)
        length = len(samples)
        self.decisions = []
        for start, end in pieces(regions, length):
            a, b = context(start, end, length)
            level, dips = levels(samples[start:end])
            keep, similarity = self.voices.judge(self.embed(samples[a:b]), level, (end - start) / SAMPLE_RATE, dips)
            self.decisions.append((start, end, keep, similarity))
        dropped = sum(end - start for start, end, keep, _ in self.decisions if not keep) / SAMPLE_RATE
        kept = [(start, end) for start, end, keep, _ in self.decisions if keep]
        if not kept:
            return None, dropped
        if dropped and sum(end - start for start, end in kept) < MIN_KEPT and \
                any(start < EDGE or end > length - EDGE for start, end in kept):
            return None, dropped
        if not dropped:
            return samples, 0.0
        # Only this person's speech, with a margin, is left.
        mask = np.zeros(length)
        for start, end, keep, _ in self.decisions:
            if keep:
                mask[max(0, start - MARGIN):end + MARGIN] = 1
        for start, end, keep, _ in self.decisions:
            if not keep:
                mask[start:end] = 0
        # Ramps only where audio is silenced, not at the window's own edges.
        mask = np.convolve(np.pad(mask, FADE // 2, mode='edge'), np.ones(FADE) / FADE, mode='valid')[:length]
        return (samples * mask).astype(np.float32), dropped


def load_embedder(device='cpu'):
    """ECAPA-TDNN from SpeechBrain (an 80 MB download on first use, kept in the Hugging Face cache)."""
    import os
    import warnings

    import torch
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')  # torchaudio 2.8 deprecation notices from SpeechBrain's imports
        from speechbrain.inference.speaker import EncoderClassifier
        model = EncoderClassifier.from_hparams(source='speechbrain/spkrec-ecapa-voxceleb', run_opts={'device': device},
                                               savedir=os.path.expanduser('~/.cache/speechbrain/spkrec-ecapa-voxceleb'))

    def embed(samples):
        with torch.inference_mode():
            x = torch.from_numpy(np.ascontiguousarray(samples, dtype=np.float32))[None]
            return model.encode_batch(x).reshape(-1).cpu().numpy()
    return embed
