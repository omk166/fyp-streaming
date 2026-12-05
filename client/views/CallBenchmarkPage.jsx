export function CallBenchmarkPage() {
  return (
    <>
      <main>
        <p>
          <a href="/">&larr; Home</a> · <a href="/audio-test">Audio test</a>
        </p>
        <h1>Call benchmark: play into a meeting app, record what arrives</h1>
        <p>
          Plays the call benchmark's recording (noisy speech) into the microphone of the app under test, and
          records what the other participant of the call receives.{' '}
          <strong>All audio stays in this browser</strong>; the recording is saved to your computer for{' '}
          <code>npm run call:bench:score</code>. Set-up steps for Zoom, Meet and Teams are in the README,
          section "Call benchmark".
        </p>

        <section className="panel" aria-labelledby="setupHeading">
          <h2 id="setupHeading">1 · Set up</h2>
          <label className="field">
            <span>
              Playlist (<code>data/call-bench/&lt;time&gt;/playlist.wav</code>, made by{' '}
              <code>npm run call:bench:make</code>)
            </span>
            <input type="file" id="playlist" accept=".wav,audio/wav" />
          </label>
          <p id="playlistInfo" className="note" role="status"></p>
          <button id="allow" className="secondary">
            Allow access to audio devices
          </button>
          <p className="note">
            The list of devices needs microphone permission once. Nothing is recorded until you press Start.
          </p>
          <label className="field">
            <span>Play into (the sending app's microphone, for example BlackHole 2ch)</span>
            <select id="output" disabled></select>
          </label>
          <label className="field">
            <span>Record from (where the receiving participant's sound goes, for example BlackHole 16ch)</span>
            <select id="input" disabled></select>
          </label>
          <label className="field">
            <span>Name of this run (used in the file name, for example zoom-auto)</span>
            <input type="text" id="name" maxLength="40" defaultValue="" placeholder="zoom-auto" />
          </label>
          <p id="deviceWarning" className="warn" role="status"></p>
        </section>

        <section className="panel" aria-labelledby="runHeading">
          <h2 id="runHeading">2 · Run</h2>
          <p className="note">
            Before you start: both participants are in the call, the sender's microphone is the "Play into"
            device, the receiver's speaker is the "Record from" device, and the receiver's own microphone is
            muted. Keep this tab open until the end.
          </p>
          <button id="start" disabled>
            Start
          </button>
          <button id="stop" className="secondary" disabled>
            Stop early
          </button>
          <div className="progress" aria-hidden="true">
            <span id="progress"></span>
          </div>
          <p id="status" role="status">
            Choose the playlist and the devices first.
          </p>
          <p className="note">Sent (the playlist)</p>
          <div className="meter" aria-hidden="true">
            <span id="sentMeter"></span>
          </div>
          <p className="note">Received (from the app)</p>
          <div className="meter" aria-hidden="true">
            <span id="receivedMeter"></span>
          </div>
          <p id="error" className="error" role="alert"></p>
        </section>

        <section className="panel" aria-labelledby="saveHeading">
          <h2 id="saveHeading">3 · Save and score</h2>
          <p id="saveInfo" className="note">
            The recording appears here when the run ends.
          </p>
          <p>
            <a id="save" hidden>
              Save recording
            </a>
          </p>
          <p className="note">
            The file is a stereo WAV: left is what arrived, right is what was played (so the scorer knows
            exactly when each clip started). Score one or more runs with:
            <br />
            <code>
              npm run call:bench:score -- data/call-bench/&lt;time&gt;
              zoom-auto=~/Downloads/call-zoom-auto-….wav
            </code>
          </p>
        </section>
      </main>
    </>
  );
}
