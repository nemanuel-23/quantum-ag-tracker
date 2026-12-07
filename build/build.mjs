// Builds the whole app into ONE self-contained index.html (no CDN scripts, no in-browser
// Babel). v6 shipped 2.7 MB of Babel to every phone and compiled JSX on each page load.
//   node build/build.mjs                 → dist/index.html (Neon mode)
//   node build/build.mjs --local         → dist/index.local.html (no server; for testing)
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const local = process.argv.includes('--local');
const { APP_VERSION } = await import(path.join(root, 'src/lib/constants.js'));

const res = await build({
  entryPoints: [path.join(root, 'src/main.jsx')], bundle: true, minify: true, write: false, format: 'iife',
  target: ['es2019', 'safari13'], jsx: 'automatic', legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: local ? [{ name: 'local-config', setup(b) { b.onLoad({ filter: /config\.js$/ }, () => ({ contents: "export const NEON = { authUrl: '', dataUrl: '' };", loader: 'js' })); } }] : []
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8').replace(/\s*\n\s*/g, '\n');
const svg = s => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${s} ${s}'><rect width='${s}' height='${s}' rx='${s * .22}' fill='%231e40af'/><g transform='translate(${s * .22} ${s * .22}) scale(${s * .56 / 24})' fill='none' stroke='white' stroke-width='2' stroke-linejoin='round'><path d='M12 2L2 7l10 5 10-5-10-5z'/><path d='M2 17l10 5 10-5'/><path d='M2 12l10 5 10-5'/></g></svg>`;
const icon = 'data:image/svg+xml,' + svg(64).replace(/#/g, '%23').replace(/"/g, "'");
const manifest = encodeURIComponent(JSON.stringify({ name: 'Quantum Ag Tracker', short_name: 'Quantum Ag', start_url: '.', scope: '.', display: 'standalone', background_color: '#0f172a', theme_color: '#0f172a',
  icons: [{ src: 'data:image/svg+xml,' + encodeURIComponent(svg(512).replace(/%23/g, '#')), sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }] }));
let html = fs.readFileSync(path.join(root, 'build/template.html'), 'utf8');
const rep = { __CSS__: css, __MANIFEST__: manifest, __ICON__: icon, __TOUCH_ICON__: icon, __VERSION__: APP_VERSION, __BUILT__: new Date().toISOString() };
for (const [k, v] of Object.entries(rep)) html = html.split(k).join(v);
html = html.replace('__JS__', () => js);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', local ? 'index.local.html' : 'index.html');
fs.writeFileSync(out, html);
console.log(`${path.relative(root, out)}  ${(html.length / 1024).toFixed(0)} KB (js ${(js.length / 1024).toFixed(0)} KB)  v${APP_VERSION}${local ? '  [local mode]' : ''}`);
