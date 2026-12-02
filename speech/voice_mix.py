"""Measures how well the voice filter (speaker.py) keeps other people's voices out of the captions.

Builds meetings from macOS text-to-speech voices: the person at the computer (Majed, Arabic, close to the microphone)
and other people talking in the room (English voices, quieter and with room echo), then sends each through the running
speech service the way the meeting page does (scripts/speech-windows.mjs: 4 s windows, 1 s overlap), joins the
windows (scripts/merge-windows.mjs) and scores the result:
  WER     word error rate of the joined text against what the person at the computer said
  extra   words in the joined text beyond what that person said (the other voices that got through, or nonsense)

    ../.venv-omniasr/bin/python voice_mix.py build
    npm run speech                      # then, in another terminal:
    ../.venv-omniasr/bin/python voice_mix.py run --label filter-on
    npm run speech -- --no-voice-filter
    ../.venv-omniasr/bin/python voice_mix.py run --label filter-off

The audio goes to data/transcription-test/voices/ (git-ignored) and is the same on every build (seeded).
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import wave

import numpy as np

RATE = 16000
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'data', 'transcription-test', 'voices')

USER = [
    'نبدأ الاجتماع اليوم بمراجعة خطة العمل للأسبوع القادم',
    'ثم نناقش الميزانية والمواعيد النهائية للمشروع',
    'أعتقد أن الفريق يحتاج إلى وقت إضافي لإنهاء التقرير',
    'لذلك أقترح أن نؤجل التسليم إلى يوم الخميس',
    'أرجو من الجميع إرسال ملاحظاتهم قبل نهاية الأسبوع',
    'وسنعقد اجتماعا قصيرا يوم الاثنين لمتابعة التقدم',
]
OTHERS = [
    ('Samantha', 'Did you see the game last night? They played really well in the second half.'),
    ('Fred', 'I am going to grab a coffee downstairs, does anyone want something?'),
    ('Karen', 'The printer on the second floor is broken again, so use the one by the kitchen.'),
    ('Rishi', 'My flight was delayed for three hours and I only landed this morning.'),
    ('Moira', 'Can somebody open the window? It is getting really warm in here.'),
    ('Tessa', 'We should book the restaurant for Friday before it gets full.'),
]


def say(voice, text, path):
    if not os.path.exists(path):
        subprocess.run(['say', '-v', voice, '--data-format=LEI16@16000', '-o', path, text], check=True)
    return read(path)


def read(path):
    with wave.open(path) as w:
        assert (w.getframerate(), w.getnchannels(), w.getsampwidth()) == (RATE, 1, 2), path
        return np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64) / 32768


def write(path, x):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


def room(x, rng, far):
    """Room echo: someone across the room (0.6 s reverberation, more echo than direct sound) or at the microphone."""
    from scipy.signal import fftconvolve
    rt60, direct_db = (0.6, -3) if far else (0.25, 15)
    n = int(rt60 * RATE)
    tail = rng.standard_normal(n) * np.exp(-6.9 * np.arange(n) / RATE / rt60)
    tail[:40] = 0
    tail *= 10 ** (-direct_db / 20) / np.sqrt((tail ** 2).sum())
    tail[0] = 1
    return fftconvolve(x, tail)[:len(x)]


def active_rms(x):
    blocks = x[:len(x) // 320 * 320].reshape(-1, 320)
    levels = np.sqrt((blocks ** 2).mean(axis=1))
    return np.sqrt((levels[levels > levels.max() / 10] ** 2).mean())


def build():
    os.makedirs(os.path.join(OUT, 'tts'), exist_ok=True)
    rng = np.random.default_rng(7)
    user = [say('Majed', t, os.path.join(OUT, 'tts', f'user-{i}.wav')) for i, t in enumerate(USER)]
    others = [say(v, t, os.path.join(OUT, 'tts', f'{v}.wav')) for v, t in OTHERS]
    user = [room(u, rng, far=False) * 0.1 / active_rms(u) for u in user]  # about -20 dBFS while speaking
    others = [room(o, rng, far=True) * 0.1 / active_rms(o) for o in others]
    gap = np.zeros(int(0.8 * RATE))

    def turns(order, relative_db):
        parts, said, heard, timeline, at = [gap], [], [], [], len(gap)
        for kind, i in order:
            if kind == 'u':
                part = user[i]; said.append(USER[i])
            else:
                part = others[i] * 10 ** (relative_db / 20); heard.append(OTHERS[i][1])
            timeline.append([at, at + len(part), 'me' if kind == 'u' else 'other'])
            parts += [part, gap]; at += len(part) + len(gap)
        return np.concatenate(parts), said, heard, timeline

    alternate = [('u', 0), ('o', 0), ('u', 1), ('o', 1), ('u', 2), ('o', 2), ('u', 3), ('o', 3), ('u', 4), ('o', 4), ('u', 5)]
    scenarios = {
        # Someone else talks in every pause, 10 dB quieter than the person at the computer.
        'turns-10dB': turns(alternate, -10),
        # The same, but the other person sits close by: only 4 dB quieter.
        'turns-4dB': turns(alternate, -4),
        # Others talk before this person says anything (the voice is learned from scratch).
        'others-first': turns([('o', 0), ('o', 1), ('o', 2)] + alternate[:7], -8),
    }
    # A conversation going on all the time, 15 dB quieter, under and between this person's speech.
    speech, said, _, timeline = turns([('u', i) for i in range(6)], 0)
    babble = np.concatenate([np.concatenate([o, gap[:RATE // 4]]) for o in others * 3])[:len(speech)]
    scenarios['under-15dB'] = (speech + babble * 10 ** (-15 / 20), said, [t for _, t in OTHERS], timeline)
    for name, (x, said, heard, timeline) in scenarios.items():
        x = x + 10 ** (-65 / 20) * rng.standard_normal(len(x))  # microphone hiss
        write(os.path.join(OUT, f'{name}.wav'), x)
        with open(os.path.join(OUT, f'{name}.json'), 'w') as f:
            json.dump({'said': ' '.join(said), 'others': ' '.join(heard), 'timeline': timeline}, f, ensure_ascii=False, indent=1)
        print(f'{name}: {len(x) / RATE:.1f} s')


SCENARIOS = ('turns-10dB', 'turns-4dB', 'others-first', 'under-15dB')


def check(options):
    """The filter alone, without the speech model: how many seconds of this person's speech it silenced, and how many
    of the others' it let through, judged against where each voice really is in the recording (seconds of speech
    counted once per window, in 4 s windows that overlap 1 s, as the page sends them)."""
    import torch
    from silero_vad import get_speech_timestamps, load_silero_vad
    from speaker import SpeakerFilter, load_embedder
    vad, embed = load_silero_vad(), load_embedder()
    print(f'{"scenario":<14} {"yours dropped":>14} {"others kept":>12}   options {options}')
    for name in SCENARIOS:
        x = read(os.path.join(OUT, f'{name}.wav')).astype(np.float32)
        with open(os.path.join(OUT, f'{name}.json')) as f:
            meta = json.load(f)
        who = np.zeros(len(x), dtype=np.int8)  # 0 nobody, 1 this person, 2 others (who talk under: both)
        for start, end, kind in meta['timeline']:
            who[start:end] |= 1 if kind == 'me' else 2
        if name == 'under-15dB':
            who[who == 0] = 2
        speaker = SpeakerFilter(embed, **options)
        totals = np.zeros((2, 2))  # [mine, others] x [kept, dropped]
        for start in range(0, len(x) - RATE, 3 * RATE):
            window = x[start:start + 4 * RATE]
            regions = get_speech_timestamps(torch.from_numpy(window), vad, sampling_rate=RATE, threshold=0.35, min_speech_duration_ms=150)
            if not regions:
                continue
            speaker.apply(window, regions, name)
            for a, b, kept, _ in speaker.decisions:
                part = who[start + a:start + b]
                totals[0, 0 if kept else 1] += np.count_nonzero(part & 1) / RATE
                totals[1, 0 if kept else 1] += np.count_nonzero(part == 2) / RATE
        mine, others = totals
        print(f'{name:<14} {mine[1]:6.1f} s {100 * mine[1] / mine.sum():4.0f}%  {others[0]:5.1f} s {100 * others[0] / others.sum():3.0f}%')


def words(text):
    text = re.sub(r'[ً-ْٰـ]', '', text.lower())
    text = re.sub('[أإآٱ]', 'ا', text).replace('ى', 'ي').replace('ة', 'ه')
    return [w for w in (re.sub(r'[^\w]', '', w) for w in text.split()) if w]


def errors(ref, hyp):
    """(substitutions + deletions + insertions, insertions) of the best alignment."""
    d = [[(j, j) for j in range(len(hyp) + 1)]]
    for i in range(1, len(ref) + 1):
        row = [(i, 0)]
        for j in range(1, len(hyp) + 1):
            row.append(min((d[-1][j - 1][0] + (ref[i - 1] != hyp[j - 1]), d[-1][j - 1][1]),
                           (d[-1][j][0] + 1, d[-1][j][1]), (row[j - 1][0] + 1, row[j - 1][1] + 1)))
        d.append(row)
    return d[-1][-1]


def run(label, language, url, extra=()):
    print(f'{label}: hint {language}, {" ".join(extra) or "service " + url}')
    print(f'{"scenario":<14} {"WER":>6} {"extra":>6}  other voices left out')
    for name in SCENARIOS:
        with open(os.path.join(OUT, f'{name}.json')) as f:
            ref = json.load(f)
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, 'windows.json')
            log = subprocess.run(['node', '--env-file-if-exists=.env', 'scripts/speech-windows.mjs', os.path.join(OUT, f'{name}.wav'), out, '--language', language,
                                  '--url', url, *extra], cwd=ROOT, check=True, capture_output=True, text=True).stdout
            merged = subprocess.run(['node', 'scripts/merge-windows.mjs', out], cwd=ROOT, check=True, capture_output=True, text=True).stdout
        joined = re.search(r'^joined: (.*)$', merged, re.M).group(1)
        left_out = sum(float(s) for s in re.findall(r'other voices left out ([\d.]+)s', log))
        total, added = errors(words(ref['said']), words(joined))
        print(f'{name:<14} {100 * total / len(words(ref["said"])):5.1f}% {added:6d}  {left_out:.1f} s')
        print(f'    {joined}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('build')
    c = sub.add_parser('check')
    c.add_argument('--same', type=float, default=0.40)
    c.add_argument('--keep', type=float, default=0.25)
    c.add_argument('--min-seconds', type=float, default=4.0)
    c.add_argument('--takeover-db', type=float, default=3.0)
    r = sub.add_parser('run')
    r.add_argument('--label', default='run')
    r.add_argument('--language', default='auto')
    r.add_argument('--url', default='http://127.0.0.1:8765')
    r.add_argument('--gemini', action='store_true', help='recognize with Gemini (transcript-audio.js) instead of the local service')
    r.add_argument('--seconds', default='4', help='window length')
    r.add_argument('--model', help='Gemini model')
    a = parser.parse_args()
    if a.command == 'build':
        build()
    elif a.command == 'check':
        check({'same': a.same, 'keep': a.keep, 'min_seconds': a.min_seconds, 'takeover_db': a.takeover_db})
    else:
        extra = ['--seconds', a.seconds] + (['--gemini'] if a.gemini else []) + (['--model', a.model] if a.model else [])
        run(a.label, a.language, a.url, extra)
    sys.stdout.flush()
