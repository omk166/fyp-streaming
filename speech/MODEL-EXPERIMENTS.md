# Speech model experiments: Omnilingual ASR on a participant's laptop

Notes for the report, 23–25 November 2026. Live transcription runs on each participant's own
computer (`speech/service.py`): the meeting page sends 8-second speech segments to the local
service and forwards only the recognized text to the meeting server. This file records which
Omnilingual ASR models were tried, how fast each one is on a laptop, and what was done to speed up
the larger ones.

## Test setup

| | |
| --- | --- |
| Computer | MacBook Air 13" M4 (Mac16,12): 10-core CPU (4 performance + 6 efficiency), 24 GB unified memory, **no fan** |
| Compute | Apple GPU through PyTorch MPS, float16 weights |
| Software | Python 3.11, PyTorch 2.8.0, omnilingual-asr 0.2.0 (fairseq2) |
| Test audio | `data/transcription-test/english.wav`: 6.1 s of English speech, mono 16 kHz, looped to fill 8 s segments |
| Live test | `npm run test:transcription-real`: Chrome plays the WAV as its microphone into a real meeting page, which uses the local service |
| Benchmark | `speech/benchmark.py`: segments go straight to the model, 3 segments × 3 runs, median reported |

## The models

Omnilingual ASR (Meta) comes in two families. Both start with the same kind of audio encoder
(wav2vec 2.0); the "300M" or "1B" in the name is the size of that encoder.

- **CTC** models put a small output layer on the encoder that guesses one character per slice of
  audio, all in one pass. They are fast, but they ignore the language you pick and nothing checks
  that the letters form real words.
- **LLM** models add a language-model decoder (LLaMA-style) that writes the text one character at a
  time, guided by a language code (for example `apc_Arab` for Lebanese Arabic). They are expected to
  be more accurate, but each character costs a full pass through the decoder.

| Model | Download | Parameters | Language choice | Tested |
| --- | --- | --- | --- | --- |
| `omniASR_CTC_300M_v2` | 1.21 GiB | 326M | ignored | yes |
| `omniASR_CTC_1B_v2` | 3.63 GiB | – | ignored | no |
| `omniASR_LLM_300M_v2` | 6.08 GiB | 1,632M, of which 1,221M is the text decoder | used | yes |
| `omniASR_LLM_1B_v2` | 8.49 GiB | 2,280M, of which 1,221M is the text decoder | used | yes |

The model configurations in omnilingual-asr show that **LLM 300M and LLM 1B share the same text
decoder** (12 layers, width 4096, 8 attention heads); only the audio encoder differs. The decoder
is where an LLM model spends most of its time (see below), so LLM 300M was expected to be only a
little faster than LLM 1B. Measured: 3% faster (see **LLM 300M** below).

## Getting the LLM 1B model

- The default model was changed from CTC 300M to LLM 1B in `speech/service.py`, the READMEs and
  the page's "still loading" message (and later to LLM 300M, see **LLM 300M**).
- fairseq2's built-in downloader cannot resume. On a connection of 0.3–1.3 MiB/s that stalled
  several times, the 8.5 GiB download kept failing from the start. The weights were instead
  fetched with `curl -C -` (resume), restarting automatically whenever the speed stayed under
  50 kB/s for 60 s, and placed where fairseq2 looks for them:
  `~/.cache/fairseq2/assets/<first 24 hex digits of sha1(URL)>/<file name>`.
- The download resumed from a 1.97 GB partial file, took about 3 hours, and restarted itself 4
  times after stalls. The finished file passed its integrity check (CRC of all 923 entries in the
  PyTorch archive).
- LLM 300M (6.1 GiB) was fetched the same way on 25 November: 2 h 28 min, restarting itself 20
  times; all 539 entries passed the integrity check.

## Results

### Live test (whole system: Chrome, meeting page, local service)

| Model | Time per 8 s segment | Real-time factor |
| --- | --- | --- |
| CTC 300M | 0.1–0.5 s | 0.01–0.06 |
| LLM 1B, as shipped by Omnilingual (23 Nov) | 13.1–15.4 s | 1.64–1.93 |
| LLM 1B with the reorder skip below (25 Nov) | 10.7–11.7 s | 1.34–1.46 |
| LLM 300M with the reorder skip, 4 s windows with 1 s overlap (25 Nov) | 5.1–6.1 s per 4 s window | 1.27–1.53 per window; 1.7–2.0 per second of new speech |

A real-time factor above 1 means the model takes longer than the speech lasts, so during
continuous speech the captions fall further and further behind.

### Benchmark (model only, `speech/benchmark.py`)

| Model | Time per 8 s segment | Real-time factor | Time per decoder step |
| --- | --- | --- | --- |
| CTC 300M | 0.15 s | 0.02 | – |
| LLM 1B, as shipped | 7.53 s | 0.94 | 51 ms |
| LLM 1B with the reorder skip | 7.06 s | 0.88 | 48 ms |
| LLM 300M with the reorder skip | 7.02 s | 0.88 | 48 ms |
| LLM 1B with the reorder skip, run right after LLM 300M | 7.25 s | 0.91 | 49 ms |

The live test is about 1.5 times slower than the benchmark because Chrome is using the same GPU
for the meeting page, and because the laptop is under load longer and heats up.

### Where the LLM model's time goes

- The decoder runs once per character: 152 steps for the 150 characters of one test segment.
- Each step takes about 40 ms inside the 12 decoder layers plus about 1 ms for the output layer.
  Within one layer, attention took 2.8 ms and the feed-forward part 1.1 ms.
- Each segment also has a fixed cost of about 0.8 s (audio encoder and reading the audio into the
  decoder), estimated from two segments of different length: 45 characters took 2.88 s and 136
  characters took 7.10 s.
- Each step reads the whole 1.22B-parameter decoder: 2.4 GB in float16. At the M4's memory
  bandwidth (about 120 GB/s) that alone needs about 20 ms, so a step costs about twice what the
  weight reads require. The rest is overhead: many small GPU operations dispatched one after
  another, plus a GPU-to-CPU wait at every step to check whether the text has ended.
- The test clip is fast speech (about 19 characters per second). At 48 ms per character, the
  decoder can write about 20 characters per second at best, before the fixed cost per segment.

### Speed-up attempts on LLM 1B

