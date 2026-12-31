// POST /api/forms : receives every form on the site (trial, demo, contact, newsletter).
//
// What happens to a submission:
//   1. it is checked (same site, sane size, has an email address),
//   2. it is saved in the lead inbox (Cloudflare D1, see docs/leads.md),
//   3. an email goes to the addresses in LEADS_NOTIFY_TO.
// The visitor gets "thank you" only once step 2 has worked, so a lead is never lost quietly.
//
// Suspicious submissions (sent without the page script, sent within a second of the
// page opening, or with the hidden trap field filled) are still saved, under "Spam",
// and nobody is emailed. Nothing is thrown away.
//
// Settings live on the Cloudflare Pages project: see server/types.ts for the list.
import { overLimit, markEmailed, saveLead, summarise } from '../../server/leads.ts';
import { addresses, leadMail, sendMail } from '../../server/mail.ts';
import type { Context, Env, Lead } from '../../server/types.ts';

const MAX_BODY_BYTES = 20_000;
const MAX_FIELDS = 30;
const MAX_VALUE_LENGTH = 5_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Hidden field the page script adds. People never see it; form-filling robots fill it. */
const TRAP_FIELD = 'ml_extra';
/** Nobody fills a form in less than this many milliseconds after the page opens. */
const TOO_FAST_MS = 800;

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

/** A browser form post always carries its origin. Anything else is not our form. */
function sameOrigin(request: Request): boolean {
  const source = request.headers.get('origin') ?? request.headers.get('referer');
  if (!source) return false;
  try {
    return new URL(source).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

async function readSubmission(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return null;
  const type = request.headers.get('content-type') ?? '';

  let form = '';
  let page = '';
  let token = '';
  let elapsed: number | null = null;
  let entries: [string, unknown][] = [];

  if (type.includes('application/json')) {
    let data: any;
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!data || typeof data !== 'object' || !data.fields || typeof data.fields !== 'object') return null;
    form = String(data.form ?? '');
    page = String(data.page ?? '');
    token = String(data.token ?? '');
    elapsed = typeof data.elapsed === 'number' ? data.elapsed : null;
    entries = Object.entries(data.fields);
  } else if (type.includes('application/x-www-form-urlencoded')) {
    // plain HTML post, used when the page script did not run
    entries = [...new URLSearchParams(raw).entries()];
    const sent = entries.find(([key]) => key === 'cf-turnstile-response');
    token = sent ? String(sent[1]) : '';
    entries = entries.filter(([key]) => key !== 'cf-turnstile-response');
    page = (() => {
      try {
        return new URL(request.headers.get('referer') ?? '').pathname;
      } catch {
        return '';
      }
    })();
  } else {
    return null;
  }

  if (entries.length === 0 || entries.length > MAX_FIELDS) return null;
  const fields: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (typeof value !== 'string' || value.length > MAX_VALUE_LENGTH || key.length > 100) return null;
    fields[key] = value.trim();
  }
  const trapped = Boolean(fields[TRAP_FIELD]);
  delete fields[TRAP_FIELD];
  const plainPost = !type.includes('application/json');
  return {
    form: form.slice(0, 100),
    page: (page.startsWith('/') ? page : '/').slice(0, 300),
    token,
    fields,
    plainPost,
    suspicious: plainPost || trapped || (elapsed !== null && elapsed < TOO_FAST_MS),
  };
}

async function turnstileOk(secret: string, token: string, request: Request): Promise<boolean> {
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token });
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) body.set('remoteip', ip);
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}

async function postToWebhook(env: Env, lead: Lead): Promise<boolean> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (env.FORMS_WEBHOOK_SECRET) headers.authorization = `Bearer ${env.FORMS_WEBHOOK_SECRET}`;
  try {
    const response = await fetch(env.FORMS_WEBHOOK_URL as string, {
      method: 'POST',
      headers,
      body: JSON.stringify({ form: lead.form || 'unknown', page: lead.page, email: lead.email, fields: lead.fields, submittedAt: new Date().toISOString() }),
    });
    if (!response.ok) console.error(`Form webhook answered ${response.status}.`);
    return response.ok;
  } catch (error) {
    console.error('Form webhook could not be reached.', error);
    return false;
  }
}

async function notify(env: Env, lead: Lead, id: number, origin: string): Promise<void> {
  const mail = leadMail(lead, id, origin);
  let sent = 0;
  // one message per person, so that one bad address does not hold back the others
  for (const to of addresses(env.LEADS_NOTIFY_TO)) if (await sendMail(env, { ...mail, to })) sent++;
  if (env.LEADS_DB && sent) await markEmailed(env.LEADS_DB, id, sent);
  if (!sent) console.error(`Lead ${id} was saved but no notification email went out.`);
}

export async function onRequestPost({ request, env, waitUntil }: Context): Promise<Response> {
  if (!sameOrigin(request)) return json(403, { ok: false, error: 'forbidden' });

  const submission = await readSubmission(request);
  if (!submission) return json(400, { ok: false, error: 'bad_request' });

  // every form on the site asks for an email address
  const email = Object.values(submission.fields).find((value) => EMAIL.test(value));
  if (!email) return json(422, { ok: false, error: 'invalid_email' });

  if (env.TURNSTILE_SECRET_KEY && !(await turnstileOk(env.TURNSTILE_SECRET_KEY, submission.token, request))) {
    return json(403, { ok: false, error: 'verification_failed' });
  }

  if (!env.LEADS_DB && !env.FORMS_WEBHOOK_URL) {
    console.error('Form submission dropped: neither LEADS_DB nor FORMS_WEBHOOK_URL is set.');
    return json(503, { ok: false, error: 'not_configured' });
  }

  const url = new URL(request.url);
  const lead: Lead = {
    form: submission.form,
    site: url.host,
    page: submission.page,
    email: email.toLowerCase(),
    ...summarise(submission.fields, email),
    fields: submission.fields,
    country: String((request as any).cf?.country ?? ''),
    status: submission.suspicious ? 'spam' : 'new',
  };

  if (env.LEADS_DB) {
    const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
    try {
      if (await overLimit(env.LEADS_DB, `form:${ip}`, 10, 600)) return json(429, { ok: false, error: 'slow_down' });
      const id = await saveLead(env.LEADS_DB, lead);
      if (lead.status === 'new') {
        waitUntil(notify(env, lead, id, url.origin));
        if (env.FORMS_WEBHOOK_URL) waitUntil(postToWebhook(env, lead));
      }
    } catch (error) {
      console.error('Lead could not be saved.', error);
      return json(500, { ok: false, error: 'storage_failed' });
    }
  } else if (!(await postToWebhook(env, lead))) {
    // no inbox configured: the webhook is the only place the lead can go, so it has to work
    return json(502, { ok: false, error: 'delivery_failed' });
  }

  if (submission.plainPost) {
    // no script on the page: send the browser somewhere sensible
    const back = submission.fields.work_email ? '/trial-thank-you' : submission.page || '/';
    return new Response(null, { status: 303, headers: { location: back } });
  }
  return json(200, { ok: true });
}

export function onRequest(): Response {
  return json(405, { ok: false, error: 'method_not_allowed' });
}
