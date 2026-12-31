// Sign-in for the /leads page, without passwords.
//
// A person types their email address. If it is on the list of allowed addresses,
// a one-time link is emailed to it. Opening the link and pressing the button
// starts a session that lasts 30 days on that browser.
// Only hashes of the link and of the session id are stored.
import { addresses } from './mail.ts';
import type { D1, Env } from './types.ts';

export const COOKIE = '__Host-ml_leads';
const LINK_SECONDS = 15 * 60;
const SESSION_SECONDS = 30 * 24 * 60 * 60;

const now = () => Math.floor(Date.now() / 1000);

export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hash(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Addresses that may sign in. */
export const admins = (env: Env): string[] => {
  const list = addresses(env.LEADS_ADMINS);
  return list.length ? list : addresses(env.LEADS_NOTIFY_TO);
};

export async function createSigninLink(db: D1, email: string): Promise<string> {
  const token = randomToken();
  await db.batch([
    db.prepare('DELETE FROM signin_links WHERE expires_at < ?').bind(now()),
    db.prepare('INSERT INTO signin_links (token_hash, email, expires_at) VALUES (?, ?, ?)').bind(await hash(token), email, now() + LINK_SECONDS),
  ]);
  return token;
}

/** Is this link still good? Does not use it up. */
export async function peekSigninLink(db: D1, token: string): Promise<string | null> {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const row = await db.prepare('SELECT email FROM signin_links WHERE token_hash = ? AND expires_at >= ?').bind(await hash(token), now()).first<{ email: string }>();
  return row?.email ?? null;
}

/** Uses the link up and returns whose it was. A link works once. */
export async function consumeSigninLink(db: D1, token: string): Promise<string | null> {
  const email = await peekSigninLink(db, token);
  if (!email) return null;
  const removed = await db.prepare('DELETE FROM signin_links WHERE token_hash = ?').bind(await hash(token)).run();
  return removed.meta.changes ? email : null;
}

export async function createSession(db: D1, email: string): Promise<string> {
  const id = randomToken();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()),
    db.prepare('INSERT INTO sessions (id_hash, email, expires_at) VALUES (?, ?, ?)').bind(await hash(id), email, now() + SESSION_SECONDS),
  ]);
  return `${COOKIE}=${id}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
}

const sessionId = (request: Request): string | null => {
  const cookie = request.headers.get('cookie') ?? '';
  const match = cookie.split(/;\s*/).find((part) => part.startsWith(`${COOKIE}=`));
  const id = match?.slice(COOKIE.length + 1) ?? '';
  return /^[\w-]{20,100}$/.test(id) ? id : null;
};

/** The signed-in address, or null. An address taken off the allowed list is signed out at once. */
export async function signedIn(db: D1, request: Request, env: Env): Promise<string | null> {
  const id = sessionId(request);
  if (!id) return null;
  const row = await db.prepare('SELECT email FROM sessions WHERE id_hash = ? AND expires_at >= ?').bind(await hash(id), now()).first<{ email: string }>();
  return row && admins(env).includes(row.email) ? row.email : null;
}

export async function endSession(db: D1, request: Request): Promise<string> {
  const id = sessionId(request);
  if (id) await db.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await hash(id)).run();
  return `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
