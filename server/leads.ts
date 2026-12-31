// The lead store. One table in Cloudflare D1, see migrations/0001_leads.sql.
import type { D1, Lead, LeadRow, LeadStatus } from './types.ts';

export const STATUSES: LeadStatus[] = ['new', 'done', 'spam'];
export const PER_PAGE = 50;

const now = () => Math.floor(Date.now() / 1000);

/** What a form is, in words a person would use. */
export function describeForm(form: string, page: string): string {
  const name = form.toLowerCase();
  if (name.includes('footer')) return 'Newsletter signup';
  if (name.includes('demo')) return 'Demo request';
  if (page.startsWith('/contact')) return 'Contact request';
  if (name.includes('trail') || name.includes('trial')) return 'Free trial request';
  return form || 'Form';
}

/** Picks the person, company and phone out of whatever a form called its fields. */
export function summarise(fields: Record<string, string>, email: string) {
  const pick = (...keys: string[]) => keys.map((key) => fields[key]).find((value) => value && value !== email) ?? '';
  const name = pick('full_name', 'fullname') || [pick('first_name'), pick('last_name')].filter(Boolean).join(' ') || (fields.name?.includes('@') ? '' : pick('name'));
  return {
    name: name.slice(0, 200),
    company: pick('company_name', 'company', 'organisation', 'organization').slice(0, 200),
    phone: pick('phone_number', 'phone', 'mobile').slice(0, 60),
  };
}

export async function saveLead(db: D1, lead: Lead): Promise<number> {
  const result = await db
    .prepare(
      `INSERT INTO leads (created_at, form, site, page, email, name, company, phone, fields, status, country)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(new Date().toISOString(), lead.form, lead.site, lead.page, lead.email, lead.name, lead.company, lead.phone, JSON.stringify(lead.fields), lead.status, lead.country)
    .run();
  return Number(result.meta.last_row_id ?? 0);
}

export async function markEmailed(db: D1, id: number, count: number): Promise<void> {
  await db.prepare('UPDATE leads SET emailed = ? WHERE id = ?').bind(count, id).run();
}

export async function countsByStatus(db: D1): Promise<Record<LeadStatus, number>> {
  const { results } = await db.prepare('SELECT status, COUNT(*) AS n FROM leads GROUP BY status').all<{ status: LeadStatus; n: number }>();
  const counts: Record<LeadStatus, number> = { new: 0, done: 0, spam: 0 };
  for (const row of results) if (row.status in counts) counts[row.status] = Number(row.n);
  return counts;
}

export async function listLeads(db: D1, options: { status: LeadStatus | 'all'; search: string; page: number }) {
  const where: string[] = [];
  const values: unknown[] = [];
  if (options.status === 'all') where.push("status != 'spam'");
  else {
    where.push('status = ?');
    values.push(options.status);
  }
  if (options.search) {
    const like = `%${options.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push("(email LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\')");
    values.push(like, like, like);
  }
  const clause = `WHERE ${where.join(' AND ')}`;
  const total = await db.prepare(`SELECT COUNT(*) AS n FROM leads ${clause}`).bind(...values).first<{ n: number }>();
  const { results } = await db
    .prepare(`SELECT * FROM leads ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .bind(...values, PER_PAGE, (options.page - 1) * PER_PAGE)
    .all<LeadRow>();
  return { rows: results, total: Number(total?.n ?? 0) };
}

export async function everyLead(db: D1): Promise<LeadRow[]> {
  const { results } = await db.prepare('SELECT * FROM leads ORDER BY created_at DESC, id DESC LIMIT 20000').all<LeadRow>();
  return results;
}

export async function updateLead(db: D1, id: number, change: { status?: LeadStatus; note?: string }): Promise<void> {
  if (change.status) await db.prepare('UPDATE leads SET status = ? WHERE id = ?').bind(change.status, id).run();
  if (change.note !== undefined) await db.prepare('UPDATE leads SET note = ? WHERE id = ?').bind(change.note.slice(0, 2000), id).run();
}

export async function deleteLead(db: D1, id: number): Promise<void> {
  await db.prepare('DELETE FROM leads WHERE id = ?').bind(id).run();
}

/**
 * Counts an attempt under a key and says whether the limit is now exceeded.
 * Used for form posts per address and for sign-in requests.
 */
export async function overLimit(db: D1, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const since = now() - windowSeconds;
  await db.batch([db.prepare('DELETE FROM throttle WHERE at < ?').bind(now() - 86400), db.prepare('INSERT INTO throttle (key, at) VALUES (?, ?)').bind(key, now())]);
  const row = await db.prepare('SELECT COUNT(*) AS n FROM throttle WHERE key = ? AND at >= ?').bind(key, since).first<{ n: number }>();
  return Number(row?.n ?? 0) > limit;
}
