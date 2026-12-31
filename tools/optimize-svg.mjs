// Shrinks SVG artwork that carries photos as base64 PNG (a Figma export habit) by
// re-encoding those photos as WebP inside the same SVG. Vector parts are untouched.
//
//   node tools/optimize-svg.mjs            rewrite files in public/assets
//   node tools/optimize-svg.mjs --dry      only report what would change
//
// Uses sharp, which is installed with Astro.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const dir = fileURLToPath(new URL('../public/assets/', import.meta.url));
const dry = process.argv.includes('--dry');
const EMBEDDED = /data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)/g;

let before = 0;
let after = 0;
let changed = 0;

for (const name of (await readdir(dir)).filter((f) => f.endsWith('.svg'))) {
  const file = join(dir, name);
  const svg = await readFile(file, 'utf8');
  if (!svg.includes(';base64,')) continue;

  // the drawing's own size tells how many pixels a photo can ever need
  const box = svg.match(/viewBox="[\d.\-\s]*?([\d.]+)\s+([\d.]+)"/);
  const longest = box ? Math.max(Number(box[1]), Number(box[2])) : 800;
  const cap = Math.round(Math.min(2000, Math.max(1000, longest * 3)));

  const jobs = new Map();
  for (const match of svg.matchAll(EMBEDDED)) {
    if (jobs.has(match[0])) continue;
    jobs.set(match[0], (async () => {
      const input = Buffer.from(match[2], 'base64');
      const image = sharp(input, { limitInputPixels: false });
      const meta = await image.metadata();
      const resized = Math.max(meta.width, meta.height) > cap ? image.resize({ width: meta.width >= meta.height ? cap : undefined, height: meta.height > meta.width ? cap : undefined }) : image;
      const [lossy, lossless] = await Promise.all([
        resized.clone().webp({ quality: 88, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer(),
        resized.clone().webp({ lossless: true, effort: 6 }).toBuffer(),
      ]);
      // flat interface graphics compress better without loss; photos do not
      const best = lossless.length <= lossy.length * 1.15 ? lossless : lossy;
      return best.length < input.length * 0.8 ? `data:image/webp;base64,${best.toString('base64')}` : match[0];
    })());
  }

  let out = svg;
  for (const [from, job] of jobs) out = out.split(from).join(await job);

  if (out.length < svg.length) {
    before += svg.length;
    after += out.length;
    changed++;
    console.log(`${(svg.length / 1024).toFixed(0).padStart(6)}K -> ${(out.length / 1024).toFixed(0).padStart(5)}K  ${name}`);
    if (!dry) await writeFile(file, out);
  }
}

console.log(`\n${changed} file(s): ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB${dry ? ' (dry run, nothing written)' : ''}`);