| Attempt | Result | Kept |
| --- | --- | --- |
| float16 (default on the Apple GPU) | 46–51 ms per step | yes |
| bfloat16 | about the same as float16 | no |
| float32 | 82–93 ms per step, about twice as slow | no |
| Fewer beam-search candidates | the pipeline already uses 1 (`nbest=1`), not 5 as first assumed | – |
| **Skip the identity key/value-cache reorder** | 6% faster back to back (51 → 48 ms per step); identical text | **yes** |
| 8-bit weights (`torch._weight_int8pack_mm`, per output channel, 84 decoder layers) | 8% faster together with the reorder skip, so little extra; identical English text, Arabic untested | no |
| Recognize 2–3 queued segments in one batch | 13% less time per segment; identical text | no |

**The reorder skip.** At each decoder step, beam search reorders every layer's key/value cache to
follow the best candidates. With one segment and one candidate the new order is always the same
as the old one, yet the cache is still copied, 24 times per step. `skip_identity_reorder()` in
`speech/recognition.py` skips the copy when there is only one entry to reorder, and
`speech/service.py` turns it on for LLM models. Batches and several candidates are reordered as
before.

**Why 8-bit weights did not help more.** On a single 4096 × 11008 weight matrix, the 8-bit matrix
product took 0.45 ms against 0.87 ms in float16 (relative error 0.9% with random weights). The
whole model gained much less, which agrees with the overhead finding above: reading weights is
not the main cost.

### Heat

The MacBook Air has no fan. The same segment took 7.75 s at the start of a benchmark run and
9.53 s a few minutes later. A meeting is sustained load, so the live figures are the realistic ones.

### Segment length: 1 s instead of 8 s

The meeting page ends a segment at a pause (0.64 s of quiet after at least 1 s of audio) or after
8 s at the latest. To see whether much shorter segments would give faster captions, and whether
their text could be translated, the same 8 s of speech was cut into eight 1-second segments
(`benchmark.py --seconds 1 --segments 8`):

| | Time per 1 s segment | Real-time factor (1 s / 8 s segments) |
| --- | --- | --- |
| CTC 300M | 0.04 s | 0.04 / 0.02 |
| LLM 1B | 0.97 s | 0.97 / 0.88 |

Text, with `|` between segments:

| Segments | Text |
| --- | --- |
| one 8 s segment (both models) | we are testing the meeting transcription system every participant runs the speech model on their own computer … |
| 1 s, CTC 300M | we are testing the me \| ing transcriptions \| system every \| participent runs \| the speech modl on \| thei'r own computer \| … |
| 1 s, LLM 1B | we are testing the meat \| transcriptions \| system every \| participant runs \| the speech model on \| their own computer \| … |

- Short segments cut words in half ("me | ing", "meat | transcriptions"). The models make mistakes
  they do not make on whole sentences ("participent", "modl", "thei'r", "meat").
- Each segment carries a fixed cost, so LLM 1B gets slower relative to the speech (0.97 instead
  of 0.88). CTC 300M stays very fast.
- **Not suitable for translation.** Each piece holds two to four words, often part of a word and
  never a whole clause. A translator given "we are testing the meat" and then "transcriptions" has
  no sentence to work with. Arabic and English also order words differently (verb first, adjective
  after noun), so translating fragments in sequence gives wrong word order even when every word is
  right. The models output no punctuation, so sentence ends can only come from pauses.
- Better design: keep pause-based segments as the unit to translate. If captions must appear
  sooner, show quick provisional text from short pieces and replace it with the full segment's
  text, translating only that final text.

### Overlapping 4-second windows (adopted)

To get captions sooner than 8-second segments allow, without the cut words of short pieces, the
page now cuts speech into 4-second windows that overlap by 1 second (`public/speech-buffer.js`):

- A pause (0.64 s of quiet after at least 1 s) still closes a window early, with no overlap.
- Speech that runs on is cut at 4 s, and the next window starts 1 s before the cut: 0–4 s,
  3–7 s, 6–10 s ... Each window brings 3 s of new speech.
- A word split by a cut is heard whole in one of the two windows. The page holds back the last
  word of a window that is cut, then lines up the next window's text with the end of the previous
  one and drops the shared words (`client/transcript-merge.js`). Words match when they are equal,
  when one is the cut-off start of the other ("me" / "meeting"), or when longer words are one
  letter apart. If nothing lines up, the held word is kept and about a quarter of the new
  window's words (the overlap's share) are dropped.

Accuracy and speed on the same 24 s of speech (the test sentence four times), joined the way the
page joins them (`scripts/merge-windows.mjs`), scored by word error rate against the script:

| Windows | CTC 300M word errors | LLM 1B word errors | CTC 300M per window | LLM 1B per window |
| --- | --- | --- | --- | --- |
| 8 s, no overlap | 0% | 0% | 0.14 s | 7.17 s |
| 4 s, no overlap | 4.5% ("transcris nsystem", "owne") | 1.5% ("transcript") | 0.08 s | 3.62 s |
| **4 s, 1 s overlap** | **0%** | **0%** | **0.08 s** | **3.57 s** |

LLM 300M, measured later the same way: 0% word errors with 8 s segments and with overlapping
4 s windows, 6.86 s per 8 s segment and 3.41 s per 4 s window.

- Plain 4-second cuts split words; the 1-second overlap removes those errors and matches the
  accuracy of 8-second segments on this recording.
- Delay: a caption appears when its window closes plus recognition time, about every 3 s during
  continuous speech. With CTC 300M a word is shown at most about 4 s after it is spoken (a word
  at the start of a window); the held word at a cut waits for the next window, about 3–3.5 s.
- Cost: every second of continuous speech is recognized 4/3 times. CTC 300M needs 0.08 s for each
  3 s of new speech and keeps up easily. LLM 1B needs 3.57 s for each 3 s (x1.19) even in the
  benchmark, so with LLM models captions fall behind faster than with 8-second segments (x0.90).
- Live test (CTC 300M, 20 s of the looped recording through Chrome): windows were cut at 4, 7,
  10, 13, 16 and 19 s; recognition took 0.14–0.16 s per window after the first (0.66 s). The
  joined transcript read correctly apart from "the" for "we" at the very start and
  "participate" for "participant runs the" in one window; recognizing the same windows directly
  showed these were the model mishearing that capture, not the joining.
- For translation, the joined text of a speaker's windows up to a pause is the unit to translate,
  not each window.

## Accuracy

The English test clip does not separate the models. Fed clean 8-second segments, CTC 300M and LLM
1B produce the same correct text. In live runs the segment boundaries fall in different places
and cut words in half, so transcripts differ between runs. One CTC 300M live run had
"participent", "smevery" and a stray Arabic letter. The LLM 1B live runs were clean apart from
"transition" for "transcription" at the cut end of a segment. Comparing accuracy properly needs
Arabic and Lebanese recordings with reference transcripts, scored by word and character error rate.

