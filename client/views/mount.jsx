import { useEffect } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { AppDocument, pages } from './document.jsx';

function BrowserApp({ page }) {
  useEffect(() => {
    // The existing media and session controllers attach after React adopts the page.
    const { entry } = pages[page];
    import(entry)
      .then(() => {
        document.body.inert = false;
      })
      .catch((error) => {
        console.error('Could not start the page controller.', error);
      });
  }, [page]);

  return <AppDocument page={page} />;
}

hydrateRoot(document, <BrowserApp page={document.documentElement.dataset.appPage} />);
