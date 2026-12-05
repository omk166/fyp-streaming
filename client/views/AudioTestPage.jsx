export function AudioTestPage() {
  return (
    <>
      <main>
        <p>
          <a href="/">&larr; Home</a>
        </p>
        <h1>Audio test: Off, Browser and Ours</h1>
        <p>
          Compare the three microphone processing modes on this computer.{' '}
          <strong>All audio stays in this browser.</strong> Nothing is uploaded unless you press the button in
          step 3, which says what it sends first.
        </p>
        <section className="panel" aria-labelledby="setupHeading">
          <h2 id="setupHeading">Setup</h2>
          <fieldset>
            <legend>Switches used for Browser and Ours (same meaning as in the meeting)</legend>
            <label>
              <input type="checkbox" id="echoSwitch" defaultChecked /> Echo cancellation
            </label>
            <label>
              <input type="checkbox" id="noiseSwitch" defaultChecked /> Noise suppression
            </label>
          </fieldset>
          <p className="note">
            Off always sends the unprocessed microphone. Ours = DTLN-aec 128 (echo) then DeepFilterNet3 (noise),
            running in this browser. Use the same microphone, position and volume for every mode.
          </p>
          <p id="capability" className="note" role="status"></p>
          <p id="status" role="status">
            Ready.
          </p>
          <p id="error" className="error" role="alert"></p>
        </section>

        <section className="panel" aria-labelledby="scriptHeading">
          <h2 id="scriptHeading">Script</h2>
          <p className="note">
            Each recording starts with 3 seconds of silence (to measure the room's noise), then read this aloud
            at a normal pace:
          </p>
          <p id="script" className="script"></p>
        </section>

        <section className="panel" aria-labelledby="abHeading">
          <h2 id="abHeading">1 · A/B recording (and noise test)</h2>
          <p className="note">
            Record the script once per mode, then play the clips back side by side. For the noise test, either
            record in your own noisy room, or tick the box to play a noise clip through your speakers while you
            read (it is not part of any echo reference, so it is treated like room noise).
          </p>
          <label>
            <input type="checkbox" id="noiseClip" /> Play a noise clip through the speakers while recording
          </label>
          <label>
            Noise level{' '}
            <select id="noiseLevel" defaultValue={'-28'}>
              <option value="-35">Quiet</option>
              <option value="-28">Medium</option>
              <option value="-20">Loud</option>
            </select>
          </label>
          <div className="takes" id="takes"></div>
        </section>

        <section className="panel" aria-labelledby="echoHeading">
          <h2 id="echoHeading">2 · Echo test</h2>
          <p className="warn">
            <strong>Use speakers, not headphones.</strong> The test plays a generated speech-like clip through
            your speakers as if it came from another participant (through a local WebRTC connection), while you
            stay completely silent. It records the microphone in each mode and reports how much of the echo
            remains. Keep the volume the same for all three runs (about 35 seconds in total).
          </p>
          <button id="echoRun">Run echo test (all three modes)</button>
          <p id="echoStatus" role="status"></p>
        </section>

        <section className="panel" aria-labelledby="dtHeading">
          <h2 id="dtHeading">2b · Double-talk test</h2>
          <p className="warn">
            <strong>Use speakers, not headphones, at the same volume as the echo test.</strong> For each mode,
            read the script below aloud while a generated voice (the far end, through the same local WebRTC
            connection) talks over you in every other 1.5-second window. Keep reading until the test ends; start
            again from the top if you finish. About one minute in total (three runs of 18 seconds).
          </p>
          <p className="note">
            A good echo canceller keeps your voice at the same level whether or not the other voice is talking,
            and lets none of the other voice through. The result compares your output level in the two kinds of
            window; differences of about 2 dB or less are within the normal variation of your own reading, so
            also listen to the recordings. Run the echo test first if you can: it confirms the microphone hears
            the speakers.
          </p>
          <p id="dtScript" className="script"></p>
          <button id="dtRun">Run double-talk test (all three modes)</button>
          <p className="cue" id="dtCue" role="status"></p>
          <p id="dtStatus" role="status"></p>
          <div className="takes" id="dtTakes"></div>
        </section>

        <section className="panel" aria-labelledby="recHeading">
          <h2 id="recHeading">3 · Recognition check (word error rate)</h2>
          <p id="werDisclosure">
            This sends the A/B and double-talk recordings you made above to the speech service on your own
            computer (Omnilingual ASR, started with <code>npm run speech</code>), the same recognizer live
            transcription uses. The speech parts are cut into segments of at most 8 seconds (16 kHz mono WAV)
            and recognized one by one; the service keeps them in memory only while recognising them and stores
            nothing. Nothing from this page is uploaded to the meeting server. Each transcript is compared with
            the script above.
          </p>
          <button id="werRun" disabled>
            Run the recognition check on this computer
          </button>
          <p id="werStatus" role="status"></p>
        </section>
        <section className="panel" aria-labelledby="werHeading">
          <h2 id="werHeading">4 · Results</h2>
          <p className="note">
            Only values measured on this computer are shown. Anything that could not be measured says why.
            Published model figures are deliberately not used here.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Measurement</th>
                  <th scope="col">Off (raw)</th>
                  <th scope="col">Browser (built-in)</th>
                  <th scope="col">Ours</th>
                </tr>
              </thead>
              <tbody id="results"></tbody>
            </table>
          </div>
          <button id="exportResults" className="secondary">
            Download results (JSON)
          </button>
        </section>
      </main>
    </>
  );
}
