// POST /api/forms : receives the site's lead forms (free trial, contact, newsletter).
//
// Cloudflare Pages Function. Settings (Pages project > Settings > Variables and secrets):
//   FORMS_WEBHOOK_URL      required. Each submission is POSTed there as JSON
//                          (Zoho Flow, Zapier, Make, n8n or any endpoint of your own).
//   FORMS_WEBHOOK_SECRET   optional. Sent as "Authorization: Bearer <secret>".
//   TURNSTILE_SECRET_KEY   optional. When set, a valid Turnstile token is required
//                          (pair it with PUBLIC_TURNSTILE_SITE_KEY at build time).
//
// Without FORMS_WEBHOOK_URL the function answers 503, so the visitor sees the form's
// error message instead of a "thank you" for a lead that went nowhere.

interface Env {
  FORMS_WEBHOOK_URL?: string;
  FORMS_WEBHOOK_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;
}

interface Context {
  request: Request;
  env: Env;
}

const MAX_BODY_BYTES = 20_000;
const MAX_FIELDS = 30;
const MAX_VALUE_LENGTH = 5_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
  return { form: form.slice(0, 100), page: page.slice(0, 300), token, fields, plainPost: !type.includes('application/json') };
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

export async function onRequestPost({ request, env }: Context): Promise<Response> {
  if (!sameOrigin(request)) return json(403, { ok: false, error: 'forbidden' });

  const submission = await readSubmission(request);
  if (!submission) return json(400, { ok: false, error: 'bad_request' });

  // every form on the site asks for an email address
  const email = Object.values(submission.fields).find((value) => EMAIL.test(value));
  if (!email) return json(422, { ok: false, error: 'invalid_email' });

  if (env.TURNSTILE_SECRET_KEY && !(await turnstileOk(env.TURNSTILE_SECRET_KEY, submission.token, request))) {
    return json(403, { ok: false, error: 'verification_failed' });
  }

  if (!env.FORMS_WEBHOOK_URL) {
    console.error('Form submission dropped: FORMS_WEBHOOK_URL is not set.');
    return json(503, { ok: false, error: 'not_configured' });
  }

  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (env.FORMS_WEBHOOK_SECRET) headers.authorization = `Bearer ${env.FORMS_WEBHOOK_SECRET}`;

  let delivered = false;
  try {
    const response = await fetch(env.FORMS_WEBHOOK_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        form: submission.form || 'unknown',
        page: submission.page,
        email,
        fields: submission.fields,
        submittedAt: new Date().toISOString(),
      }),
    });
    delivered = response.ok;
    if (!delivered) console.error(`Form webhook answered ${response.status}.`);
  } catch (error) {
    console.error('Form webhook could not be reached.', error);
  }
  if (!delivered) return json(502, { ok: false, error: 'delivery_failed' });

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