## Conclusions so far

1. On a fanless M4 laptop, the LLM models cannot caption continuous speech live: LLM 1B takes
   1.3–1.5 times as long as the speech in a real meeting, even after the speed-up, and
   overlapping 4-second windows add a third more work.
2. CTC 300M takes about 2% of the speech's length and keeps up easily.
3. LLM speed is limited by the text decoder writing one character at a time. The decoder is the
   same in LLM 300M and LLM 1B, so the smaller LLM model saves only part of the 0.8 s fixed cost
   per segment: measured, LLM 300M is 3% faster than LLM 1B, not enough to keep up.
4. Any accuracy advantage of the LLM models still has to be measured on Arabic speech.
5. 4-second windows overlapping by 1 second give captions about every 3 s with the accuracy of
   8-second segments; plain 4-second cuts do not.

## LLM 300M

Measured on 25 November, after the overlapping windows were in place.

- **Size:** 1,632M parameters against LLM 1B's 2,280M. The text decoder is identical (1,221M);
  only the audio encoder is smaller. It loads in about 4–5 s instead of 7–8 s, and the download
  is 6.1 GiB instead of 8.5 GiB.
- **Speed, benchmark:** 7.02 s per fully spoken 8 s segment against 7.25 s for LLM 1B run straight
  after it, so 3% faster (0.23 s less per segment). The time per character is the same, 48–49 ms.
  Before measuring, the estimate was 0.3–0.5 s less per segment (about 5%): the saving is a little
  smaller than expected.
- **Speed, 4 s windows with 1 s overlap:** 3.41 s per window in the benchmark. Each window brings
  3 s of new speech, so that is 1.14 times as long as the speech. In the live meeting test it was
  5.1–6.1 s per window, 1.7–2.0 times as long as the new speech; after 20 s of talking the captions
  were about 16 s behind.
- **Accuracy:** 0% word errors on the 24 s test (8 s segments and overlapping 4 s windows alike).
  The live transcript read correctly from start to end apart from the first word ("we"), which the
  first window missed: "are testing the meeting transcription system every participant runs |
  the speech model on their own computer we are testing the | meeting transcription system every
  participant | runs the speech model on their own computer we are testing | …"
- **Verdict:** on this laptop LLM 300M behaves like LLM 1B: accurate on the English test, but too
  slow for live captions of continuous speech. Its advantages are the smaller download, lower
  memory use and faster start, not speed while transcribing.
- **Decision (25 Nov):** LLM 300M became the default model. It keeps the language choice and the
  LLM decoder, matched LLM 1B on the test, and costs 2.4 GiB less to download. CTC 300M stays the
  option when captions must keep up (`npm run speech -- --model omniASR_CTC_300M_v2`).

## Back to LLM 1B, and a first Arabic test (25 Nov)

**Decision:** LLM 1B became the default again (`speech/service.py`), at the project's request.
LLM 300M stays available with `npm run speech -- --model omniASR_LLM_300M_v2`. Both are already
in the local cache, so the switch needed no download.

**Arabic test recording.** There was no Arabic recording with a reference transcript, so one
was made with the macOS Arabic voice (Majed, Modern Standard Arabic, `say -r 160`): 22 s, 32
words, a short meeting announcement (`data/transcription-test/arabic-msa.wav` and `.txt`,
git-ignored). It was cut into 4 s windows overlapping by 1 s exactly as the page does (7 windows),
recognized with `speech/benchmark.py --save`, joined with `scripts/merge-windows.mjs` and scored
against the reference. The scorer now ignores punctuation and diacritics and treats Arabic letter
variants as equal (أ إ آ → ا, ى → ي, ة → ه), so spelling conventions are not counted as errors.
It also reports the character error rate (CER).

**Joining bug found.** The first scoring gave 3–12% word errors, and most of them were not the
model's. When a window's opening words did not line up with the end of the previous window, the
page assumed about a quarter of its words were repeats and dropped them. In Arabic the previous
window often stops short of the overlap: the decoder left out the words cut at its end. So the
dropped words were real speech, heard only once ("أرجو من", "إلى"). The fix in
`client/transcript-merge.js`:

1. Arabic spelling variants (hamza forms, alef maqsura, taa marbuta, diacritics) count as the same
   word when lining windows up.
2. When the words do not line up, the letters are compared: if the next window's first 1–4 words
   (at least 8 letters) are within 45% edits of the end of the previous window, they are taken as
   the same speech heard differently and dropped (one window had "وإرسال ملاحقين", the next
   "و الرسالة ملاحظاتكم"). Measured on these runs: real repeats 33–42%; all 120 pairs of windows
   that share no audio 50% or more.
3. Otherwise nothing is dropped. Showing a word twice is better than losing it.

The 45% threshold was chosen on these same runs, so it needs checking on more recordings.

| Model and language hint | Word errors (old join) | Word errors | Character errors | Per 4 s window* | Decoder steps per window |
| --- | --- | --- | --- | --- | --- |
| LLM 1B, `arb_Arab` (Modern Standard Arabic) | 12.5% | 3.1% | 2.6% | 2.36 s | 21–42 |
| LLM 1B, `apc_Arab` (Lebanese) | 3.1% | 3.1% | 5.3% | 2.46 s | 33–42 |
| LLM 1B, no hint (mixed) | 9.4% | 3.1% | 5.3% | 2.65 s | 25–42 |
| LLM 300M, `arb_Arab` | 9.4% | 3.1% | 5.3% | 2.24 s | 32–42 |
| LLM 1B, English `eng_Latn` (24 s test clip) | 0% | 0% | 0% | — | 67–78 |

\* Another speech service (port 8766, from other work) was running on the same GPU during these
runs, so the times are higher than a quiet machine would give (61–76 ms per decoder step for
Arabic, 105–117 ms for English, against 48 ms measured before). The English run's times were
too disturbed to use.

- **The only remaining error in every Arabic run is one word:** "ملاحظاتكم" (your notes) was heard
  as "ملاحقين" or left out at a window cut.
- **Arabic is quicker to write than English.** Arabic script leaves out short vowels, so a 4 s
  window takes about 34 decoder steps, half of English's 70. Even with the GPU shared, LLM 1B took
  2.4–2.7 s per Arabic window, under the 3 s of new speech each window brings, so in this
  benchmark it kept up. Not yet measured in a live meeting, which added 1.7–2.7 s per window for
  English.
- **Hints:** all three gave the same words after the fix. `apc_Arab` and no hint wrote hamza
  forms (أرجو, إلى) where `arb_Arab` sometimes did not (ارجو, الى). The scorer counts these as equal.
