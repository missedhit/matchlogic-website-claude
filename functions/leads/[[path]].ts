// /leads : the lead inbox. A small private page that lists what the site's forms received.
//
//   GET  /leads              the list (or the sign-in form)
//   POST /leads/signin       email a one-time sign-in link
//   GET  /leads/auth?token=  confirm page for that link
//   POST /leads/auth         start the session
//   POST /leads/update       change a lead's status or note
//   POST /leads/delete       remove a lead for good
//   GET  /leads/export.csv   download everything
//   POST /leads/signout
//
// Plain server-rendered HTML, no page script. How sign-in works: server/auth.ts.
import { admins, consumeSigninLink, createSession, createSigninLink, endSession, peekSigninLink, signedIn } from '../../server/auth.ts';
import { countsByStatus, deleteLead, describeForm, everyLead, listLeads, overLimit, PER_PAGE, STATUSES, updateLead } from '../../server/leads.ts';
import { escapeHtml as e, sendMail } from '../../server/mail.ts';
import type { Context, D1, Env, LeadRow, LeadStatus } from '../../server/types.ts';

const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
  // not "no-referrer": with that, browsers send "Origin: null" on this page's own form posts,
  // and the same-site check below would refuse them. "same-origin" still tells other sites nothing.
  'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

const CSS = `
*{box-sizing:border-box}
body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1b1028;background:#f7f4fb}
a{color:#5a189a}
header{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;padding:14px 24px;background:#150426;color:#fff}
header h1{margin:0;font-size:17px;font-weight:600;letter-spacing:.01em}
header .who{margin-left:auto;font-size:13px;color:#cdbfe3}
header form{margin:0}
main{max-width:1180px;margin:0 auto;padding:24px}
.box{max-width:420px;margin:9vh auto 0;padding:32px;background:#fff;border:1px solid #e6dff1;border-radius:14px;box-shadow:0 24px 48px -28px rgba(36,0,70,.3)}
.box h1{margin:0 0 8px;font-size:22px}
.box p{margin:0 0 18px;color:#5b4d70}
label{display:block;margin:0 0 6px;font-size:13px;color:#5b4d70}
input[type=email],input[type=search],textarea{width:100%;padding:10px 12px;font:inherit;color:inherit;background:#fff;border:1px solid #cfc4e0;border-radius:8px}
textarea{min-height:70px;resize:vertical}
input:focus,textarea:focus,button:focus-visible,a:focus-visible{outline:2px solid #9d4edd;outline-offset:2px}
button{padding:9px 16px;font:inherit;font-weight:500;color:#fff;background:#5a189a;border:1px solid #5a189a;border-radius:8px;cursor:pointer}
button:hover{background:#4a1183}
button.quiet{color:#3d2a5c;background:#fff;border-color:#cfc4e0;font-weight:400}
button.quiet:hover{background:#f1ebf9}
button.danger{color:#a1123a;background:#fff;border-color:#e7b3c2;font-weight:400}
header button.quiet{color:#fff;background:transparent;border-color:#5b4d70;padding:6px 12px;font-size:13px}
.bar{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;margin:0 0 18px}
.tabs{display:flex;flex-wrap:wrap;gap:6px}
.tabs a{padding:7px 13px;color:#3d2a5c;text-decoration:none;background:#fff;border:1px solid #dcd2ea;border-radius:999px}
.tabs a[aria-current]{color:#fff;background:#5a189a;border-color:#5a189a}
.tabs b{font-weight:500;opacity:.75;margin-left:4px}
.search{display:flex;gap:8px;margin-left:auto}
.search input{width:230px}
.lead{margin:0 0 12px;padding:18px 20px;background:#fff;border:1px solid #e6dff1;border-radius:12px}
.lead.spam{opacity:.72}
.top{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline}
.top h2{margin:0;font-size:17px;font-weight:600}
.kind{padding:2px 9px;font-size:12px;color:#5a189a;background:#f1e7fb;border-radius:999px}
.when{margin-left:auto;font-size:13px;color:#6b5a85;white-space:nowrap}
.facts{display:flex;flex-wrap:wrap;gap:4px 22px;margin:8px 0 0;padding:0;list-style:none;color:#3d2a5c}
.facts span{color:#8a7aa3}
.note{margin:10px 0 0;padding:9px 12px;white-space:pre-wrap;background:#fbf7e9;border-left:3px solid #e2c044;border-radius:4px}
.acts{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;margin:14px 0 0}
.acts form{margin:0}
.acts button{padding:6px 12px;font-size:13px}
details{font-size:13px}
summary{padding:6px 2px;color:#5a189a;cursor:pointer}
details form{display:grid;gap:8px;min-width:min(420px,78vw);margin:6px 0 0}
.empty{padding:56px 20px;text-align:center;color:#6b5a85;background:#fff;border:1px dashed #d5c9e6;border-radius:12px}
.pages{display:flex;gap:14px;align-items:center;justify-content:center;margin:22px 0 0}
.msg{margin:0 0 16px;padding:10px 14px;background:#eaf7ee;border:1px solid #b9e1c4;border-radius:8px}
.foot{margin:26px 0 0;font-size:13px;color:#6b5a85}
@media (max-width:640px){main{padding:16px}.search{margin-left:0;width:100%}.search input{width:100%}.when{margin-left:0;width:100%}}
`;

