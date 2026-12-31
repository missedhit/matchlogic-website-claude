// Checks every internal link and asset reference in ./dist.
//   npm run build && npm run check:links
// A reference passes when it resolves to a built file or to a rule in public/_redirects.
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const exists = async (p) => (await stat(p).catch(() => null))?.isFile() ?? false;

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else out.push(full);
  }
  return out;
}

const redirects = new Set(
  (await readFile(join(dist, '_redirects'), 'utf8').catch(() => ''))
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split(/\s+/)[0]),
);

async function resolves(path) {
  if (path === '/' || path === '') return true;
  if (redirects.has(path)) return true;
  if (path.startsWith('/api/')) return true; // Pages Functions
  const clean = decodeURIComponent(path);
  for (const candidate of [clean, `${clean}.html`, join(clean, 'index.html')]) {
    if (await exists(join(dist, candidate))) return true;
  }
  return false;
}

const files = await walk(dist);
const broken = new Map();
let checked = 0;

const note = (ref, file) => {
  if (!broken.has(ref)) broken.set(ref, new Set());
  broken.get(ref).add(relative(dist, file));
};

for (const file of files) {
  const isHtml = file.endsWith('.html');
  if (!isHtml && !file.endsWith('.css')) continue;
  const text = await readFile(file, 'utf8');
  const refs = new Set();

  if (isHtml) {
    for (const m of text.matchAll(/\s(?:href|src|poster|data-src|action)="([^"]*)"/g)) refs.add(m[1]);
    for (const m of text.matchAll(/\ssrcset="([^"]*)"/g)) for (const part of m[1].split(',')) refs.add(part.trim().split(/\s+/)[0]);
    for (const m of text.matchAll(/<meta[^>]+content="(https:\/\/matchlogic\.io[^"]*)"/g)) refs.add(m[1]);
  }
  for (const m of text.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) refs.add(m[2]);

  for (let ref of refs) {
    ref = ref.replace(/&amp;/g, '&');
    if (ref.startsWith('https://matchlogic.io')) ref = ref.slice('https://matchlogic.io'.length) || '/';
    if (!ref.startsWith('/') || ref.startsWith('//')) continue; // external, mailto:, tel:, #anchor, data:
    const path = ref.split('#')[0].split('?')[0];
    checked++;
    if (!(await resolves(path))) note(path, file);
  }
}

if (broken.size) {
  console.error(`${broken.size} broken internal reference(s):`);
  for (const [ref, where] of broken) console.error(`  ${ref}\n    in ${[...where].slice(0, 5).join(', ')}${where.size > 5 ? ` and ${where.size - 5} more` : ''}`);
  process.exit(1);
}
console.log(`${checked} internal references checked in ${files.filter((f) => f.endsWith('.html')).length} pages: all resolve.`);