- **LLM 300M against LLM 1B:** the same words on this recording.
- **Limits:** one synthetic voice reading formal Arabic slowly and clearly, through a file rather
  than a microphone. It says nothing yet about Lebanese dialect, real voices, room noise or mixed
  Arabic/English speech. Those need real recordings with reference transcripts.

## Gemini clean-up after recognition (26 Nov)

**Question:** can a small text model fix Omnilingual's mistakes after recognition? The recognizer
itself can't be prompted. LLM 1B accepts only the language hint, and the package's "context
examples" (audio clips with their correct text) work only with `omniASR_LLM_7B_ZS`, which is far
too big for the laptop. So the experiment adds a text step after recognition instead.

**How it works** (`transcript-correction.js`): the joined text goes to a small Gemini model with
fixed instructions: fix only words that are clearly wrong in context, add punctuation and standard
spelling, and keep the language, the dialect (never turn Lebanese into Modern Standard Arabic) and
the Arabic/English mixing. No translating, rephrasing or adding content; leave a word when unsure.
The request also names the language hint and can carry a list of names and terms. Only text is
sent, never audio. Thinking is set to `minimal` (no thinking tokens were billed). The original text
is kept if Gemini fails, takes longer than 8 s, or changes more than half the words.

**Models.** `gemini-2.5-flash` and `gemini-2.5-flash-lite` answered 404 "no longer available to
new users", so the two current small models were compared: `gemini-3.1-flash-lite` and
`gemini-3.5-flash-lite`, both on the free tier.

**Test sets.** The Arabic recording from 25 Nov, recognized by LLM 1B (`arb_Arab`) through the
running speech service with white noise added at 10, 5 and 0 dB (`scripts/speech-windows.mjs`), to
get more errors. Also the saved 25 Nov runs (LLM 1B `apc_Arab` and no hint, LLM 300M), the English
run, and both reference texts fed in as if they were recognized (to check that correct text is left
alone). 10 sets × 2 models × 3 runs, scored with `scripts/merge-windows.mjs --correct`.

| Input (word errors before) | 3.1 Flash-Lite after | 3.5 Flash-Lite after |
| --- | --- | --- |
| LLM 1B, no noise (3.1%) | 3.1% (2 of 3 answered) | 3.1% |
| LLM 1B, noise 10 dB (6.3%) | **3.1%** ×3 | 6.3% ×3 |
| LLM 1B, noise 5 dB (6.3%) | 6.3% ×3 | 6.3%, **3.1%**, 6.3% |
| LLM 1B, noise 0 dB (28.1%) | **6.3%** (1 of 3 answered) | **6.3%** ×3 |
| LLM 1B `apc_Arab` (3.1%) | 6.3% (2 of 3 answered) | 6.3% ×2 (third: 503 busy) |
| LLM 1B no hint (3.1%) | 6.3% (2 of 3 answered) | 6.3% ×3 |
| LLM 300M (3.1%) | 6.3% ×3 | 6.3% ×3 |
| Arabic reference text (0%) | 0% ×3 | 0% ×3 |
| LLM 1B English (0%) | 0% (2 of 3 answered) | 0% ×3 |
| English reference text (0%) | 0% ×3 | 0% ×3 |
| **Calls that timed out (8 s)** | **7 of 30** | 0 of 30 (one 503) |
| Answer time, answered calls | 0.7–2.1 s | 1.0–5.7 s |

Over the seven Arabic recognitions, 17 word errors (7.6%) went down to about 12 (5.4%) with 3.1
Flash-Lite and 13 (5.8%) with 3.5 Flash-Lite, counting only answered calls.

- **Big help when recognition is bad.** At 0 dB, LLM 1B wrote "كمناقش قطة", "ارجل", "الخهم",
  "فكال", "فكرا". Gemini rebuilt the sentence and brought word errors from 28.1% down to 6.3%. The
  two words left are ones the window join had dropped, which no text step can bring back for sure.
- **Correct text is left alone,** in Arabic and English. No run changed a correct word in the
  reference texts, so the "rewrites the speaker" risk didn't show up here.
- **The small 3.1% → 6.3% losses are one repeated choice.** In those inputs the window join had
  dropped ملاحظاتكم ("your notes"), leaving "وإرسال إلى الفريق". Gemini made the gap grammatical
  as "وإرساله إلى الفريق" ("and send **it** to the team"). The meaning stays close, but the
  scorer counts a second wrong word. On the 5 dB input, 3.5 Flash-Lite filled the gap with
  "ملاحظاتهم" ("their notes") in 2 of 4 tries (one in a first trial run) instead.
- **Similar-sounding words are fixed when the context is clear:** قطة/خفف → خطة, ملاحقات →
  ملاحظاتكم.
- **Speed and reliability.** A separate test sent one live-sized sentence 15 times to each model
  (interleaved, 30 s limit). 3.1 Flash-Lite: median 1.0 s, but 3 of 15 calls took 11.9 s, 18.6 s
  and over 30 s, matching the 7 of 30 timeouts above. 3.5 Flash-Lite: median 0.9 s, slowest 6.4 s,
  all 15 answered. Every answer fixed قطة → خطة. Live, the raw text would be shown first and
  replaced when the correction arrives, so a slow call costs only that one correction. **3.5
  Flash-Lite is the more reliable choice and stays the default** (`DEFAULT_CORRECTION_MODEL`),
  for about $0.015 per hour of speech more than 3.1 on the paid tier.
- **The Mac sleeping looks like a slow API.** The first full run had calls that "took" 35–432 s.
  The macOS power log showed the laptop asleep with the lid closed at those times; even a local
  test server's 2 s timeout fired after 185 s. The runs above were made with the lid open under
  `caffeinate -i`. A live meeting keeps the Mac awake, so this only affects unattended tests.
- **Limits:** one synthetic voice and one 32-word passage (noise added artificially), the whole
  22 s passage corrected in one call (live use would send one pause-to-pause piece at a time), and
  a scorer that ignores punctuation and spelling variants, so punctuation and hamza fixes don't
  show in the numbers. Free-tier requests may be used by Google to improve its products (paid-tier
  requests are not), which matters for real meeting content.

