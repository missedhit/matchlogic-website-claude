// Serves ./dist the way Cloudflare Pages does: /about-us -> about-us.html, _redirects, unknown -> 404.html.
//   node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const port = Number(process.argv[2]) || 4321;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.avif': 'image/avif', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.lottie': 'application/zip', '.pdf': 'application/pdf',
};
const isFile = async (p) => (await stat(p).catch(() => null))?.isFile() ?? false;

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  if (path.length > 1 && path.endsWith('/')) {
    res.writeHead(308, { location: path.slice(0, -1) + url.search });
    return res.end();
  }
  const candidates = path === '/' ? ['index.html'] : [path, `${path}.html`, join(path, 'index.html')];
  for (const candidate of candidates) {
    const file = join(root, candidate);
    if (file.startsWith(root) && (await isFile(file))) {
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
      return res.end(await readFile(file));
    }
  }
  // public/_redirects: "<from> <to> <status>" per line, exact paths only
  const rules = (await readFile(join(root, '_redirects'), 'utf8').catch(() => '')).split('\n').map((line) => line.trim().split(/\s+/));
  const rule = rules.find(([from]) => from === path);
  if (rule) {
    res.writeHead(Number(rule[2]) || 302, { location: rule[1] });
    return res.end();
  }
  res.writeHead(404, { 'content-type': types['.html'] });
  res.end(await readFile(join(root, '404.html')).catch(() => 'Not found'));
}).listen(port, () => console.log(`dist served at http://localhost:${port}`));
