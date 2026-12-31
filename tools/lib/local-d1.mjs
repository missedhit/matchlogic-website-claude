// A stand-in for Cloudflare D1 on this machine, backed by Node's built-in SQLite.
// Covers the part of the D1 API the functions use: prepare/bind/run/first/all and batch.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export function localD1(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(readFileSync(fileURLToPath(new URL('../../migrations/0001_leads.sql', import.meta.url)), 'utf8'));

  const statement = (sql, values = []) => ({
    bind: (...next) => statement(sql, next),
    async run() {
      const result = db.prepare(sql).run(...values);
      return { meta: { last_row_id: Number(result.lastInsertRowid), changes: Number(result.changes) } };
    },
    async first() {
      return db.prepare(sql).get(...values) ?? null;
    },
    async all() {
      return { results: db.prepare(sql).all(...values) };
    },
  });

  return {
    prepare: (sql) => statement(sql),
    async batch(list) {
      const out = [];
      for (const item of list) out.push(await item.run());
      return out;
    },
    /** not part of D1: direct access for tests */
    raw: db,
  };
}

/** A stand-in for the mailer Worker that keeps what it was asked to send. */
export function localMailer({ fail = () => false, log = false } = {}) {
  const sent = [];
  return {
    sent,
    async fetch(_url, init) {
      const mail = JSON.parse(init.body);
      if (fail(mail)) return Response.json({ ok: false, code: 'E_RECIPIENT_PLAN_RESTRICTED' }, { status: 502 });
      sent.push(mail);
      if (log) console.log(`\n--- email to ${mail.to}\n    ${mail.subject}\n${mail.text.replace(/^/gm, '    ')}\n`);
      return Response.json({ ok: true, id: `local-${sent.length}` });
    },
  };
}
