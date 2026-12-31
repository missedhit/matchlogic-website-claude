-- Lead inbox. Applied once to the Cloudflare D1 database bound as LEADS_DB.
-- Safe to run again: every statement is "IF NOT EXISTS".

CREATE TABLE IF NOT EXISTS leads (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT    NOT NULL,                 -- ISO 8601, UTC
  form       TEXT    NOT NULL,                 -- form name as sent by the page
  site       TEXT    NOT NULL,                 -- host the form was sent from (live site or a preview)
  page       TEXT    NOT NULL,                 -- path of the page
  email      TEXT    NOT NULL,
  name       TEXT    NOT NULL DEFAULT '',
  company    TEXT    NOT NULL DEFAULT '',
  phone      TEXT    NOT NULL DEFAULT '',
  fields     TEXT    NOT NULL,                 -- every submitted field, as JSON
  status     TEXT    NOT NULL DEFAULT 'new',   -- new | done | spam
  note       TEXT    NOT NULL DEFAULT '',
  country    TEXT    NOT NULL DEFAULT '',
  emailed    INTEGER NOT NULL DEFAULT 0        -- how many notification emails went out
);
CREATE INDEX IF NOT EXISTS leads_by_time   ON leads (created_at DESC);
CREATE INDEX IF NOT EXISTS leads_by_status ON leads (status, created_at DESC);

-- one-time sign-in links and sessions for the /leads page (only hashes are stored)
CREATE TABLE IF NOT EXISTS signin_links (
  token_hash TEXT PRIMARY KEY,
  email      TEXT    NOT NULL,
  expires_at INTEGER NOT NULL                  -- unix seconds
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash    TEXT PRIMARY KEY,
  email      TEXT    NOT NULL,
  expires_at INTEGER NOT NULL
);

-- attempts, for rate limits
CREATE TABLE IF NOT EXISTS throttle (
  key TEXT    NOT NULL,
  at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS throttle_by_key ON throttle (key, at);
