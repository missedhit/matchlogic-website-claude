// Outgoing email. The site's functions cannot hold an email binding themselves,
// so they call the small mailer Worker (workers/mailer) through a service binding.
// That Worker has no public address.
import { describeForm } from './leads.ts';
import type { Env, Lead } from './types.ts';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
}

export const addresses = (list: string | undefined): string[] =>
  (list ?? '')
    .split(',')
    .map((address) => address.trim().toLowerCase())
    .filter((address) => /^[^\s@,]+@[^\s@,]+\.[^\s@,]{2,}$/.test(address));

export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export async function sendMail(env: Env, mail: Mail): Promise<boolean> {
  if (!env.MAILER) return false;
  try {
    const response = await env.MAILER.fetch('https://mailer.internal/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(mail),
    });
    if (!response.ok) console.error(`Mailer refused a message to ${mail.to}: ${(await response.text()).slice(0, 300)}`);
    return response.ok;
  } catch (error) {
    console.error('Mailer could not be reached.', error);
    return false;
  }
}

const label = (key: string) => key.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** The notification a new lead produces. Replying to it answers the lead. */
export function leadMail(lead: Lead, id: number, origin: string): Omit<Mail, 'to'> {
  const kind = describeForm(lead.form, lead.page);
  const who = [lead.name, lead.company && `(${lead.company})`].filter(Boolean).join(' ') || lead.email;
  const rows: [string, string][] = Object.entries(lead.fields)
    .filter(([, value]) => value)
    .map(([key, value]) => [label(key), value]);
  rows.push(['Page', `https://${lead.site}${lead.page}`]);
  if (lead.country) rows.push(['Country', lead.country]);
  const inbox = `${origin}/leads`;

  const text = [`${kind} from ${who}`, '', ...rows.map(([key, value]) => `${key}: ${value}`), '', `All leads: ${inbox}`, 'Reply to this email to answer them directly.'].join('\n');

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1b1028;max-width:560px">
<p style="margin:0 0 4px;font-size:13px;color:#6b5a85">${escapeHtml(kind)}</p>
<h1 style="margin:0 0 18px;font-size:20px;font-weight:600">${escapeHtml(who)}</h1>
<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%">
${rows.map(([key, value]) => `<tr><td style="padding:7px 16px 7px 0;border-top:1px solid #ece6f5;color:#6b5a85;white-space:nowrap;vertical-align:top">${escapeHtml(key)}</td><td style="padding:7px 0;border-top:1px solid #ece6f5">${escapeHtml(value)}</td></tr>`).join('\n')}
</table>
<p style="margin:22px 0 0"><a href="${escapeHtml(inbox)}" style="display:inline-block;padding:10px 18px;background:#5a189a;color:#ffffff;text-decoration:none;border-radius:6px">Open the lead inbox</a></p>
<p style="margin:14px 0 0;font-size:13px;color:#6b5a85">Reply to this email to answer them directly. Lead number ${id}.</p>
</div>`;

  return { subject: `${kind}: ${who}`.slice(0, 200), text, html, replyTo: lead.email };
}