function page(title: string, body: string, status = 200, headers: Record<string, string> = {}): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${e(title)}</title><link rel="icon" href="/assets/fav-icon-web-profile-b64d5c.png"><style>${CSS}</style></head><body>${body}</body></html>`;
  return new Response(html, { status, headers: { ...HEADERS, ...headers } });
}

const redirect = (location: string, headers: Record<string, string> = {}) => new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store', ...headers } });

const box = (title: string, inner: string, status = 200) => page(title, `<main><div class="box"><h1>${e(title)}</h1>${inner}</div></main>`, status);

function sameOrigin(request: Request): boolean {
  const source = request.headers.get('origin') ?? request.headers.get('referer');
  if (!source) return false;
  try {
    return new URL(source).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

const signinForm = (note = '') =>
  box(
    'Lead inbox',
    `${note}<p>Enter your email address and we will send you a sign-in link.</p>
<form method="post" action="/leads/signin"><label for="email">Email address</label><input id="email" name="email" type="email" autocomplete="email" required autofocus>
<p style="margin:16px 0 0"><button>Email me a link</button></p></form>`,
  );

async function requestLink(request: Request, env: Env, db: D1): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const email = String(form?.get('email') ?? '').trim().toLowerCase().slice(0, 200);
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const tooMany = (await overLimit(db, `signin:ip:${ip}`, 6, 900)) || (await overLimit(db, `signin:to:${email}`, 4, 900));

  if (!tooMany && admins(env).includes(email)) {
    const token = await createSigninLink(db, email);
    const link = `${new URL(request.url).origin}/leads/auth?token=${token}`;
    const sent = await sendMail(env, {
      to: email,
      subject: 'Your sign-in link for the MatchLogic lead inbox',
      text: `Open this link to sign in to the lead inbox. It works once and expires in 15 minutes.\n\n${link}\n\nIf you did not ask for it, ignore this email.`,
      html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1b1028"><p>Use this button to sign in to the lead inbox. It works once and expires in 15 minutes.</p><p><a href="${e(link)}" style="display:inline-block;padding:10px 18px;background:#5a189a;color:#ffffff;text-decoration:none;border-radius:6px">Sign in</a></p><p style="font-size:13px;color:#6b5a85">If you did not ask for it, ignore this email.</p></div>`,
    });
    if (!sent) console.error(`Sign-in link for ${email} could not be emailed.`);
  }
  // the same answer whether or not the address is allowed, so the list cannot be guessed
  return box('Check your inbox', '<p>If that address may use the lead inbox, a sign-in link is on its way. It expires in 15 minutes.</p><p style="margin:0"><a href="/leads">Back</a></p>');
}

const expired = () => box('That link no longer works', '<p>Sign-in links work once and expire after 15 minutes.</p><p style="margin:0"><a href="/leads">Ask for a new one</a></p>', 400);

const when = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return e(iso);
  const text = `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 16)} UTC`;
  return `<time datetime="${e(iso)}">${text}</time>`;
};

