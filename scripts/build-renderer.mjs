// Turns the Apps Script HTML files into a self-contained, offline page for Electron:
// same include order, JSX compiled ahead of time, libraries and CSS bundled (no CDNs).
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Babel = require('@babel/standalone');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist/renderer');
const read = (file) => readFileSync(join(root, file), 'utf8');

rmSync(join(root, 'dist'), { recursive: true, force: true });
mkdirSync(join(out, 'vendor'), { recursive: true });

const vendor = [
  'react/umd/react.production.min.js',
  'react-dom/umd/react-dom.production.min.js',
  'lucide-react/dist/umd/lucide-react.min.js',
  'jszip/dist/jszip.min.js',
  'html2canvas/dist/html2canvas.min.js',
  'jspdf/dist/jspdf.umd.min.js',
  'jspdf-autotable/dist/jspdf.plugin.autotable.min.js',
  'chart.js/dist/chart.umd.js',
].map((path) => {
  const name = path.split('/').pop();
  copyFileSync(join(root, 'node_modules', path), join(out, 'vendor', name));
  return `vendor/${name}`;
});
// lucide-react's browser build looks for React under a lowercase global.
writeFileSync(join(out, 'vendor/react-alias.js'), 'window.react = window.React;');
vendor.splice(1, 0, 'vendor/react-alias.js');

// Expand <?!= include('X') ?> in document order.
const index = read('Index.html');
const seen = new Set();
const expanded = index.replace(/<\?!= include\('([^']+)'\) \?>/g, (_, name) => {
  if (seen.has(name)) return '';
  seen.add(name);
  return read(`${name}.html`);
});

const styles = [...expanded.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
const scripts = [...expanded.matchAll(/<script(\s+type="text\/babel")?\s*>([\s\S]*?)<\/script>/g)];
const plain = scripts.filter((m) => !m[1]).map((m) => m[2]);
const jsx = scripts.filter((m) => m[1]).map((m) => m[2]);
if (!jsx.length) throw new Error('No scripts found in Index.html');

// Same presets the browser build of Babel applies to text/babel, so scoping behaves identically.
const compile = (code) => Babel.transform(code, { presets: ['react', 'env'] }).code;

// Browser Babel runs every text/babel block after the ordinary scripts; keep that order.
const files = {
  'config.js': plain,
  'bridge.js': [read('desktop/renderer/bridge.js')],
  'app.js': jsx.map(compile),
  'capwatch-panel.js': [compile(read('desktop/renderer/capwatch-panel.jsx'))],
};
// One <script> per block, so a top-level name in one file cannot break another at parse time.
const tags = [];
for (const [file, blocks] of Object.entries(files)) {
  blocks.forEach((code, i) => {
    const name = blocks.length > 1 ? file.replace('.js', `-${i}.js`) : file;
    writeFileSync(join(out, name), code);
    tags.push(name);
  });
}

writeFileSync(join(out, 'input.css'), `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n${styles.join('\n')}`);
execFileSync(process.execPath, [require.resolve('tailwindcss/lib/cli.js'), '-c', 'tailwind.config.js', '-i', join(out, 'input.css'), '-o', join(out, 'app.css'), '--minify'], { cwd: root, stdio: 'inherit' });
rmSync(join(out, 'input.css'));

const loading = index.match(/<div id="root">[\s\S]*?<\/div>\s*<\/div>/)[0].replace(/<\?=[\s\S]*?\?>/g, 'Readiness Hub');
writeFileSync(join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>CAP Readiness Hub</title>
  <link rel="stylesheet" href="app.css">
</head>
<body class="bg-slate-50 text-slate-900">
  ${loading}
  ${[...vendor, ...tags].map((src) => `<script src="${src}"></script>`).join('\n  ')}
</body>
</html>
`);
console.log(`renderer: ${seen.size} includes, ${tags.length} scripts`);
