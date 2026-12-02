# Graph Report - fyp-streaming  (2026-12-02)

## Corpus Check
- 145 files · ~124,549 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 45 file(s) not represented in the graph (top: .gz 35, .csv 5, (none) 4)

## Summary
- 1095 nodes · 2182 edges · 65 communities (48 shown, 17 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 82 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c37d9c8a`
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
- speech-windows.mjs
- package.json
- dsp.js
- audio-processing.mjs
- meanSquare
- re
- ref_node_assert
- FYP Streaming Lab
- ref_node_fs
- Speech model experiments: Omnilingual ASR on a participant's laptop
- streaming
- ref_node_fs
- home.js
- setupRecording
- SpeechBuffer
- devDependencies
- worker.js
- call-bench/main.js
- overlay.js
- ref_node_test
- call-bench-ours.mjs
- transcription.mjs
- Local transcription (Omnilingual ASR)
- audio-doubletalk.test.mjs
- setupWhiteboard
- FYP_Streaming_Initial_Evaluation_7c868b3e.md
- auth-entry.js
- README.md
- OursProcessor
- Audio processing
- express
- Results
- Same-Wi-Fi demo
- PcmRecorder
- Streaming evaluation
- normalize_words
- services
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
5. `powerDb()` - 21 edges
6. `createAuth()` - 21 edges
7. `setupTranscription()` - 20 edges
8. `main()` - 19 edges
9. `Voices` - 18 edges
10. `recordTake()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `Files changed` --references--> `paragraphs()`  [INFERRED]
  speech/MODEL-EXPERIMENTS.md → client/transcription.js
- `Files changed` --references--> `createCallBudget()`  [INFERRED]
  speech/MODEL-EXPERIMENTS.md → transcription.js
- `Noise benchmark: Browser against Ours` --references--> `babble()`  [INFERRED]
  README.md → scripts/audio-bench.mjs
- `Noise benchmark: Browser against Ours` --references--> `fan()`  [INFERRED]
  README.md → scripts/audio-bench.mjs
- `Noise benchmark: Browser against Ours` --references--> `keyboard()`  [INFERRED]
  README.md → scripts/audio-bench.mjs

## Import Cycles
- None detected.

## Communities (65 total, 17 thin omitted)

### Community 0 - "client/main.js"
Cohesion: 0.06
Nodes (84): addChat(), annotateAdd(), annotateFlush(), annotatePoint(), annotationClear(), annotationRemote(), annotationRemove(), annotations (+76 more)

### Community 1 - "setupAudioProcessing"
Cohesion: 0.09
Nodes (36): CALL_PAGE, createAudioTest(), csp(), PAGE, ms(), setupAudioProcessing(), build(), capture() (+28 more)

### Community 2 - "call_bench_score.py"
Cohesion: 0.11
Nodes (22): align(), chart(), db(), fmt(), frames(), main(), mean(), read() (+14 more)

### Community 3 - "audio-bench.mjs"
Cohesion: 0.05
Nodes (39): decodeWav(), SCRIPT, Noise benchmark: Browser against Ours, activePower(), BABBLE, babble(), CAPTURE, conditions (+31 more)

### Community 4 - "Voices"
Cohesion: 0.10
Nodes (10): context(), levels(), pieces(), SpeakerFilter, unit(), Voices, FilterTests, PieceTests (+2 more)

### Community 5 - "auth.js"
Cohesion: 0.13
Nodes (19): cookieValue(), createAuth(), getSession(), issueSession(), passwordHash(), passwordKey(), passwordMatches(), revoke() (+11 more)

### Community 6 - "audio-test/main.js"
Cohesion: 0.12
Nodes (35): encodeWav(), frameLevels(), rmsDbfs(), buildTakes(), capture(), cell(), closeCapture(), concat() (+27 more)

### Community 8 - "recognize"
Cohesion: 0.07
Nodes (15): Speed-up attempts on LLM 1B, host_allowed(), language_hint(), origin_allowed(), recognize(), skip_identity_reorder(), Handler, load() (+7 more)

### Community 9 - "setupTranscription"
Cohesion: 0.10
Nodes (34): createLocalSpeech(), speechProblem(), collapseLoops(), createLevelGate(), MAX_WORDS_PER_SECOND, speechLevel(), word(), continuation() (+26 more)

### Community 10 - "scripts"
Cohesion: 0.06
Nodes (32): scripts, audio:bench, audio:bench:install, audio:models, build, call:bench:make, call:bench:ours, call:bench:score (+24 more)

### Community 11 - "overlay/main.js"
Cohesion: 0.10
Nodes (26): { app, BrowserWindow, ipcMain, screen, globalShortcut }, applyMouse(), createWindow(), hide(), ORIGINS, path, setPen(), show() (+18 more)

### Community 12 - "audio-dsp.test.mjs"
Cohesion: 0.14
Nodes (15): RESAMPLE_DELAY_48K, summarize(), DTLN_BLOCK, DTLN_DELAY_SAMPLES, DTLN_RATE, DTLN_SHIFT, AEC_STAGE_DELAY_48K, CAPTION_HOLD_S (+7 more)

### Community 13 - ".step"
Cohesion: 0.14
Nodes (6): DelayLine, SampleFifo, Upsampler, History, OursEngine, run()

### Community 14 - "server.js"
Cohesion: 0.06
Nodes (52): PRIVATE_MAX, privateMessage(), summary(), createRoomRecording(), maybeStart(), stop(), edits(), joined (+44 more)

### Community 15 - "voice_mix.py"
Cohesion: 0.18
Nodes (10): active_rms(), build(), check(), errors(), read(), room(), run(), say() (+2 more)

### Community 17 - "speech-windows.mjs"
Cohesion: 0.18
Nodes (6): overlap, { positionals: [input, output], values: opts }, samples, session, size, windows

### Community 18 - "package.json"
Cohesion: 0.13
Nodes (18): dependencies, express@^5.1.0, google-auth-library@11.3.4, @litertjs/core@2.6.0, mediasoup@^3.19.0, mediasoup-client@^3.18.0, ws@^8.18.0, engines (+10 more)

### Community 19 - "dsp.js"
Cohesion: 0.14
Nodes (13): bessel0(), designLowpass(), erleDb(), fftCache, fftInPlace(), fftTables(), lowpass, normalizeWords() (+5 more)

### Community 20 - "audio-processing.mjs"
Cohesion: 0.20
Nodes (10): normalize(), pinkNoise(), random(), resonator(), speechLikeClip(), VOWELS, addNoise(), errors (+2 more)

### Community 21 - "meanSquare"
Cohesion: 0.22
Nodes (12): Downsampler, estimateDelay(), meanSquare(), powerDb(), speechToNoise(), doubleTalkLevels(), analyseDoubleTalk(), echoPresence() (+4 more)

### Community 23 - "ref_node_assert"
Cohesion: 0.16
Nodes (11): playwright, headers, errors, pages, errors, headers, errors, headers (+3 more)

### Community 24 - "FYP Streaming Lab"
Cohesion: 0.13
Nodes (15): Accounts, Google and guest entry, Active speaker, Automated local measurements, Enable Google on the Dubai server, Evaluation coverage, FYP Streaming Lab, Isolated Linux network experiments, Meeting controls (+7 more)

### Community 25 - "ref_node_fs"
Cohesion: 0.18
Nodes (4): files, option, root, WA

### Community 26 - "Speech model experiments: Omnilingual ASR on a participant's laptop"
Cohesion: 0.13
Nodes (15): Accuracy, Back to LLM 1B, and a first Arabic test (25 Nov), Background-aware prompt and one paragraph per speaker (1 Dec), Background talkers and recognizer loops (1 Dec), Conclusions so far, Gemini alone, without Omnilingual (2 Dec, tried and dropped), Gemini clean-up after recognition (26 Nov), Gemini correction in the live meeting (1 Dec) (+7 more)

### Community 27 - "streaming"
Cohesion: 0.15
Nodes (12): ANNOUNCED_ADDRESS, APP_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, services, streaming, build, environment (+4 more)

### Community 28 - "ref_node_fs"
Cohesion: 0.12
Nodes (10): errors, errors, headers, browserArgs, checks, contexts, count, errors (+2 more)

### Community 29 - "home.js"
Cohesion: 0.35
Nodes (11): api(), date(), feedback(), init(), meetings, openMeeting(), refresh(), render() (+3 more)

### Community 30 - "setupRecording"
Cohesion: 0.30
Nodes (5): setupRecording(), consent(), render(), update(), MeetingRecorder

### Community 31 - "SpeechBuffer"
Cohesion: 0.26
Nodes (4): OVERLAP_BLOCKS, SpeechBuffer, WINDOW_BLOCKS, SpeechCapture

### Community 32 - "devDependencies"
Cohesion: 0.50
Nodes (4): devDependencies, esbuild@^0.25.0, playwright@^1.56.0, esbuild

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
Cohesion: 0.18
Nodes (8): panel, peers, rooms, server, sockets, guest, owner, createWhiteboard()

### Community 37 - "call-bench-ours.mjs"
Cohesion: 0.18
Nodes (7): folder, meta, modes, recordings, root, score, scored

### Community 38 - "transcription.mjs"
Cohesion: 0.10
Nodes (12): compose, profiles, gemini, geminiRequests, languages, origins, expected, send() (+4 more)

### Community 39 - "Local transcription (Omnilingual ASR)"
Cohesion: 0.20
Nodes (10): Checks, Install (once per computer), Languages, Local transcription (Omnilingual ASR), Meeting behaviour and limits, Models, Start, Voice filter (+2 more)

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

### Community 51 - "Audio processing"
Cohesion: 0.29
Nodes (7): Audio processing, Call benchmark: Zoom, Meet and Teams against this app, Known limits, Licences, Setting up the models, Test page, Validation

### Community 52 - "express"
Cohesion: 0.26
Nodes (8): express, createRoomAccess(), authorize(), owner(), token(), unavailable(), harness(), identity()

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
Cohesion: 0.25
Nodes (4): recognise(), normalize_words(), transcribe(), wer()

### Community 59 - "services"
Cohesion: 0.50
Nodes (3): services, streaming, cap_add

## Knowledge Gaps
- **17 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Files changed` connect `setupTranscription` to `recognize`, `Speech model experiments: Omnilingual ASR on a participant's laptop`?**
  _High betweenness centrality (0.303) - this node is a cross-community bridge._
- **Should `client/main.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05541368743615935 - nodes in this community are weakly interconnected._
- **Why does `createCallBudget()` connect `setupTranscription` to `server.js`?**
  _High betweenness centrality (0.158) - this node is a cross-community bridge._
- **Should `setupAudioProcessing` be split into smaller, more focused modules?**
  _Cohesion score 0.09013605442176871 - nodes in this community are weakly interconnected._
- **Why does `skip_identity_reorder()` connect `recognize` to `benchmark.py`, `setupTranscription`?**
  _High betweenness centrality (0.141) - this node is a cross-community bridge._
- **Should `call_bench_score.py` be split into smaller, more focused modules?**
  _Cohesion score 0.1109936575052854 - nodes in this community are weakly interconnected._
- **Should `audio-bench.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.0549645390070922 - nodes in this community are weakly interconnected._