const label = (key: string) => key.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function leadCard(row: LeadRow, back: string): string {
  let fields: Record<string, string> = {};
  try {
    fields = JSON.parse(row.fields);
  } catch {
    /* shown without the extra fields */
  }
  // what is already shown as the heading, email, company and phone is not repeated
  const shown = new Set([row.email, row.name, row.company, row.phone].filter(Boolean));
  const others = Object.entries(fields).filter(([key, value]) => value && key !== 'first_name' && key !== 'last_name' && !shown.has(value) && !shown.has(value.toLowerCase()));

  const facts = [
    `<li><a href="mailto:${e(row.email)}">${e(row.email)}</a></li>`,
    row.company && `<li><span>Company</span> ${e(row.company)}</li>`,
    row.phone && `<li><span>Phone</span> ${e(row.phone)}</li>`,
    ...others.map(([key, value]) => `<li><span>${e(label(key))}</span> ${e(value)}</li>`),
    `<li><span>Page</span> ${e(row.page)}</li>`,
    row.country && `<li><span>Country</span> ${e(row.country)}</li>`,
    !/^matchlogic\.io$/.test(row.site) && `<li><span>Sent from</span> ${e(row.site)}</li>`,
  ].filter(Boolean);

  const act = (status: LeadStatus, text: string, quiet = true) =>
    `<form method="post" action="/leads/update"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="status" value="${status}"><input type="hidden" name="back" value="${e(back)}"><button${quiet ? ' class="quiet"' : ''}>${text}</button></form>`;

  const actions =
    row.status === 'new'
      ? act('done', 'Mark as done', false) + act('spam', 'Spam')
      : row.status === 'done'
        ? act('new', 'Reopen')
        : act('new', 'Not spam');

  return `<article class="lead ${e(row.status)}">
<div class="top"><h2>${e(row.name || row.email)}</h2><span class="kind">${e(describeForm(row.form, row.page))}</span><span class="when">${when(row.created_at)}</span></div>
<ul class="facts">${facts.join('')}</ul>
${row.note ? `<p class="note">${e(row.note)}</p>` : ''}
<div class="acts">${actions}
<details><summary>${row.note ? 'Edit note' : 'Add a note'}</summary><form method="post" action="/leads/update"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="back" value="${e(back)}"><label for="note-${row.id}">Note</label><textarea id="note-${row.id}" name="note" maxlength="2000">${e(row.note)}</textarea><div><button class="quiet">Save note</button></div></form></details>
<details><summary>Delete</summary><form method="post" action="/leads/delete"><input type="hidden" name="id" value="${row.id}"><input type="hidden" name="back" value="${e(back)}"><span>This removes the lead for good.</span><div><button class="danger">Delete permanently</button></div></form></details>
</div></article>`;
}

async function inbox(request: Request, db: D1, email: string): Promise<Response> {
  const url = new URL(request.url);
  const wanted = url.searchParams.get('status') ?? 'new';
  const status = (['all', ...STATUSES].includes(wanted) ? wanted : 'new') as LeadStatus | 'all';
  const search = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const current = Math.max(1, Math.min(10000, Number(url.searchParams.get('p')) || 1));

  const [counts, list] = await Promise.all([countsByStatus(db), listLeads(db, { status, search, page: current })]);
  const link = (change: Record<string, string | number>) => {
    const params = new URLSearchParams({ status, ...(search ? { q: search } : {}), ...Object.fromEntries(Object.entries(change).map(([k, v]) => [k, String(v)])) });
    if (params.get('p') === '1') params.delete('p');
    return `/leads?${params}`;
  };
  const back = link({ p: current });
  const tab = (key: LeadStatus | 'all', text: string, count: number) => `<a href="${e(link({ status: key, p: 1 }))}"${key === status ? ' aria-current="page"' : ''}>${text}<b>${count}</b></a>`;
  const pages = Math.max(1, Math.ceil(list.total / PER_PAGE));

  const body = `<header><h1>MatchLogic lead inbox</h1><span class="who">${e(email)}</span><form method="post" action="/leads/signout"><button class="quiet">Sign out</button></form></header>
<main>
<div class="bar"><nav class="tabs" aria-label="Filter">${tab('new', 'New', counts.new)}${tab('done', 'Done', counts.done)}${tab('all', 'All', counts.new + counts.done)}${tab('spam', 'Spam', counts.spam)}</nav>
<form class="search" method="get" action="/leads"><input type="hidden" name="status" value="${e(status)}"><input type="search" name="q" value="${e(search)}" placeholder="Name, email or company" aria-label="Search"><button class="quiet">Search</button></form></div>
${list.rows.length ? list.rows.map((row) => leadCard(row, back)).join('\n') : `<p class="empty">${search ? 'Nothing matches that search.' : status === 'new' ? 'No new leads. New form submissions appear here and are emailed to you.' : 'Nothing here.'}</p>`}
${pages > 1 ? `<nav class="pages" aria-label="Pages">${current > 1 ? `<a href="${e(link({ p: current - 1 }))}">Newer</a>` : ''}<span>Page ${current} of ${pages}</span>${current < pages ? `<a href="${e(link({ p: current + 1 }))}">Older</a>` : ''}</nav>` : ''}
<p class="foot">${list.total} shown in this view. <a href="/leads/export.csv">Download everything as CSV</a></p>
</main>`;
  return page('Lead inbox', body);
}

