// Serves ./dist the way Cloudflare Pages does: /about-us -> about-us.html, _redirects, unknown -> 404.html.
// Forms and the /leads inbox work too: leads go to .local/leads.sqlite, emails are printed here.
// Set LEADS_NOTIFY_TO=you@example.com to choose the address that may sign in to /leads locally.
//   node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { mkdir, readFile, stat } from 'node:fs/promises';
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

// The server side (functions/) runs here too, with a local database file and a mailer
// that prints each email to this terminal instead of sending it.
const functions = { forms: null, leads: null, env: null };
async function runFunction(req, res, url) {
  if (!functions.env) {
    const { localD1, localMailer } = await import('./lib/local-d1.mjs');
    await mkdir(fileURLToPath(new URL('../.local/', import.meta.url)), { recursive: true });
    functions.forms = await import('../functions/api/forms.ts');
    functions.leads = await import('../functions/leads/[[path]].ts');
    functions.env = {
      LEADS_DB: localD1(fileURLToPath(new URL('../.local/leads.sqlite', import.meta.url))),
      MAILER: localMailer({ log: true }),
      LEADS_NOTIFY_TO: process.env.LEADS_NOTIFY_TO || 'you@example.com',
    };
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const headers = new Headers(Object.entries(req.headers).filter(([, value]) => typeof value === 'string'));
  headers.set('cf-connecting-ip', '127.0.0.1');
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const request = new Request(`http://${req.headers.host}${url.pathname}${url.search}`, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined });
  const context = { request, env: functions.env, waitUntil: (promise) => promise.catch((error) => console.error(error)) };
  const handler = url.pathname === '/api/forms' ? (req.method === 'POST' ? functions.forms.onRequestPost : functions.forms.onRequest) : functions.leads.onRequest;
  const response = await handler(context);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/forms' || url.pathname === '/leads' || url.pathname.startsWith('/leads/')) {
    return runFunction(req, res, url).catch((error) => {
      console.error(error);
      res.writeHead(500).end('function error');
    });
  }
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
