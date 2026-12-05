import { LanguagePicker } from './LanguagePicker.jsx';

export function EntryPage() {
  return (
    <>
      <LanguagePicker />
      <main id="authStep" hidden>
        <section className="card" aria-label="FYP Streaming Lab">
          <a className="brand" href="/auth" aria-label="FYP Streaming Lab home">
            <span className="brand-mark">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" />
                <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" />
                <circle cx="12" cy="12" r="2" />
                <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" />
                <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19" />
              </svg>
            </span>{' '}
            FYP Streaming Lab
          </a>
          <button id="changeLanguage" className="language-change" type="button">
            Change language
          </button>
          <div className="intro">
            <h1 id="title" tabIndex="-1">
              Join a conversation.
            </h1>
            <p>Sign in to start or join a meeting.</p>
            <p id="roomHint" className="room-hint" hidden></p>
          </div>
          <div id="existing" className="existing" hidden>
            <p id="existingName"></p>
            <button id="continue" className="secondary" type="button">
              Continue to meeting
            </button>
          </div>
          <button id="google" className="google" type="button" disabled>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
              <path
                fill="#4285f4"
                d="M21.8 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.5a4.7 4.7 0 0 1-2 3.1v2.6h3.4c2-1.8 2.9-4.4 2.9-7.6Z"
              />
              <path
                fill="#34a853"
                d="M12 22c2.7 0 5-.9 6.9-2.5l-3.4-2.6a6.2 6.2 0 0 1-9.3-3.3H2.7v2.7A10 10 0 0 0 12 22Z"
              />
              <path fill="#fbbc05" d="M6.2 13.6a6 6 0 0 1 0-3.2V7.7H2.7a10 10 0 0 0 0 8.6l3.5-2.7Z" />
              <path
                fill="#ea4335"
                d="M12 6c1.5 0 2.8.5 3.9 1.5l2.9-2.8A9.7 9.7 0 0 0 12 2a10 10 0 0 0-9.3 5.7l3.5 2.7A6 6 0 0 1 12 6Z"
              />
            </svg>
            Continue with Google
          </button>
          <p id="googleNote" className="note" hidden>
            Google sign-in is not available yet. You can use email or join as a guest.
          </p>
          <div className="divider">
            <span>or</span>
          </div>
          <div className="tabs" role="tablist" aria-label="Choose how to join">
            <button
              id="loginTab"
              type="button"
              role="tab"
              aria-selected="true"
              aria-controls="loginPanel"
              data-view="login"
            >
              Log in
            </button>
            <button
              id="signupTab"
              type="button"
              role="tab"
              aria-selected="false"
              aria-controls="signupPanel"
              tabIndex="-1"
              data-view="signup"
            >
              Sign up
            </button>
            <button
              id="guestTab"
              type="button"
              role="tab"
              aria-selected="false"
              aria-controls="guestPanel"
              tabIndex="-1"
              data-view="guest"
            >
              Guest
            </button>
          </div>
          <div id="loginPanel" role="tabpanel" aria-labelledby="loginTab">
            <form id="loginForm">
              <label htmlFor="loginEmail">Email</label>
              <input
                id="loginEmail"
                name="email"
                type="email"
                dir="ltr"
                autoComplete="username"
                required
                maxLength="254"
                placeholder="you@example.com"
              />
              <label htmlFor="loginPassword">Password</label>
              <div className="password">
                <input
                  id="loginPassword"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength="128"
                />
                <button
                  type="button"
                  data-password="loginPassword"
                  aria-label="Show password"
                  aria-pressed="false"
                >
                  <svg
                    className="eye"
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <svg
                    className="eye-off"
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9.9 4.2A10.4 10.4 0 0 1 12 4c6.4 0 10 8 10 8a17.6 17.6 0 0 1-2.2 3.2M6.6 6.6C3.7 8.5 2 12 2 12s3.6 8 10 8a9.7 9.7 0 0 0 5.4-1.6M2 2l20 20M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                  </svg>
                </button>
              </div>
              <button className="primary" type="submit">
                Log in
              </button>
            </form>
          </div>
          <div id="signupPanel" role="tabpanel" aria-labelledby="signupTab" hidden>
            <form id="signupForm">
              <label htmlFor="signupName">Your name</label>
              <input
                id="signupName"
                name="name"
                dir="auto"
                autoComplete="name"
                required
                maxLength="40"
                placeholder="How you’ll appear in the meeting"
              />
              <label htmlFor="signupEmail">Email</label>
              <input
                id="signupEmail"
                name="email"
                type="email"
                dir="ltr"
                autoComplete="username"
                required
                maxLength="254"
                placeholder="you@example.com"
              />
              <label htmlFor="signupPassword">Password</label>
              <div className="password">
                <input
                  id="signupPassword"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength="12"
                  maxLength="128"
                  aria-describedby="passwordHint"
                />
                <button
                  type="button"
                  data-password="signupPassword"
                  aria-label="Show password"
                  aria-pressed="false"
                >
                  <svg
                    className="eye"
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <svg
                    className="eye-off"
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9.9 4.2A10.4 10.4 0 0 1 12 4c6.4 0 10 8 10 8a17.6 17.6 0 0 1-2.2 3.2M6.6 6.6C3.7 8.5 2 12 2 12s3.6 8 10 8a9.7 9.7 0 0 0 5.4-1.6M2 2l20 20M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                  </svg>
                </button>
              </div>
              <p id="passwordHint" className="note">
                Use at least 12 characters. A few memorable words work well.
              </p>
              <button className="primary" type="submit">
                Create account
              </button>
            </form>
          </div>
          <div id="guestPanel" role="tabpanel" aria-labelledby="guestTab" hidden>
            <form id="guestForm">
              <p className="guest-copy">No account needed. Choose a name for this visit.</p>
              <label htmlFor="guestName">Guest name</label>
              <input
                id="guestName"
                name="name"
                dir="auto"
                autoComplete="nickname"
                required
                maxLength="40"
                placeholder="How you’ll appear in the meeting"
              />
              <button className="primary" type="submit">
                Continue as guest
              </button>
            </form>
          </div>
          <p id="feedback" role="alert" tabIndex="-1" hidden></p>
        </section>
        <p className="footnote">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
            <path d="m9 12 2 2 4-4" />
          </svg>
          Your camera and microphone stay off until you join the room.
        </p>
      </main>
    </>
  );
}
