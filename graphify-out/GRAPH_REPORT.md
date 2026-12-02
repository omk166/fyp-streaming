# Graph Report - fyp-streaming  (2026-12-02)

## Corpus Check
- 147 files · ~126,929 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 45 file(s) not represented in the graph (top: .gz 35, .csv 5, (none) 4)

## Summary
- 1111 nodes · 2218 edges · 72 communities (56 shown, 16 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 82 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c7b0b049`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- client/main.js
- setupAudioProcessing
- call_bench_score.py
- audio-bench.mjs
- Voices
- auth.js
- audio-test/main.js
- json
- recognize
- setupTranscription
- scripts
- overlay/main.js
- audio-dsp.test.mjs
- .step
- server.js
- voice_mix.py
- service.py
- speech-windows.mjs
- package.json
- dsp.js
- audio-processing.mjs
- meanSquare
- transcription.js
- ref_node_assert
- FYP Streaming Lab
- ref_node_fs
- Speech model experiments: Omnilingual ASR on a participant's laptop
- streaming
- playwright
- home.js
- setupRecording
- SpeechBuffer
- merge-windows.mjs
- worker.js
- call-bench/main.js
- overlay.js
- ref_node_test
- call-bench-ours.mjs
- transcription-real.mjs
- Local transcription (Omnilingual ASR)
- transcript-correction.js
- transcript-merge.js
- audio-doubletalk.test.mjs
- setupWhiteboard
- FYP_Streaming_Initial_Evaluation_7c868b3e.md
- auth-entry.js
- smoke.mjs
- transcription.mjs
- README.md
- chat.test.mjs
- OursProcessor
- Audio processing
- whiteboard-ui.mjs
- Results
- Same-Wi-Fi demo
- recording.mjs
- PcmRecorder
- Streaming evaluation
- normalize_words
- services
- netem.mjs
- artifacts/README.md
- RESULTS.md
- VALIDATION.md
- CLAUDE.md
- setup.sh
- NEXT_TESTS.md
- overlay/README.md
- install.sh
- start.sh

## God Nodes (most connected - your core abstractions)
1. `scripts` - 32 edges
2. `join()` - 29 edges
3. `meanSquare()` - 24 edges
4. `setupAudioProcessing()` - 22 edges
5. `setupTranscription()` - 22 edges
6. `createAuth()` - 21 edges
7. `powerDb()` - 21 edges
8. `main()` - 19 edges
9. `recordTake()` - 18 edges
10. `Voices` - 18 edges

## Surprising Connections (you probably didn't know these)
- `Files changed` --references--> `paragraphs()`  [INFERRED]
  speech/MODEL-EXPERIMENTS.md → client/transcription.js
- `Noise benchmark: Browser against Ours` --references--> `babble()`  [INFERRED]
  README.md → scripts/audio-bench.mjs
- `Noise benchmark: Browser against Ours` --references--> `keyboard()`  [INFERRED]
  README.md → scripts/audio-bench.mjs
- `Noise benchmark: Browser against Ours` --references--> `fan()`  [INFERRED]
  README.md → scripts/audio-bench.mjs
- `Files changed` --references--> `createCallBudget()`  [INFERRED]
  speech/MODEL-EXPERIMENTS.md → transcription.js

## Import Cycles
- None detected.

## Communities (72 total, 16 thin omitted)

### Community 0 - "client/main.js"
Cohesion: 0.06
Nodes (84): addChat(), annotateAdd(), annotateFlush(), annotatePoint(), annotationClear(), annotationRemote(), annotationRemove(), annotations (+76 more)

### Community 1 - "setupAudioProcessing"
Cohesion: 0.09
Nodes (37): CALL_PAGE, createAudioTest(), csp(), PAGE, ms(), setupAudioProcessing(), build(), capture() (+29 more)

### Community 2 - "call_bench_score.py"
Cohesion: 0.10
Nodes (23): align(), chart(), db(), fmt(), frames(), main(), mean(), read() (+15 more)

### Community 3 - "audio-bench.mjs"
Cohesion: 0.06
Nodes (38): decodeWav(), SCRIPT, Noise benchmark: Browser against Ours, activePower(), BABBLE, babble(), CAPTURE, conditions (+30 more)

### Community 4 - "Voices"
Cohesion: 0.10
Nodes (11): context(), levels(), embed(), pieces(), SpeakerFilter, unit(), Voices, FilterTests (+3 more)

### Community 5 - "auth.js"
Cohesion: 0.10
Nodes (26): cookieValue(), createAuth(), getSession(), issueSession(), passwordHash(), passwordKey(), passwordMatches(), revoke() (+18 more)

### Community 6 - "audio-test/main.js"
Cohesion: 0.12
Nodes (33): encodeWav(), frameLevels(), buildTakes(), capture(), cell(), closeCapture(), concat(), doubleTalkTest() (+25 more)

### Community 7 - "json"
Cohesion: 0.10
Nodes (4): queue(), scrub(), measurements(), percentile()

### Community 8 - "recognize"
Cohesion: 0.11
Nodes (8): host_allowed(), language_hint(), origin_allowed(), recognize(), Handler, speech_only(), Pipeline, RecognitionTests

### Community 9 - "setupTranscription"
Cohesion: 0.13
Nodes (27): createLocalSpeech(), speechProblem(), collapseLoops(), createLevelGate(), MAX_WORDS_PER_SECOND, speechLevel(), word(), correctionNotice() (+19 more)

### Community 10 - "scripts"
Cohesion: 0.06
Nodes (32): scripts, audio:bench, audio:bench:install, audio:models, build, call:bench:make, call:bench:ours, call:bench:score (+24 more)

### Community 11 - "overlay/main.js"
Cohesion: 0.10
Nodes (26): { app, BrowserWindow, ipcMain, screen, globalShortcut }, applyMouse(), createWindow(), hide(), ORIGINS, path, setPen(), show() (+18 more)

### Community 12 - "audio-dsp.test.mjs"
Cohesion: 0.12
Nodes (17): RESAMPLE_DELAY_48K, summarize(), DTLN_BLOCK, DTLN_DELAY_SAMPLES, DTLN_RATE, DTLN_SHIFT, DtlnAec, AEC_STAGE_DELAY_48K (+9 more)

### Community 13 - ".step"
Cohesion: 0.14
Nodes (5): DelayLine, SampleFifo, Upsampler, History, OursEngine

### Community 14 - "server.js"
Cohesion: 0.14
Nodes (20): action(), app, auth, broadcast(), clearStrokes(), clearTarget(), correctionBudget, creating (+12 more)

### Community 15 - "voice_mix.py"
Cohesion: 0.16
Nodes (11): load_embedder(), active_rms(), build(), check(), errors(), read(), room(), run() (+3 more)

### Community 16 - "service.py"
Cohesion: 0.12
Nodes (5): Speed-up attempts on LLM 1B, skip_identity_reorder(), load(), pick_device(), pick_dtype()

### Community 17 - "speech-windows.mjs"
Cohesion: 0.12
Nodes (17): gemini(), local(), merger, overlap, { positionals: [input, output], values: opts }, samples, session, size (+9 more)

### Community 18 - "package.json"
Cohesion: 0.13
Nodes (18): dependencies, express@^5.1.0, google-auth-library@11.3.4, @litertjs/core@2.6.0, mediasoup@^3.19.0, mediasoup-client@^3.18.0, ws@^8.18.0, engines (+10 more)

### Community 19 - "dsp.js"
Cohesion: 0.16
Nodes (12): bessel0(), designLowpass(), erleDb(), fftCache, fftInPlace(), fftTables(), lowpass, normalizeWords() (+4 more)

### Community 20 - "audio-processing.mjs"
Cohesion: 0.17
Nodes (12): startNoise(), averageTo16k(), normalize(), pinkNoise(), random(), resonator(), speechLikeClip(), VOWELS (+4 more)

### Community 21 - "meanSquare"
Cohesion: 0.28
Nodes (13): Downsampler, estimateDelay(), meanSquare(), powerDb(), rmsDbfs(), speechToNoise(), doubleTalkLevels(), analyseDoubleTalk() (+5 more)

### Community 22 - "transcription.js"
Cohesion: 0.19
Nodes (12): createRoomRecording(), maybeStart(), stop(), room(), fixture(), CORRECTION_LANGUAGES, createTranscription(), correct() (+4 more)

### Community 23 - "ref_node_assert"
Cohesion: 0.18
Nodes (8): headers, errors, pages, errors, headers, createTestRoom(), errors, send()

### Community 24 - "FYP Streaming Lab"
Cohesion: 0.13
Nodes (15): Accounts, Google and guest entry, Active speaker, Automated local measurements, Enable Google on the Dubai server, Evaluation coverage, FYP Streaming Lab, Isolated Linux network experiments, Meeting controls (+7 more)

### Community 25 - "ref_node_fs"
Cohesion: 0.14
Nodes (5): files, option, root, WA, root

### Community 26 - "Speech model experiments: Omnilingual ASR on a participant's laptop"
Cohesion: 0.13
Nodes (15): Accuracy, Back to LLM 1B, and a first Arabic test (25 Nov), Background-aware prompt and one paragraph per speaker (1 Dec), Background talkers and recognizer loops (1 Dec), Conclusions so far, Gemini alone, without Omnilingual (2 Dec, for the user to try), Gemini clean-up after recognition (26 Nov), Gemini correction in the live meeting (1 Dec) (+7 more)

### Community 27 - "streaming"
Cohesion: 0.15
Nodes (12): ANNOUNCED_ADDRESS, APP_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, services, streaming, build, environment (+4 more)

### Community 28 - "playwright"
Cohesion: 0.17
Nodes (8): devDependencies, esbuild@^0.25.0, playwright@^1.56.0, esbuild, playwright, errors, errors, headers

### Community 29 - "home.js"
Cohesion: 0.31
Nodes (12): api(), date(), feedback(), init(), meetings, openMeeting(), refresh(), render() (+4 more)

### Community 30 - "setupRecording"
Cohesion: 0.30
Nodes (5): setupRecording(), consent(), render(), update(), MeetingRecorder

### Community 31 - "SpeechBuffer"
Cohesion: 0.30
Nodes (4): OVERLAP_BLOCKS, SpeechBuffer, WINDOW_BLOCKS, SpeechCapture

### Community 32 - "merge-windows.mjs"
Cohesion: 0.21
Nodes (10): edits(), joined, merger, normalize(), { positionals: [windowsFile, referenceArg], values: opts }, score(), shown, windows (+2 more)

### Community 33 - "worker.js"
Cohesion: 0.27
Nodes (8): createDeepFilter(), DF_RATE, glue(), createLiteRtModels(), createEngine(), fetchBytes(), load(), queue

### Community 34 - "call-bench/main.js"
Cohesion: 0.35
Nodes (8): checkDevices(), fail(), minutes(), setStatus(), start(), stereoWav(), toPcm(), updateStart()

### Community 35 - "overlay.js"
Cohesion: 0.25
Nodes (10): bar, board, ctx, finish(), flush(), paint(), queue(), redraw() (+2 more)

### Community 36 - "ref_node_test"
Cohesion: 0.20
Nodes (3): guest, owner, createWhiteboard()

### Community 37 - "call-bench-ours.mjs"
Cohesion: 0.18
Nodes (7): folder, meta, modes, recordings, root, score, scored

### Community 38 - "transcription-real.mjs"
Cohesion: 0.24
Nodes (3): expected, send(), wav

### Community 39 - "Local transcription (Omnilingual ASR)"
Cohesion: 0.20
Nodes (10): Checks, Install (once per computer), Languages, Local transcription (Omnilingual ASR), Meeting behaviour and limits, Models, Start, Voice filter (+2 more)

### Community 40 - "transcript-correction.js"
Cohesion: 0.38
Nodes (7): CORRECTION_INSTRUCTIONS, correctionRequest(), createCorrector(), OMIT, plain(), wordEdits(), words()

### Community 41 - "transcript-merge.js"
Cohesion: 0.42
Nodes (7): continuation(), createMerger(), distance(), endingDistance(), normal(), sameWord(), overlap

### Community 42 - "audio-doubletalk.test.mjs"
Cohesion: 0.43
Nodes (5): DOUBLE_TALK, doubleTalkSeconds(), gateFarEnd(), rng(), take()

### Community 43 - "setupWhiteboard"
Cohesion: 0.46
Nodes (7): setupWhiteboard(), cancel(), draw(), open(), paint(), point(), update()

### Community 44 - "FYP_Streaming_Initial_Evaluation_7c868b3e.md"
Cohesion: 0.25
Nodes (7): Controlled Linux media-network experiments, Environment and method, Evidence and reproduction, Functional checks and run outcomes, Limitations and pending experiments, Measured figures and screenshots, Results

### Community 45 - "auth-entry.js"
Cohesion: 0.29
Nodes (6): feedback(), messages, params, room, select(), tabs

### Community 46 - "smoke.mjs"
Cohesion: 0.25
Nodes (7): browserArgs, checks, contexts, count, errors, pages, seconds

### Community 47 - "transcription.mjs"
Cohesion: 0.25
Nodes (6): gemini, geminiRequests, languages, origins, send(), sessions

### Community 49 - "chat.test.mjs"
Cohesion: 0.43
Nodes (5): PRIVATE_MAX, privateMessage(), summary(), peer(), setup()

### Community 51 - "Audio processing"
Cohesion: 0.29
Nodes (7): Audio processing, Call benchmark: Zoom, Meet and Teams against this app, Known limits, Licences, Setting up the models, Test page, Validation

### Community 52 - "whiteboard-ui.mjs"
Cohesion: 0.29
Nodes (5): panel, peers, rooms, server, sockets

### Community 53 - "Results"
Cohesion: 0.29
Nodes (7): Benchmark (model only, `speech/benchmark.py`), Heat, Live test (whole system: Chrome, meeting page, local service), Overlapping 4-second windows (adopted), Results, Segment length: 1 s instead of 8 s, Where the LLM model's time goes

### Community 54 - "Same-Wi-Fi demo"
Cohesion: 0.33
Nodes (5): 1. Find the server address, 2. Create and trust HTTPS certificates, 3. Allow the two ports, 4. Start and rehearse, Same-Wi-Fi demo

### Community 57 - "Streaming evaluation"
Cohesion: 0.40
Nodes (4): Deliverables, Inputs needed, Run protocol, Streaming evaluation

### Community 58 - "normalize_words"
Cohesion: 0.40
Nodes (3): recognise(), normalize_words(), wer()

### Community 59 - "services"
Cohesion: 0.50
Nodes (3): services, streaming, cap_add

## Knowledge Gaps
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Files changed` connect `setupTranscription` to `recognize`, `service.py`, `Speech model experiments: Omnilingual ASR on a participant's laptop`?**
  _High betweenness centrality (0.300) - this node is a cross-community bridge._
- **Should `client/main.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05541368743615935 - nodes in this community are weakly interconnected._
- **Why does `createCallBudget()` connect `setupTranscription` to `server.js`, `transcription.js`?**
  _High betweenness centrality (0.164) - this node is a cross-community bridge._
- **Should `setupAudioProcessing` be split into smaller, more focused modules?**
  _Cohesion score 0.08816326530612245 - nodes in this community are weakly interconnected._
- **Why does `skip_identity_reorder()` connect `service.py` to `recognize`, `setupTranscription`?**
  _High betweenness centrality (0.147) - this node is a cross-community bridge._
- **Should `call_bench_score.py` be split into smaller, more focused modules?**
  _Cohesion score 0.1036077705827937 - nodes in this community are weakly interconnected._
- **Should `audio-bench.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.05858585858585859 - nodes in this community are weakly interconnected._