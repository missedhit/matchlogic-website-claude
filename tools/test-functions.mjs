// Tests for the server side: the forms function and the /leads inbox.
// Runs on this machine with a SQLite stand-in for the database and a fake mailer.
//
//   npm run test:functions
import assert from 'node:assert/strict';
import { onRequest as formsFallback, onRequestPost as postForm } from '../functions/api/forms.ts';
import { onRequest as leads } from '../functions/leads/[[path]].ts';
import { localD1, localMailer } from './lib/local-d1.mjs';

const SITE = 'https://matchlogic.io';
const ADMIN = 'owner@example.com';
const SECOND = 'sales@example.com';

let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    console.log(`  ok   ${name}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL ${name}\n       ${String(error.message).split('\n').join('\n       ')}`);
  }
};

/** Runs a function the way Pages does and waits for its background work. */
async function call(handler, request, env) {
  const pending = [];
  const response = await handler({ request, env, waitUntil: (promise) => pending.push(promise) });
  await Promise.all(pending);
  return response;
}

const setup = (extra = {}) => {
  const db = localD1();
  const mailer = localMailer(extra.mailer);
  return { db, mailer, env: { LEADS_DB: db, MAILER: mailer, LEADS_NOTIFY_TO: `${ADMIN}, ${SECOND}`, ...extra.env } };
};

