// Builds the whole game into one self-contained file: dist/index.html
//
// 1. esbuild bundles the sound worker as text inside the main game script.
// 2. That script is pasted into src/page.html where the marker /*__BUNDLE__*/ sits.
//
// The result needs no server and no other files. Run it with: npm run build
//
// For the website (and only there) a few files go beside it: the icons from public/ (made by tools/icons.py),
// the app's description for a phone's home screen (manifest.webmanifest), and the service worker (src/sw.js,
// marked with this build's version) that lets the game open with no connection and shows notifications.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const bundle = {
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  write: false,
};
const worker = await build({ ...bundle, entryPoints: ['src/audioWorker.ts'] });
const out = await build({
  ...bundle,
  entryPoints: ['src/main.ts'],
  define: { __AUDIO_WORKER__: JSON.stringify(worker.outputFiles[0].text) },
});

// a literal "</script" inside the code would end the script tag early
const js = out.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const page = readFileSync('src/page.html', 'utf8');
if (!page.includes('/*__BUNDLE__*/')) throw new Error('src/page.html has lost its /*__BUNDLE__*/ marker');
const html = page.replace('/*__BUNDLE__*/', () => js);

mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);

for (const f of readdirSync('public')) copyFileSync(`public/${f}`, `dist/${f}`);
const version = createHash('sha256').update(html).digest('hex').slice(0, 12);
// (every __VERSION__: a plain replace changed only the first, in sw.js's opening comment, so the worker's own
// VERSION stayed '__VERSION__' and its saved copy had the same name in every build)
const sw = readFileSync('src/sw.js', 'utf8').replaceAll('__VERSION__', version);
if (!sw.includes(`const VERSION = '${version}'`)) throw new Error('src/sw.js has lost its VERSION line');
writeFileSync('dist/sw.js', sw);
writeFileSync(
  'dist/manifest.webmanifest',
  JSON.stringify(
    {
      name: 'BomberBot',
      short_name: 'BomberBot',
      description: 'A bomber battle royale with robots, for phones.',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'any',
      background_color: '#05060b',
      theme_color: '#05060b',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icon-180.png', sizes: '180x180', type: 'image/png' },
      ],
    },
    null,
    2,
  ),
);
console.log('built dist/index.html', (html.length / 1024).toFixed(1) + ' KB');
