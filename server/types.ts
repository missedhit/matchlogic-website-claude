// The parts of the Cloudflare runtime these functions use, typed just enough to read well.
// (The Pages build strips types; nothing here is checked at deploy time.)

export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  run(): Promise<{ meta: { last_row_id?: number; changes?: number } }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

export interface D1 {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown[]>;
}

export interface ServiceBinding {
  fetch(input: string | Request, init?: RequestInit): Promise<Response>;
}

export interface Env {
  /** D1 database with the tables from migrations/0001_leads.sql */
  LEADS_DB?: D1;
  /** The mailer Worker (workers/mailer), reached through a service binding */
  MAILER?: ServiceBinding;
  /** Who is emailed about a new lead. Comma separated. */
  LEADS_NOTIFY_TO?: string;
  /** Who may sign in to /leads. Comma separated. Defaults to LEADS_NOTIFY_TO. */
  LEADS_ADMINS?: string;
  /** Optional: also POST every lead as JSON to this address. */
  FORMS_WEBHOOK_URL?: string;
  FORMS_WEBHOOK_SECRET?: string;
  /** Optional: require a Cloudflare Turnstile token on forms. */
  TURNSTILE_SECRET_KEY?: string;
}

export interface Context {
  request: Request;
  env: Env;
  waitUntil(promise: Promise<unknown>): void;
}

export type LeadStatus = 'new' | 'done' | 'spam';

export interface Lead {
  form: string;
  site: string;
  page: string;
  email: string;
  name: string;
  company: string;
  phone: string;
  fields: Record<string, string>;
  country: string;
  status: LeadStatus;
}

export interface LeadRow extends Omit<Lead, 'fields'> {
  id: number;
  created_at: string;
  fields: string;
  note: string;
  emailed: number;
}
