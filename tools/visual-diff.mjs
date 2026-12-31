// Screenshots every page on two hosts and reports the pixel difference.
// Used to prove the rebuild matches the Webflow site, and useful before any cutover or redesign.
//
//   npm run build && node tools/serve.mjs &
//   npm run visual:diff                                   (live site vs http://localhost:4321)
//   npm run visual:diff -- --a https://matchlogic.io --b https://<preview>.pages.dev --widths 1440,390 /pricing /about-us
//
// Needs once:  npm i --no-save playwright pixelmatch pngjs && npx playwright install chromium
// Output: tools/.visual/<width>/<page>.{a,b,diff}.png and a table on stdout.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

let chromium, pixelmatch, PNG;
try {
  ({ chromium } = await import('playwright'));
  pixelmatch = (await import('pixelmatch')).default;
  ({ PNG } = await import('pngjs'));
} catch {
  console.error('Missing tools. Run: npm i --no-save playwright pixelmatch pngjs && npx playwright install chromium');
  process.exit(1);
}

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : args.splice(at, 2)[1];
};
const hostA = option('a', 'https://matchlogic.io').replace(/\/$/, '');
const hostB = option('b', 'http://localhost:4321').replace(/\/$/, '');
const widths = option('widths', '1440,390').split(',').map(Number);
const concurrency = Number(option('concurrency', '4'));
const out = fileURLToPath(new URL('./.visual/', import.meta.url));

// pages: the ones named on the command line, otherwise everything in the built sitemap
let paths = args.filter((a) => a.startsWith('/'));
if (!paths.length) {
  const sitemap = await readFile(new URL('../dist/sitemap.xml', import.meta.url), 'utf8').catch(() => '');
  paths = [...sitemap.matchAll(/<loc>https?:\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1] || '/');
  if (!paths.length) {
    console.error('No pages given and dist/sitemap.xml not found. Run "npm run build" first or pass paths.');
    process.exit(1);
  }
}

const TRACKERS = /(clarity\.ms|contentsquare|lfeeder|doubleclick|google-analytics|googletagmanager|helpscout|enzuzo|bestfreecdn|flowstar|bing\.com)/;
const HIDE = '#ez-cookie-notification, [id^="ez-"], #beacon-container, .BeaconContainer, .BeaconFabButtonFrame { display: none !important; }';
const fileName = (path) => (path === '/' ? 'index' : path.slice(1).replace(/[/?=]/g, '__'));

async function capture(context, url, file) {
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
    await page.waitForTimeout(1200);
    await page.addStyleTag({ content: HIDE }).catch(() => {});
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < height; y += 600) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.waitForTimeout(100);
    }
    // lazy images must be in before the capture, otherwise page heights differ between runs
    await page.evaluate(async () => {
      const images = Array.from(document.images);
      images.forEach((img) => (img.loading = 'eager'));
      await Promise.all(images.map((img) => img.complete || new Promise((done) => { img.onload = img.onerror = done; setTimeout(done, 20_000); })));
      await document.fonts.ready;
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(900);
    await page.screenshot({ path: file, fullPage: true });
  } finally {
    await page.close();
  }
}

function compare(fileA, fileB, fileDiff, a, b) {
  const width = Math.min(a.width, b.width);
  const height = Math.min(a.height, b.height);
  const crop = (img) => {
    if (img.width === width && img.height === height) return img.data;
    const data = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) img.data.copy(data, y * width * 4, y * img.width * 4, y * img.width * 4 + width * 4);
    return data;
  };
  const diff = new PNG({ width, height });
  const changed = pixelmatch(crop(a), crop(b), diff.data, width, height, { threshold: 0.12 });
  return { diff, percent: (100 * changed) / (width * height), heightDelta: b.height - a.height };
}

const browser = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {});
let failed = 0;

for (const width of widths) {
  const dir = join(out, String(width));
  await mkdir(dir, { recursive: true });
  const context = await browser.newContext({ viewport: { width, height: width < 800 ? 844 : 900 }, deviceScaleFactor: 1 });
  await context.route(TRACKERS, (route) => route.abort());

  const rows = [];
  const queue = [...paths];
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
        const base = join(dir, fileName(path));
        try {
          await Promise.all([capture(context, hostA + path, `${base}.a.png`), capture(context, hostB + path, `${base}.b.png`)]);
          const a = PNG.sync.read(await readFile(`${base}.a.png`));
          const b = PNG.sync.read(await readFile(`${base}.b.png`));
          const result = compare(`${base}.a.png`, `${base}.b.png`, `${base}.diff.png`, a, b);
          await writeFile(`${base}.diff.png`, PNG.sync.write(result.diff));
          rows.push({ path, ...result });
        } catch (error) {
          rows.push({ path, error: String(error.message).split('\n')[0] });
        }
      }
    }),
  );
  await context.close();

  rows.sort((x, y) => (y.percent ?? 100) - (x.percent ?? 100));
  console.log(`\n${width}px: ${hostA}  vs  ${hostB}`);
  for (const row of rows) {
    if (row.error) console.log(`  ERROR  ${row.path}  ${row.error}`);
    else if (row.percent >= 0.05 || row.heightDelta !== 0) console.log(`  ${row.percent.toFixed(3).padStart(7)}%  height ${String(row.heightDelta).padStart(6)}px  ${row.path}`);
  }
  const same = rows.filter((r) => !r.error && r.percent < 0.05 && r.heightDelta === 0).length;
  failed += rows.length - same;
  console.log(`  ${same} of ${rows.length} pages identical`);
}

await browser.close();
console.log(`\nScreenshots and diffs: ${out}`);
process.exit(failed ? 1 : 0);
