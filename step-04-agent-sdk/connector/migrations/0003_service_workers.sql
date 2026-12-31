-- Step 3: service identities (the AP worker). The OAuth client and its hashed secret live in "oauthClient"; this table says
-- which ONE company a client works for. A client without a row here can do nothing. revoked_at is checked on every call.
CREATE TABLE service_workers (
  client_id  TEXT PRIMARY KEY,
  org_id     TEXT NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  revoked_at TEXT
);
