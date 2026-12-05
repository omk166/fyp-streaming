export function HomePage() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <aside className="sidebar">
        <a className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">
            <svg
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
          </span>
          <span>
            FYP <small>Streaming Lab</small>
          </span>
        </a>
        <nav aria-label="Main navigation">
          <a className="nav-link selected" href="/" aria-current="page">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="3" width="7" height="9" rx="1.5" />
              <rect x="14" y="3" width="7" height="5" rx="1.5" />
              <rect x="14" y="12" width="7" height="9" rx="1.5" />
              <rect x="3" y="16" width="7" height="5" rx="1.5" />
            </svg>{' '}
            Overview
          </a>
          <a className="nav-link" href="#history">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5M12 7v5l4 2" />
            </svg>{' '}
            Meeting history
          </a>
        </nav>
        <div className="sidebar-note">
          <strong>A little closer, wherever you are.</strong>
          <p>Your space for conversations that move things forward.</p>
        </div>
        <div className="profile">
          <span className="avatar" id="avatar" aria-hidden="true">
            …
          </span>
          <div>
            <strong id="profileName">Loading…</strong>
            <small id="profileKind"></small>
          </div>
          <button id="logout" className="icon-button" aria-label="Sign out" title="Sign out" disabled>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </div>
      </aside>
      <main id="main">
        <header className="topbar">
          <span>
            Workspace <span className="breadcrumb">/</span> <strong>Overview</strong>
          </span>
          <time id="today"></time>
        </header>
        <section id="exitNotice" className="exit-notice" aria-label="Last meeting" hidden>
          <div>
            <strong id="exitTitle"></strong>
            <p id="exitCopy"></p>
          </div>
          <div className="exit-actions">
            <button id="lastTxt" className="small-button" hidden>
              Download captions
            </button>
            <button id="lastSrt" className="small-button" hidden>
              Download SRT
            </button>
            <button id="dismissNotice" className="icon-button" aria-label="Dismiss meeting message">
              ×
            </button>
          </div>
        </section>
        <section className="intro">
          <p className="greeting" id="greeting">
            Welcome back
          </p>
          <h1>A space for your next conversation.</h1>
          <p>Start something new, join your team, or pick up where you left off.</p>
        </section>
        <section className="actions" aria-label="Meeting actions">
          <article className="action-card new-card">
            <div className="card-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 11" />
                <rect x="2" y="6" width="14" height="12" rx="2" />
                <path d="M9 9v6M6 12h6" />
              </svg>
            </div>
            <h2>New meeting</h2>
            <p>A fresh room for a shared idea. Invite your people and get started.</p>
            <button id="newMeeting" className="primary" disabled>
              Start a new meeting{' '}
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
            <a id="hostSignIn" className="guest-note" href="/auth?next=%2F" hidden>
              Sign in to an account to host a meeting.
            </a>
          </article>
          <article className="action-card join-card">
            <div className="card-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" />
              </svg>
            </div>
            <h2>Join a meeting</h2>
            <p>Enter a meeting name or paste the invitation your host shared.</p>
            <form id="joinForm">
              <label className="sr-only" htmlFor="meetingName">
                Meeting name or invitation link
              </label>
              <div className="join-input">
                <input
                  id="meetingName"
                  name="meeting"
                  placeholder="Meeting name or invitation link"
                  required
                  maxLength="2048"
                  autoComplete="off"
                />
                <button id="joinMeeting" type="submit" aria-label="Join meeting" disabled>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
              </div>
              <details id="invitationDetails">
                <summary>Have an invitation code?</summary>
                <label className="sr-only" htmlFor="invitationCode">
                  Invitation code
                </label>
                <input
                  id="invitationCode"
                  placeholder="Paste the invitation code"
                  autoComplete="off"
                  maxLength="43"
                />
              </details>
            </form>
          </article>
        </section>
        <p id="feedback" className="feedback" role="alert" tabIndex="-1" hidden></p>
        <section className="history-section" id="history" aria-labelledby="historyTitle">
          <div className="section-heading">
            <h2 id="historyTitle">
              Meeting history{' '}
              <span id="historyCount" className="count">
                0
              </span>
            </h2>
            <button id="refreshHistory" className="small-button" disabled>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                <path d="M21 3v5h-5" />
              </svg>{' '}
              Refresh
            </button>
          </div>
          <div className="history-toolbar">
            <div className="search">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <label htmlFor="historySearch" className="sr-only">
                Search meeting history
              </label>
              <input id="historySearch" type="search" placeholder="Search your meetings…" maxLength="100" />
            </div>
            <div className="filters" role="group" aria-label="Filter history">
              <button data-filter="all" aria-pressed="true">
                All meetings
              </button>
              <button data-filter="available" aria-pressed="false">
                Available
              </button>
              <button data-filter="ended" aria-pressed="false">
                Past
              </button>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Meeting</th>
                  <th scope="col">Last activity</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody id="historyRows"></tbody>
            </table>
          </div>
          <div className="empty-state" id="emptyHistory" role="status">
            <span aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5M12 7v5l4 2" />
              </svg>
            </span>
            <h3>Your story starts with a conversation.</h3>
            <p>Meetings you create or join will appear here.</p>
          </div>
          <p className="history-footnote" id="historyNote">
            Your latest 100 meetings. History is private to your account.
          </p>
        </section>
        <footer className="page-footer">
          <span>FYP Streaming Lab</span>
          <a href="/auth?language=home">Change language</a>
        </footer>
      </main>
      <dialog id="createDialog" aria-labelledby="createTitle">
        <form id="createForm">
          <div className="dialog-heading">
            <span className="eyebrow">New meeting</span>
            <button id="closeCreate" type="button" className="icon-button" aria-label="Close new meeting">
              ×
            </button>
          </div>
          <h2 id="createTitle">Give your meeting a name.</h2>
          <p>You can copy an invitation once your room is ready.</p>
          <label htmlFor="newMeetingName">Meeting name</label>
          <input
            id="newMeetingName"
            required
            maxLength="48"
            placeholder="e.g. Project catch-up"
            autoComplete="off"
          />
          <p id="createFeedback" role="alert" hidden></p>
          <div className="dialog-actions">
            <button id="cancelCreate" type="button" className="small-button">
              Cancel
            </button>
            <button id="createMeeting" className="primary" type="submit">
              Create meeting
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
