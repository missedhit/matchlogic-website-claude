// Cuts the home page hero illustration into the layers the depth effect moves separately.
// The drawing itself is not changed: every shape is copied as it is into one of four files.
//
//   node tools/split-hero.mjs
//
// Source: public/assets/hero-visual-a4aba2.svg (1560 x 698). Output: public/assets/hero/*.svg
// The numbers printed at the end are the positions src/components/home/HeroVisual.astro uses.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const assets = fileURLToPath(new URL('../public/assets/', import.meta.url));
const svg = await readFile(`${assets}hero-visual-a4aba2.svg`, 'utf8');
const [, , , W, H] = svg.match(/viewBox="([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)"/).map(Number);

// top-level children of <svg>
const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
const children = [];
let depth = 0;
let start = 0;
for (const tag of inner.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
  if (tag[1]) {
    depth--;
    if (depth === 0) children.push(inner.slice(start, tag.index + tag[0].length));
  } else {
    if (depth === 0) start = tag.index;
    if (tag[3]) {
      if (depth === 0) children.push(tag[0]);
    } else depth++;
  }
}
const defs = children.find((c) => c.startsWith('<defs'));
const groups = children.filter((c) => c.startsWith('<g'));
if (groups.length !== 10) throw new Error(`expected 10 groups in the hero drawing, found ${groups.length}`);

// which groups make which layer, and the part of the drawing each layer covers (x, y, width, height)
const layers = {
  records: { groups: [0, 6, 7, 8], box: [0, 0, 446, 698] },
  steps: { groups: [2, 3, 4, 5], box: [556, 47, 446, 605] },
  golden: { groups: [1], box: [1112, 0, 446, 698] },
  badge: { groups: [9], box: [1461, 0, 99, 98] },
};

await mkdir(`${assets}hero`, { recursive: true });
for (const [name, layer] of Object.entries(layers)) {
  const [x, y, w, h] = layer.box;
  const body = layer.groups.map((i) => groups[i]).join('\n');
  // keep only the definitions this layer refers to
  const used = defs.replace(/<(clipPath|linearGradient|mask|filter)\b[^>]*\bid="([^"]+)"[\s\S]*?<\/\1>\n?/g, (block, _tag, id) => (body.includes(`#${id})`) ? block : ''));
  const out = `<svg width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" fill="none" xmlns="http://www.w3.org/2000/svg">\n${body}\n${used}\n</svg>\n`;
  await writeFile(`${assets}hero/${name}.svg`, out);
  const pct = (v, of) => `${((v / of) * 100).toFixed(3)}%`;
  console.log(`${name.padEnd(8)} ${(out.length / 1024).toFixed(0).padStart(4)}K  left ${pct(x, W)}  top ${pct(y, H)}  width ${pct(w, W)}  height ${pct(h, H)}`);
}
