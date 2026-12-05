import { EntryPage } from './EntryPage.jsx';
import { HomePage } from './HomePage.jsx';
import { MeetingPage } from './MeetingPage.jsx';
import { AudioTestPage } from './AudioTestPage.jsx';
import { CallBenchmarkPage } from './CallBenchmarkPage.jsx';

export const pages = {
  auth: { title: 'Join a conversation', styles: ['auth'], View: EntryPage, entry: '/auth-entry.js' },
  home: { title: 'Home', styles: ['home'], View: HomePage, entry: '/home.js' },
  index: { title: 'Meeting', styles: ['meeting', 'meeting-shell'], View: MeetingPage, entry: '/bundle.js' },
  'audio-test': { title: 'Audio test', styles: ['audio-test'], View: AudioTestPage, entry: '/audio-test.js' },
  'call-bench': {
    title: 'Call benchmark',
    styles: ['call-bench'],
    View: CallBenchmarkPage,
    entry: '/call-bench.js',
  },
};

export function AppDocument({ page }) {
  const { title, styles, View } = pages[page];
  const meeting = page === 'index';

  return (
    <html lang="en" data-app-page={page}>
      <head>
        <meta charSet="utf-8" />
        <meta
          name="viewport"
          content={
            meeting
              ? 'width=device-width,initial-scale=1,viewport-fit=cover'
              : 'width=device-width,initial-scale=1'
          }
        />
        <title>{`${title} · FYP Streaming Lab`}</title>
        {styles.map((style) => (
          <link key={style} rel="stylesheet" href={`/${style}.css`} />
        ))}
        <script type="module" src="/ui-app.js" />
      </head>
      <body inert data-phase={meeting ? 'lobby' : undefined} data-panel={meeting ? '' : undefined}>
        <View />
      </body>
    </html>
  );
}