**Cost** (Google's prices, checked 26 Nov 2026). One call costs about 190 input tokens of fixed
instructions plus the text, and Arabic output is about 2 tokens per word. One hour of continuous
speech in pause-to-pause pieces (about 450 calls, 5,000 words) is about 95,000 input and 10,000
output tokens.

| Model | Free tier | Paid: input / output per million tokens | Paid, per hour of speech |
| --- | --- | --- | --- |
| `gemini-3.1-flash-lite` | free (data may be used by Google) | $0.25 / $1.50 | about $0.04 |
| `gemini-3.5-flash-lite` | free (data may be used by Google) | $0.30 / $2.50 | about $0.055 |

## Gemini correction in the live meeting (1 Dec)

**Goal:** captions as close to real time as possible, corrected with the earlier conversation as
context. So the meeting server does not wait for a pause: it corrects **each caption piece as it
arrives** (one 4 s window, about 3 s of new speech), with 3.5 Flash-Lite, the fastest reliable model
above.

**How it works** (`transcription.js`, `transcript-correction.js`):

1. The page sends the recognized piece with its language choice and whether the speaker was still
   talking at the cut (`continues`).
2. The server holds the piece and sends Gemini the piece plus the earlier captions of the meeting as
   context (up to 8 lines / 800 characters, about the last 20–30 s, corrected where Gemini has
   answered). Speakers appear as "Speaker 1", "Speaker 2", never by name.
3. When the answer comes back (about 0.65 s), the server shares only the corrected caption. The
   recognized version is never sent to the pages. (First version, same day: the recognized caption
   was shown at once and replaced by the correction; changed at the user's request to show only the
   corrected one.)
4. Stopping transcription waits for corrections still on their way, so the last captions are in
   the transcript.
5. If the speaker was still talking, the request says the last sentence goes on in the next caption,
   and any full stop or comma Gemini still puts at the cut is removed (it wrote "شكراً. لكم").
6. Failure, a 4 s timeout or a big rewrite shares the caption as recognized, so no speech is lost.
   Gemini's free tier limits calls per minute, so the server spaces its calls to
   `CAPTION_CORRECTION_RPM` (default 15, for the whole server). A piece that would wait more than 2 s
   for a call is shared as recognized. A 429 answer pauses correction for the time Gemini gives
   (`retryDelay`), else a minute. On a paid key the same setting caps spending: 60 calls a minute is
   at most about $1.25 an hour with the background-aware prompt below.
7. Before anyone agrees to transcription, the consent dialog says the text goes to Google Gemini,
   with the model name, and that on the free tier Google may use it.

**Test:** `scripts/merge-windows.mjs --correct --live` replays the saved window sets the way the
server does, one piece every 3 s (the pace of a live speaker). It ran with context (every earlier
piece: at most 7 in this passage, so the 8-line cap changes nothing) and with none, twice each, on the four noise sets (3.5 Flash-Lite, free tier,
`data/transcription-test/correction-live.log`). The last no-context run at 0 dB lost its network
(every call "fetch failed") and is left out. The first runs predate the comma removal (step 5), which
the scorer ignores anyway.

| Input (word errors before) | Piece by piece, with context | Piece by piece, no context | Whole passage at once (26 Nov) |
| --- | --- | --- | --- |
| No noise (3.1%) | 3.1%, **0.0%** | 3.1%, 3.1% | 3.1% |
| 10 dB (6.3%) | 6.3%, 6.3% | 6.3%, **3.1%** | 6.3% |
| 5 dB (6.3%) | **3.1%**, **3.1%** | **3.1%**, **3.1%** | 6.3%, 3.1%, 6.3% |
| 0 dB (28.1%) | **15.6%**, **15.6%** | 18.8% | **6.3%** |
| Time per piece | median 0.65 s; of 58 answered, one took 1.9 s, the rest under 1.2 s | median 0.63 s, all under 1.5 s | 1.0–5.7 s per passage |

- **Close to real time:** correction adds about 0.5–1.2 s before a caption appears (114 answered
  pieces; slowest 1.9 s). One call failed after 3.5 s (network).
- **Context helps most when recognition is bad.** At 0 dB, context brought word errors to 15.6% in
  both runs against 18.8% without. On cleaner input the two are within one word of each other.
- **Piece by piece is weaker than the whole passage** at 0 dB (15.6% against 6.3%). A piece is
  corrected before the rest of its sentence exists, so Gemini cannot use what comes after it. This
  is the price of real-time captions; correcting each finished sentence a second time at the pause
  would recover it, at about twice the calls.
- **The free tier refused some calls:** 9 of the 120 answered or refused calls got 429 "quota
  exceeded" at one call every 3 s (20 a minute). Those pieces stayed as recognized. Hence the
  default budget of 15 a minute. The exact limit is shown for each key at https://ai.dev/rate-limit.
  With several people talking, more pieces stay as recognized on the free tier; a paid key with
  `CAPTION_CORRECTION_RPM=0` corrects every piece.
- **Cost on the paid tier** (estimate): about 250 tokens of instructions, up to about 300 of context
  and 30 of caption per call; 1,200 calls per hour of continuous speech is about 0.7 million input
  and 40,000 output tokens, **about $0.30 per hour of continuous speech** with 3.5 Flash-Lite. A
  meeting has silences, so the real cost is lower. The free tier costs nothing.
- **Checked in the browser** (`npm run test:transcription-ui`, with a fake Gemini server): the
  consent dialog names Gemini; both pages receive only corrected captions (never the recognized
  version); earlier captions go to Gemini as context; names don't; the TXT download has the
  corrected text.
- **Limits:** the same synthetic voice and 32-word passage as above, one speaker, so context from
  other speakers was not tested.

### Background-aware prompt and one paragraph per speaker (1 Dec)

**Change, at the user's request:**
- **Prompt (`CORRECTION_INSTRUCTIONS`):** it now says the captions are mostly Arabic (Lebanese or
  Modern Standard, often mixed with English) and lists what the recognizer gets wrong, including
  writing down sounds that are not the speaker. Gemini removes words that clearly aren't the
  speaker's own talk: a repeat of the previous caption's end at the very start, another
  participant's words picked up word for word from a loudspeaker, a TV or radio, a song, a video's
  sign-off, a meaningless syllable over and over. It answers `[OMIT]` when nothing in the caption is
  the speaker; the server then doesn't show that caption or use it as context.
- **Other prompt rules:** repetitions inside a caption are kept ("لا لا لا"), an English word in
  Arabic letters may be written in English (ميتينغ → meeting), and when unsure Gemini leaves the word.
- **Page and TXT download:** one person's uninterrupted captions are joined into one paragraph. A new
  paragraph starts when someone else speaks. The SRT download keeps one subtitle per caption. The
  context Gemini gets joins each speaker's run into one line the same way.

**Hand-made cases** (real Gemini, 3.5 Flash-Lite, `data/transcription-test/background-cases.log`):

| Case | Result |
| --- | --- |
| TV sports news, a video's "subscribe" sign-off, another participant's sentence repeated word for word, "تا تا تا…" | all 4 dropped (`[OMIT]`) |
| Real sentence followed by "اشتركوا في القناة" | sign-off removed, sentence kept |
| ميتينغ in a Lebanese sentence | written as "meeting" |
| Off-topic remark by the speaker (a Fairuz song), "yes by Thursday" after "…by Thursday?", Lebanese sentence, "لا لا لا مش هيك…" | all 4 left as said |
| Caption starting with the last word of the previous one (الزمني) | **not** removed |

10 of 11 as intended; the miss errs on the side of keeping words.

**The recordings again** (piece by piece, context, one piece every 4.5 s,
`data/transcription-test/correction-live-v2.log`): no piece of real speech was dropped. Word errors:
no noise 3.1% → 3.1% (4 of 8 calls lost to the network), 10 dB 6.3% → 3.1%, 5 dB 6.3% → 6.3%,
0 dB 28.1% → **9.4%** (15.6% with the earlier prompt), the Arabic and English reference texts 0% →
0%.

**A safety check that mattered.** The English reference repeats one sentence four times. A first
version of this change let Gemini remove words freely (only added or replaced words counted against
the 50% limit), and Gemini removed three of the four sentences (0% → 75% word errors). Even with the
rule to keep repetitions, Gemini still tried ("rewrote 51 of 68 words"). The original limit (more
than half the words changed **or removed** keeps the recognized text) refused it, so it stays. A
whole caption of background is dropped only through `[OMIT]`.

**Cost:** the longer instructions are about 600 input tokens per call with short context (was about
250), so about **$0.40 an hour** of continuous talking on the paid tier (1,200 calls), and at most
about $1.25 an hour at 60 calls a minute. Free tier: $0.

### Background talkers and recognizer loops (1 Dec)

**Problem, seen by the user in a live meeting** (language set to English, people talking in the
room): captions like "how is Tom, the Hakim, your rib I think the world was studied at the
well-whether than the will be a funded on the final of the final way … it was a final way it was a
final way it was a final way". Two things went wrong. The page sent everything above −60 dBFS to
the recognizer, so distant talkers were recognized, as English nonsense. And the recognizer got
stuck repeating a phrase, far more words than a few seconds of speech can hold. The extra windows
also built a 28 s backlog. Gemini kept it all, partly because the prompt said to keep repetitions
and to leave words when unsure.

**Changes:**
1. **Volume gate** (`client/speech-filter.js`, before recognition, on the participant's computer). A
   window's level is the 90th percentile of its 20 ms block levels. The participant's own level is
   the 90th percentile of their last 40 windows (about two minutes; they only need to talk in one
   window in ten). A window more than 12 dB below it isn't recognized. The captions panel says how
   many it left out. Every window passes until 5 have been heard. 12 dB is a starting value: someone
   1.2 m away is about 12 dB quieter than someone 30 cm away in a room without echo. **Not yet
   measured in a real room.**
2. **Loop cut** (same file, after recognition). When a window's text has more than 4 words a second,
   a phrase of 2–3 words repeated 3+ times in a row, or of 4–12 words repeated twice or more, is kept
   once (shortest phrase first, or the loop is kept twice). At a speaking pace nothing is touched, so
   "لا لا لا" and "we need to go, we need to go" stay.
3. **Prompt.** It now describes background talk as "real words that make no sense together" and
   recognizer loops, with made-up examples (not the user's caption, so that caption stays a fair
   test). A caption that makes no sense at all, even with the context, gets `[OMIT]`; one with
   mistakes that still says something is corrected. A loop is kept once.

**Tests with real Gemini** (`data/transcription-test/nonsense-cases.log`, 3.5 Flash-Lite):
- **The user's caption**, as three pieces: pieces 2 and 3 dropped. Piece 1 ("how is tom the hakim
  your rib i think") came through as "How is Tom? The healing your rib, I think": it partly reads
  as a question. The volume gate is the main defence against that.
- **New nonsense** the prompt hasn't seen, in English and in Arabic: both dropped.
- **Real speech kept**, all 6: "okay", "hmm i am not sure yet", a badly recognized English sentence
  (fixed to "We need to finish the report by Thursday."), two noisy 0 dB Arabic pieces, and a
  meeting's first caption with no context.
- **The 11 earlier cases:** 9 as intended. This time the participant's sentence picked up from the
  loudspeakers was **not** dropped (it was in the run before), and the repeat at the start still
  isn't. Gemini 3 models are meant to run at their default temperature, so answers vary between
  runs.
- **Recordings again:** nothing dropped. No noise 3.1% → 6.3% (Gemini misspelled one correct
  word, للأسابيع → للاثابيع; the run before scored 0%), 10 dB 6.3% → 6.3%, 5 dB 6.3% → 6.3%,
  0 dB 28.1% → 15.6%, reference texts 0% → 0%.

## Voice filter: only the person at the computer is captioned (2 Dec)

**Problem.** After the volume gate, people talking in the room still got into the captions. The
gate judges a whole 4 s window, so a window passes when any of it is loud, and someone close by is
not 12 dB quieter anyway.

**Change** (`speech/speaker.py`, in the local service, before recognition). Each window's speech
(Silero VAD) is cut into pieces of about 1.5 s. Each piece gets an ECAPA-TDNN speaker embedding
(SpeechBrain `spkrec-ecapa-voxceleb`, 80 MB, 12–24 ms per piece on the M4's CPU). Pieces are grouped
by voice (cosine ≥ 0.40). Each group is scored by its median level plus its median dip depth, where
dip depth is how far the quiet 20 ms blocks (15th percentile) fall below the loud ones (90th). Close
speech dips deeply between syllables, and a distant voice's dips are filled by room echo. The first
group with 4 s of speech becomes "you". Another group takes over only if it scores 3 dB better.
After that a piece with cosine < 0.25 to you is silenced, unless it is 3 dB louder than your median.
When anything is silenced, so is the rest of the window apart from 0.2 s around your kept speech. A
window with nothing of yours left is not recognized. Neither is one where only < 1.5 s of yours is
left at its first or last second: the overlapping neighbour window has that speech. Fingerprints stay
in memory and reset for each transcription (`X-Speech-Session`, the transcription id). Off with
`--no-voice-filter`.

**Test set** (`speech/voice_mix.py build`, seeded, git-ignored audio in `data/transcription-test/voices/`).
"You" are macOS Majed (Arabic) close to the microphone: 0.25 s reverberation, direct sound +15 dB.
Others are six English voices across the room: 0.6 s reverberation, direct sound −3 dB. There is
−65 dBFS hiss. Scenarios: others talk in every pause 10 dB or 4 dB quieter (by speaking RMS; 66.6 s);
three others talk before you start (−8 dB, 58.7 s); constant chatter 15 dB below you (40.7 s). Hint
`auto`, fixed 4 s windows with 1 s overlap (`scripts/speech-windows.mjs`), joined as the page does.

Similarity on 1.5 s pieces (`voice_mix.py`-style mixes): your voice against your first 3 pieces
scored 0.46–0.74 (median 0.58, Majed) and 0.63–0.74 (Daniel). Other voices scored at most 0.29.

**Development**, piece level (`voice_mix.py check`: seconds of your speech silenced / of others kept):

| Version | pauses −10 dB | pauses −4 dB | others first | chatter −15 dB |
| --- | --- | --- | --- | --- |
| loudest group = you, no hysteresis | 1% / 0% | **67% / 37%** | 0% / 42% | 10% / 56% |
| + dip depth, 3 dB takeover margin (kept) | 1% / 0% | 1% / 4% | 4% / 33% | 10% / 56% |
| same, keep threshold 0.20 | 1% / 11% | 1% / 14% | 4% / 33% | 8% / 56% |
| same, keep threshold 0.24 | 1% / 6% | 1% / 4% | 4% / 33% | 8% / 56% |

At −4 dB the far voice's level (90th percentile) equals yours, because echo adds energy. With
loudness alone, ownership flipped to the other voice after 20 s and two thirds of your speech was
silenced. Dip depth (yours: median 14 dB, the far voice: 9.8 dB) and the takeover margin fixed it.
The threshold is 0.25, a little looser than the best synthetic value, because real voices vary more.
("Others kept" under chatter counts only the chatter in your pauses, which joins your speech pieces.)

**Full recognition** (LLM 1B, mps float16; `voice_mix.py run`; WER of your words, extra = words that aren't yours):

| Scenario | filter off | first version | + edge-sliver skip (kept) |
| --- | --- | --- | --- |
| others in pauses, −10 dB | 167.4%, 73 extra | 47.8%, 18 extra | **2.2%, 0 extra** |
| others in pauses, −4 dB | 169.6%, 74 extra | 32.6%, 14 extra | **13.0%, 5 extra** |
| others talk first | 319.4%, 93 extra | 119.4%, 33 extra | 119.4%, 32 extra |
| chatter −15 dB | **10.9%, 1 extra** | 15.2%, 0 extra | 15.2%, 0 extra |

(The first-version column is after dip depth and the takeover margin. An earlier run without them
dropped most of your speech at −4 dB: 84.8% WER.) The middle column's leftovers came from windows
left with a sliver of your speech (0.3–0.7 s) at an edge after the other voice was silenced. From
that sliver the model invented whole sentences, or wrote "⁇" until its length limit (one window
took 14.5 s). Skipping such windows fixed it. Windows that are all someone else's take 0.05 s
instead of about 2 s.

**Remaining limits.**
- **Learning.** Until some voice has 4 s of speech, everything is captioned. The first three
  sentences in "others first" came through.
- **Talking at the same time.** Chatter under your voice lowers your similarity (0.09–0.2 on those
  pieces, the same range as other voices), so 8–10% of your speech was silenced: WER 10.9% → 15.2%.
- **Synthetic voices** are more consistent than real ones. **Not yet tested with real people in a
  room.**

## Gemini alone, without Omnilingual (2 Dec, tried and dropped)

**Outcome.** The user tried it and went back to Omnilingual with Gemini correcting the text: too expensive. The code was removed. It is in
commit `c37d9c8` (`transcript-audio.js`, `client/meeting-speech.js`, `TRANSCRIPTION_ENGINE`).

**What it did.** `TRANSCRIPTION_ENGINE=gemini`: each 4 s window went as audio through the meeting server to `gemini-3.5-flash-lite`
(`transcript-audio.js`), which heard the speech and knew the last captions, so there was no separate correction and nothing
to install. The voice filter didn't run (it is part of the local service). The volume gate and loop cut in the page still did.

**First look only.** The benchmark was stopped at the user's request, so these are single runs:
- **Arabic recording** (`arabic-msa.wav`, 22 s in one clip): `gemini-3.5-flash-lite` and `gemini-3.5-transcribe` both wrote
  every word correctly. `gemini-3.8-flash` answered 503.
- **Others in pauses, −10 dB:** 4 s windows 43.5% WER with 18 extra words (two sentences of the others, from windows where only
  they talk). With Omnilingual and the voice filter it was 2.2% with 0 extra, and with the filter off 167.4% with 73 extra. 8 s windows
  56.5% with 1 extra, but much of the participant's own speech was missing, so 4 s windows are used.
- **Others in pauses, −4 dB,** 4 s windows: again two of the others' sentences came through (not scored). 1.1–1.6 s a window,
  544 input and 7 output tokens on average, which is about $0.0002 a window on a paid key ($0.30 and $2.50 per million).
- Not run: the other two scenarios, noise, Lebanese dialect, real voices, the live page.

## Files changed

| File | Change |
| --- | --- |
| `speech/service.py` | default model `omniASR_LLM_1B_v2` (23 Nov), then `omniASR_LLM_300M_v2` (25 Nov), then `omniASR_LLM_1B_v2` again (25 Nov); turns on the reorder skip for LLM models |
| `speech/recognition.py` | `skip_identity_reorder()` |
| `speech/benchmark.py` | new: speed benchmark used for the tables above (`--seconds`, `--overlap`, `--save`) |
| `speech/README.md`, `README.md` | default model, download sizes, disk space, measured speeds |
| `client/local-speech.js` | "still loading" message gives the new download size |
| `public/speech-buffer.js` | 4-second windows with 1-second overlap when speech runs on (was: up to 8 s, no overlap) |
| `client/transcript-merge.js` | new: joins overlapping windows' text without repeating words; later: Arabic spelling variants, letter comparison, keeps everything when nothing lines up |
| `client/transcription.js` | joins each window's text before sending it; caption time spans only the new part; queue of 120 windows |
| `scripts/merge-windows.mjs` | new: joins `benchmark.py --save` output like the page and scores it (word and character error rate, Arabic-aware normalization; reference text or a `.txt` file) |
| `tests/speech-buffer.test.mjs`, `tests/transcript-merge.test.mjs`, `scripts/transcription.mjs` | tests for the windows and the joining |
| `transcript-correction.js` | new (26 Nov): optional Gemini clean-up of recognized text; keeps the original on failure, timeout or a big rewrite. Not used by the meeting yet |
| `scripts/speech-windows.mjs` | new: cuts a WAV into the page's windows, optionally adds seeded white noise, recognizes them with the running service, saves `--save`-format JSON |
| `scripts/merge-windows.mjs` | `--correct`, `--language`, `--model`, `--glossary`: also scores the Gemini-corrected text |
| `tests/transcript-correction.test.mjs` | new: request contents and the keep-the-original rules, with a fake Gemini |
| `.env.example` | `GEMINI_API_KEY` (optional) |
| `transcription.js` | 1 Dec: holds each caption until Gemini corrects it (earlier captions as context) and shares only the corrected text, or the recognized text if correction fails; Stop waits for corrections; per-minute call budget (`createCallBudget`); 429 pause |
| `transcript-correction.js` | 1 Dec: context as speaker lines, `continues` (leave the sentence open, drop punctuation at the cut), `retryAfterMs` from 429 answers, `api` option for tests |
| `server.js` | 1 Dec: turns correction on when `GEMINI_API_KEY` is set (`CAPTION_CORRECTION_MODEL`, `CAPTION_CORRECTION_RPM`, `CAPTION_CORRECTION=off`); 4 s timeout |
| `client/transcription.js`, `public/index.html` | 1 Dec: send language and `continues`; keep the reader's scroll position; Gemini notice in the consent dialog and the captions panel |
| `scripts/merge-windows.mjs` | 1 Dec: `--live`, `--context-lines`, `--every`: piece-by-piece correction as the server does it |
| `tests/transcription.test.mjs`, `tests/transcript-correction.test.mjs`, `scripts/transcription.mjs` | 1 Dec: correction wiring, context, call budget, 429, browser check with a fake Gemini |
| `README.md` | 1 Dec: caption correction settings |
| `transcript-correction.js` | 1 Dec, later: background-aware prompt, `[OMIT]` answer (`omitted`) |
| `client/transcription.js` | 1 Dec, later: `paragraphs()`: one paragraph per uninterrupted speaker, on screen and in TXT |
| `transcription.js` | 1 Dec, later: omitted captions are dropped; context joins each speaker's run into one line |
| `client/speech-filter.js` | new (1 Dec): volume gate against background talkers, loop cut |
| `client/transcription.js`, `scripts/merge-windows.mjs` | 1 Dec: use the volume gate and loop cut; captions panel counts left-out segments |
| `tests/speech-filter.test.mjs` | new: speech level, volume gate, loop cut |
| `speech/speaker.py`, `speech/test_speaker.py` | new (2 Dec): voice filter (ECAPA-TDNN voice groups, loudest and clearest = you) and its tests |
| `speech/service.py`, `speech/recognition.py` | 2 Dec: voice filter before recognition (`--no-voice-filter`), `X-Speech-Session`, `otherVoiceSeconds` in answers and the log; `recognize(prepare=)`; recognition errors no longer reported as "Invalid WAV" |
| `client/local-speech.js`, `client/transcription.js` | 2 Dec: `recognize()` with the transcription id as session (only to services with the filter); captions panel counts seconds of other voices left out |
| `speech/voice_mix.py`, `scripts/speech-windows.mjs` | new (2 Dec): synthetic room meetings and their scoring; per-run session |
| `speech/requirements.txt` | 2 Dec: `speechbrain==1.1.2` |

## Reproducing

Voice filter (from `speech/`; the full run needs a service started with the filter, then another with `--no-voice-filter`):

```sh
../.venv-omniasr/bin/python voice_mix.py build
../.venv-omniasr/bin/python voice_mix.py check [--keep 0.25 --takeover-db 3]   # filter only, no speech model, ~1 min
../.venv-omniasr/bin/python voice_mix.py run --label filter-on --url http://127.0.0.1:8765
```

```sh
cd speech
../.venv-omniasr/bin/python benchmark.py --model omniASR_CTC_300M_v2
../.venv-omniasr/bin/python benchmark.py --model omniASR_LLM_1B_v2 --no-skip-reorder
../.venv-omniasr/bin/python benchmark.py --model omniASR_LLM_1B_v2
../.venv-omniasr/bin/python benchmark.py --model omniASR_LLM_300M_v2
```

Overlapping windows, joined and scored (`$S` is the test sentence):

```sh
cd speech
../.venv-omniasr/bin/python benchmark.py --model omniASR_CTC_300M_v2 --seconds 4 --overlap 1 --segments 8 --repeats 1 --save windows.json
cd ..
S="we are testing the meeting transcription system every participant runs the speech model on their own computer"
node scripts/merge-windows.mjs speech/windows.json "$S $S $S we are testing the meeting transcription system every participant runs the speech model on their own"
```

Arabic test recording and scoring (from the repository root):

```sh
D=data/transcription-test
say -v Majed -r 160 -o $D/arabic-msa.aiff "$(cat $D/arabic-msa.txt)"
afconvert -f WAVE -d LEI16@16000 -c 1 $D/arabic-msa.aiff $D/arabic-msa.wav
cd speech
../.venv-omniasr/bin/python benchmark.py --model omniASR_LLM_1B_v2 --language arb_Arab --wav ../$D/arabic-msa.wav --seconds 4 --overlap 1 --segments 7 --repeats 1 --save ../$D/arabic-1B.json
cd ..
node scripts/merge-windows.mjs $D/arabic-1B.json $D/arabic-msa.txt
```

(The recording used here was made from the same sentences with punctuation, which only changes the
pauses.)

Gemini clean-up (needs `GEMINI_API_KEY` in `.env` and `npm run speech` running; from the
repository root, lid open):

```sh
D=data/transcription-test
node scripts/speech-windows.mjs $D/arabic-msa.wav $D/arabic-noise-0.json --language arb_Arab --snr 0
node --env-file=.env scripts/merge-windows.mjs $D/arabic-noise-0.json $D/arabic-msa.txt --correct --language arb_Arab --model gemini-3.1-flash-lite
# piece by piece, as the meeting server does it (0 for no context)
node --env-file=.env scripts/merge-windows.mjs $D/arabic-noise-0.json $D/arabic-msa.txt --correct --live --context-lines 8 --language arb_Arab
```

Live test, with the service started on port 8766 (`npm run speech -- --port 8766`):

```sh
LOCAL_SPEECH_URL=http://127.0.0.1:8766 SPEECH_EXPECT_WORDS=meeting,transcription,participant,computer npm run test:transcription-real
```