const cell = (value: unknown) => {
  let text = String(value ?? '');
  // a cell that starts like a formula would be run by a spreadsheet
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

async function exportCsv(db: D1): Promise<Response> {
  const rows = await everyLead(db);
  const head = ['id', 'received_utc', 'status', 'type', 'name', 'email', 'company', 'phone', 'page', 'site', 'country', 'note', 'all_fields'];
  const lines = rows.map((r) => [r.id, r.created_at, r.status, describeForm(r.form, r.page), r.name, r.email, r.company, r.phone, r.page, r.site, r.country, r.note, r.fields].map(cell).join(','));
  return new Response(`\ufeff${head.join(',')}\r\n${lines.join('\r\n')}\r\n`, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="matchlogic-leads-${new Date().toISOString().slice(0, 10)}.csv"`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });
}

/** Only ever send the browser back to a /leads address. */
const safeBack = (value: unknown) => (typeof value === 'string' && /^\/leads(\?[\w=&%.+-]*)?$/.test(value) ? value : '/leads');

export async function onRequest({ request, env }: Context): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/leads';
  const method = request.method;
  const db = env.LEADS_DB;

  if (!db) return box('Lead inbox is not set up', '<p>This site has no lead database connected yet.</p>', 503);
  if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'GET, POST' } });
  if (method === 'POST' && !sameOrigin(request)) return box('Request refused', '<p>That request did not come from this page.</p>', 403);

  // --- signing in, open to anyone
  if (path === '/leads/signin' && method === 'POST') return requestLink(request, env, db);
  if (path === '/leads/auth' && method !== 'POST') {
    const token = url.searchParams.get('token') ?? '';
    if (!(await peekSigninLink(db, token))) return expired();
    // a button, not an automatic sign-in: mail scanners open links, they do not press buttons
    return box('Sign in to the lead inbox', `<form method="post" action="/leads/auth"><input type="hidden" name="token" value="${e(token)}"><button autofocus>Sign in</button></form>`);
  }
  if (path === '/leads/auth' && method === 'POST') {
    const token = String((await request.formData().catch(() => null))?.get('token') ?? '');
    const email = await consumeSigninLink(db, token);
    if (!email || !admins(env).includes(email)) return expired();
    return redirect('/leads', { 'set-cookie': await createSession(db, email) });
  }

  // --- everything below needs a session
  const email = await signedIn(db, request, env);
  if (!email) {
    if (method === 'POST') return redirect('/leads');
    if (path !== '/leads') return redirect('/leads');
    return signinForm(env.MAILER && admins(env).length ? '' : '<p class="msg" style="background:#fdf3e7;border-color:#f0d3a8">Email sign-in is not configured for this site yet.</p>');
  }

  if (method === 'POST') {
    if (path === '/leads/signout') return redirect('/leads', { 'set-cookie': await endSession(db, request) });
    const form = await request.formData().catch(() => null);
    if (!form) return redirect('/leads');
    const id = Number(form.get('id'));
    if (!Number.isInteger(id) || id < 1) return redirect('/leads');
    if (path === '/leads/update') {
      const status = String(form.get('status') ?? '');
      const note = form.get('note');
      await updateLead(db, id, { status: STATUSES.includes(status as LeadStatus) ? (status as LeadStatus) : undefined, note: typeof note === 'string' ? note.trim() : undefined });
    } else if (path === '/leads/delete') {
      await deleteLead(db, id);
    }
    return redirect(safeBack(form.get('back')));
  }

  if (path === '/leads/export.csv') return exportCsv(db);
  if (path === '/leads') return inbox(request, db, email);
  return redirect('/leads');
}