const trial = { form: 'free trail', page: '/free-trial', elapsed: 9000, fields: { first_name: 'Jane', last_name: 'Smith', work_email: 'Jane@Company.com', company_name: 'Acme Corp', ml_extra: '' } };
const formRequest = (body, headers = {}) =>
  new Request(`${SITE}/api/forms`, {
    method: 'POST',
    headers: { origin: SITE, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const rows = (db) => db.raw.prepare('SELECT * FROM leads ORDER BY id').all();

console.log('forms');

await test('a good submission is saved, and everyone on the list is emailed', async () => {
  const { db, mailer, env } = setup();
  const response = await call(postForm, formRequest(trial), env);
  assert.equal(response.status, 200);
  const [lead] = rows(db);
  assert.equal(lead.status, 'new');
  assert.equal(lead.email, 'jane@company.com');
  assert.equal(lead.name, 'Jane Smith');
  assert.equal(lead.company, 'Acme Corp');
  assert.equal(lead.site, 'matchlogic.io');
  assert.equal(lead.emailed, 2);
  assert.equal(JSON.parse(lead.fields).ml_extra, undefined, 'the trap field is not stored');
  assert.deepEqual(mailer.sent.map((m) => m.to), [ADMIN, SECOND]);
  assert.equal(mailer.sent[0].replyTo, 'jane@company.com');
  assert.match(mailer.sent[0].subject, /Free trial request: Jane Smith \(Acme Corp\)/);
  assert.match(mailer.sent[0].text, /https:\/\/matchlogic\.io\/leads/);
});

await test('the demo form: name, phone and record count are understood', async () => {
  const { db, mailer, env } = setup();
  const demo = { form: 'Get Demo', page: '/get-demo', elapsed: 20000, fields: { full_name: 'Sam Lee', work_email: 'sam@corp.io', company_name: 'Corp', phone_number: '+1 555 0100', number_of_records: '1m-10m' } };
  assert.equal((await call(postForm, formRequest(demo), env)).status, 200);
  const [lead] = rows(db);
  assert.equal(lead.name, 'Sam Lee');
  assert.equal(lead.phone, '+1 555 0100');
  assert.match(mailer.sent[0].subject, /^Demo request: Sam Lee/);
  assert.match(mailer.sent[0].text, /Number of records: 1m-10m/);
});

await test('the newsletter form, whose only field is called "name" and holds an email', async () => {
  const { db, mailer, env } = setup();
  assert.equal((await call(postForm, formRequest({ form: 'Footer Form', page: '/', elapsed: 5000, fields: { name: 'reader@site.org' } }), env)).status, 200);
  const [lead] = rows(db);
  assert.equal(lead.email, 'reader@site.org');
  assert.equal(lead.name, '');
  assert.match(mailer.sent[0].subject, /^Newsletter signup: reader@site\.org/);
});

await test('contact page submissions are named as such', async () => {
  const { mailer, env } = setup();
  await call(postForm, formRequest({ ...trial, page: '/contact-us' }), env);
  assert.match(mailer.sent[0].subject, /^Contact request:/);
});

await test('suspicious submissions are kept under spam and nobody is emailed', async () => {
  for (const body of [
    { ...trial, fields: { ...trial.fields, ml_extra: 'http://spam.example' } },
    { ...trial, elapsed: 120 },
  ]) {
    const { db, mailer, env } = setup();
    assert.equal((await call(postForm, formRequest(body), env)).status, 200);
    assert.equal(rows(db)[0].status, 'spam');
    assert.equal(mailer.sent.length, 0);
  }
  const { db, mailer, env } = setup();
  const plain = new Request(`${SITE}/api/forms`, { method: 'POST', headers: { origin: SITE, referer: `${SITE}/free-trial`, 'content-type': 'application/x-www-form-urlencoded' }, body: 'first_name=Bot&work_email=bot%40x.io' });
  const response = await call(postForm, plain, env);
  assert.equal(response.status, 303);
  assert.equal(rows(db)[0].status, 'spam');
  assert.equal(mailer.sent.length, 0);
});

await test('what is not our form is refused', async () => {
  const { db, env } = setup();
  assert.equal((await call(postForm, formRequest(trial, { origin: 'https://evil.example' }), env)).status, 403);
  assert.equal((await call(postForm, new Request(`${SITE}/api/forms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(trial) }), env)).status, 403);
  assert.equal((await call(postForm, formRequest({ form: 'x', fields: { name: 'not-an-email' } }), env)).status, 422);
  assert.equal((await call(postForm, formRequest('{bad json'), env)).status, 400);
  assert.equal((await call(postForm, formRequest({ form: 'x', fields: { a: 'x'.repeat(6000), e: 'a@b.co' } }), env)).status, 400);
  assert.equal((await call(postForm, formRequest('x'.repeat(30000)), env)).status, 400);
  assert.equal((await formsFallback()).status, 405);
  assert.equal(rows(db).length, 0);
});

await test('with nowhere to put a lead the visitor sees an error, not a thank-you', async () => {
  assert.equal((await call(postForm, formRequest(trial), {})).status, 503);
});

await test('one address that cannot be emailed does not hold back the other', async () => {
  const { db, mailer, env } = setup({ mailer: { fail: (mail) => mail.to === SECOND } });
  assert.equal((await call(postForm, formRequest(trial), env)).status, 200);
  assert.deepEqual(mailer.sent.map((m) => m.to), [ADMIN]);
  assert.equal(rows(db)[0].emailed, 1);
});

await test('a lead is still saved when email is down altogether', async () => {
  const { db, env } = setup({ mailer: { fail: () => true } });
  assert.equal((await call(postForm, formRequest(trial), env)).status, 200);
  assert.equal(rows(db).length, 1);
  assert.equal(rows(db)[0].emailed, 0);
});

await test('more than ten posts in ten minutes from one address are slowed down', async () => {
  const { db, env } = setup();
  for (let i = 0; i < 10; i++) assert.equal((await call(postForm, formRequest(trial), env)).status, 200);
  assert.equal((await call(postForm, formRequest(trial), env)).status, 429);
  assert.equal((await call(postForm, formRequest(trial, { 'cf-connecting-ip': '198.51.100.9' }), env)).status, 200, 'another address is not affected');
  assert.equal(rows(db).length, 11);
});

await test('the optional webhook: alone it must succeed, next to the inbox it is best effort', async () => {
  const realFetch = globalThis.fetch;
  const hits = [];
  let status = 200;
  globalThis.fetch = async (url, init) => {
    hits.push({ url: String(url), init });
    return new Response('x', { status });
  };
  try {
    assert.equal((await call(postForm, formRequest(trial), { FORMS_WEBHOOK_URL: 'https://hook.example/in', FORMS_WEBHOOK_SECRET: 's3' })).status, 200);
    assert.equal(hits[0].init.headers.authorization, 'Bearer s3');
    assert.equal(JSON.parse(hits[0].init.body).email, 'jane@company.com');
    status = 500;
    assert.equal((await call(postForm, formRequest(trial), { FORMS_WEBHOOK_URL: 'https://hook.example/in' })).status, 502);
    const { db, env } = setup({ env: { FORMS_WEBHOOK_URL: 'https://hook.example/in' } });
    assert.equal((await call(postForm, formRequest(trial), env)).status, 200, 'a failing webhook does not fail a saved lead');
    assert.equal(rows(db).length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

await test('Turnstile, when switched on, is enforced', async () => {
  const realFetch = globalThis.fetch;
  let success = true;
  globalThis.fetch = async () => new Response(JSON.stringify({ success }));
  try {
    const { db, env } = setup({ env: { TURNSTILE_SECRET_KEY: 'k' } });
    assert.equal((await call(postForm, formRequest(trial), env)).status, 403, 'no token');
    assert.equal((await call(postForm, formRequest({ ...trial, token: 'tok' }), env)).status, 200);
    success = false;
    assert.equal((await call(postForm, formRequest({ ...trial, token: 'tok' }), env)).status, 403);
    assert.equal(rows(db).length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

console.log('lead inbox');

const page = (path, { method = 'GET', cookie, form, origin = SITE, ip = '203.0.113.50' } = {}) =>
  new Request(`${SITE}${path}`, {
    method,
    headers: { ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}), 'cf-connecting-ip': ip, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
const linkFrom = (mail) => mail.text.match(/https:\/\/matchlogic\.io(\/leads\/auth\?token=[\w-]+)/)[1];

/** Signs in as an allowed address and returns the session cookie. */
async function signIn(env, mailer, email = ADMIN) {
  await call(leads, page('/leads/signin', { method: 'POST', form: { email } }), env);
  const link = linkFrom(mailer.sent.at(-1));
  const token = new URL(SITE + link).searchParams.get('token');
  const response = await call(leads, page('/leads/auth', { method: 'POST', form: { token } }), env);
  assert.equal(response.status, 303);
  return { cookie: response.headers.get('set-cookie').split(';')[0], link, token };
}

await test('without a session there is only a sign-in form, and nothing is indexable', async () => {
  const { env } = setup();
  await call(postForm, formRequest(trial), env);
  const response = await call(leads, page('/leads'), env);
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /Email me a link/);
  assert.doesNotMatch(html, /Jane Smith/);
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  // "no-referrer" would make browsers post this page's forms with "Origin: null" and lock everyone out
  assert.equal(response.headers.get('referrer-policy'), 'same-origin');
  assert.equal((await call(leads, page('/leads/signin', { method: 'POST', origin: 'null', form: { email: ADMIN } }), env)).status, 403);
  for (const path of ['/leads/export.csv', '/leads/anything']) assert.equal((await call(leads, page(path), env)).status, 303);
});

await test('a sign-in link goes only to allowed addresses, with the same answer either way', async () => {
  const { mailer, env } = setup();
  const stranger = await call(leads, page('/leads/signin', { method: 'POST', form: { email: 'stranger@example.com' } }), env);
  assert.equal(mailer.sent.length, 0);
  const allowed = await call(leads, page('/leads/signin', { method: 'POST', form: { email: ` ${ADMIN.toUpperCase()} ` } }), env);
  assert.equal(mailer.sent.length, 1);
  assert.equal(mailer.sent[0].to, ADMIN);
  assert.equal(await stranger.text(), await allowed.text());
});

await test('the link shows a button first, works once, and starts a session', async () => {
  const { db, mailer, env } = setup();
  await call(postForm, formRequest(trial), env);
  await call(leads, page('/leads/signin', { method: 'POST', form: { email: ADMIN } }), env);
  const link = linkFrom(mailer.sent.at(-1));
  const token = new URL(SITE + link).searchParams.get('token');

  // opening the link (as a mail scanner would) must not use it up
  const opened = await call(leads, page(link), env);
  assert.equal(opened.status, 200);
  assert.match(await opened.text(), /<button autofocus>Sign in<\/button>/);
  assert.equal((await call(leads, page(link), env)).status, 200);

  const started = await call(leads, page('/leads/auth', { method: 'POST', form: { token } }), env);
  assert.equal(started.status, 303);
  const setCookie = started.headers.get('set-cookie');
  assert.match(setCookie, /^__Host-ml_leads=[\w-]+; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/);

  assert.equal((await call(leads, page('/leads/auth', { method: 'POST', form: { token } }), env)).status, 400, 'second use');
  assert.equal((await call(leads, page(link), env)).status, 400);
  assert.equal((await call(leads, page('/leads/auth?token=nonsense'), env)).status, 400);

  const stored = db.raw.prepare('SELECT * FROM sessions').all();
  assert.equal(stored.length, 1);
  assert.ok(!setCookie.includes(stored[0].id_hash), 'only a hash of the session id is stored');

  const inbox = await call(leads, page('/leads', { cookie: setCookie.split(';')[0] }), env);
  assert.match(await inbox.text(), /Jane Smith/);
});

await test('an expired link does not work', async () => {
  const { db, mailer, env } = setup();
  await call(leads, page('/leads/signin', { method: 'POST', form: { email: ADMIN } }), env);
  const token = new URL(SITE + linkFrom(mailer.sent[0])).searchParams.get('token');
  db.raw.prepare('UPDATE signin_links SET expires_at = ?').run(Math.floor(Date.now() / 1000) - 1);
  assert.equal((await call(leads, page('/leads/auth', { method: 'POST', form: { token } }), env)).status, 400);
});

await test('sign-in requests are limited per visitor', async () => {
  const { mailer, env } = setup();
  for (let i = 0; i < 9; i++) await call(leads, page('/leads/signin', { method: 'POST', form: { email: ADMIN } }), env);
  assert.equal(mailer.sent.length, 4, 'four links per address in 15 minutes');
});

await test('everything a visitor typed is shown as text, never run as HTML', async () => {
  const { mailer, env } = setup();
  const nasty = { ...trial, fields: { ...trial.fields, first_name: '<script>alert(1)</script>', company_name: '"><img src=x onerror=alert(1)>' } };
  await call(postForm, formRequest(nasty), env);
  const { cookie } = await signIn(env, mailer);
  const html = await (await call(leads, page('/leads', { cookie }), env)).text();
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(mailer.sent[0].html, /<script>alert/);
});

await test('status, notes, search, export and delete', async () => {
  const { db, mailer, env } = setup();
  await call(postForm, formRequest(trial), env);
  await call(postForm, formRequest({ form: 'Get Demo', page: '/get-demo', elapsed: 9000, fields: { full_name: '=HYPERLINK("http://x")', work_email: 'sam@corp.io', company_name: 'Corp' } }), env);
  const { cookie } = await signIn(env, mailer);

  let response = await call(leads, page('/leads/update', { method: 'POST', cookie, form: { id: '1', status: 'done', back: '/leads?status=new' } }), env);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/leads?status=new');
  assert.equal(rows(db)[0].status, 'done');

  await call(leads, page('/leads/update', { method: 'POST', cookie, form: { id: '1', note: 'Called, follow up Monday', back: 'https://evil.example/' } }), env);
  assert.equal(rows(db)[0].note, 'Called, follow up Monday');
  assert.equal(rows(db)[0].status, 'done', 'saving a note leaves the status alone');

  response = await call(leads, page('/leads/update', { method: 'POST', cookie, form: { id: '2', status: 'nonsense', back: 'https://evil.example/' } }), env);
  assert.equal(response.headers.get('location'), '/leads', 'never redirects off the inbox');
  assert.equal(rows(db)[1].status, 'new');

  const fresh = await (await call(leads, page('/leads', { cookie }), env)).text();
  assert.doesNotMatch(fresh, /Jane Smith/, 'done leads leave the New tab');
  const done = await (await call(leads, page('/leads?status=done', { cookie }), env)).text();
  assert.match(done, /Jane Smith/);
  assert.match(done, /Called, follow up Monday/);
  const found = await (await call(leads, page('/leads?status=all&q=acme', { cookie }), env)).text();
  assert.match(found, /Jane Smith/);
  assert.doesNotMatch(found, /sam@corp\.io/);

  const csv = await call(leads, page('/leads/export.csv', { cookie }), env);
  const text = await csv.text();
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(text, /"jane@company\.com"/);
  assert.match(text, /"'=HYPERLINK\(""http:\/\/x""\)"/, 'a cell that looks like a formula is defused');

  await call(leads, page('/leads/delete', { method: 'POST', cookie, form: { id: '2' } }), env);
  assert.equal(rows(db).length, 1);
});

await test('changes need a session and must come from the inbox itself', async () => {
  const { db, mailer, env } = setup();
  await call(postForm, formRequest(trial), env);
  const { cookie } = await signIn(env, mailer);
  assert.equal((await call(leads, page('/leads/update', { method: 'POST', form: { id: '1', status: 'spam' } }), env)).status, 303);
  assert.equal((await call(leads, page('/leads/update', { method: 'POST', cookie, origin: 'https://evil.example', form: { id: '1', status: 'spam' } }), env)).status, 403);
  assert.equal((await call(leads, page('/leads/delete', { method: 'POST', cookie, origin: null, form: { id: '1' } }), env)).status, 403);
  assert.equal(rows(db)[0].status, 'new');
  assert.equal((await call(leads, page('/leads', { method: 'PUT', cookie }), env)).status, 405);
});

await test('signing out, and being taken off the list, both end the session', async () => {
  const { mailer, env } = setup();
  const { cookie } = await signIn(env, mailer);
  assert.match(await (await call(leads, page('/leads', { cookie }), env)).text(), /Sign out/);
  const out = await call(leads, page('/leads/signout', { method: 'POST', cookie }), env);
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.match(await (await call(leads, page('/leads', { cookie }), env)).text(), /Email me a link/);

  const again = await signIn(env, mailer, SECOND);
  env.LEADS_NOTIFY_TO = ADMIN;
  assert.match(await (await call(leads, page('/leads', { cookie: again.cookie }), env)).text(), /Email me a link/);
});

await test('LEADS_ADMINS, when set, decides who may sign in', async () => {
  const { mailer, env } = setup({ env: { LEADS_ADMINS: 'boss@example.com' } });
  await call(leads, page('/leads/signin', { method: 'POST', form: { email: ADMIN } }), env);
  assert.equal(mailer.sent.length, 0);
  await call(leads, page('/leads/signin', { method: 'POST', form: { email: 'boss@example.com' } }), env);
  assert.equal(mailer.sent.length, 1);
});

await test('without a database the inbox says so', async () => {
  assert.equal((await call(leads, page('/leads'), {})).status, 503);
});

console.log(failed ? `\n${failed} test(s) failed` : '\nall passed');
process.exit(failed ? 1 : 0);
