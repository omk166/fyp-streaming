import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const serverBundle = new URL('../node_modules/.cache/fyp-ui/document.mjs', import.meta.url);
const settings = { absWorkingDir: root, bundle: true, jsx: 'automatic', format: 'esm' };

await Promise.all([
  build({
    ...settings,
    entryPoints: ['client/views/document.jsx'],
    platform: 'node',
    packages: 'external',
    outfile: fileURLToPath(serverBundle),
  }),
  build({
    ...settings,
    entryPoints: ['client/views/mount.jsx'],
    platform: 'browser',
    minify: true,
    outfile: 'public/ui-app.js',
    define: { 'process.env.NODE_ENV': '"production"' },
  }),
  build({
    ...settings,
    entryPoints: ['client/main.js'],
    platform: 'browser',
    outfile: 'public/bundle.js',
  }),
]);

const { AppDocument, pages } = await import(serverBundle.href);
await Promise.all(
  Object.keys(pages).map((page) =>
    writeFile(
      new URL(`../public/${page}.html`, import.meta.url),
      '<!doctype html>\n' + renderToString(createElement(AppDocument, { page })),
    ),
  ),
);
