-- The waitlist. One row per address: signing up again updates the services, it doesn't add a row.
-- Kept only to send one email when Maskwell launches, and deleted within 90 days of that email (the Privacy
-- Policy promises it). No IP address, browser details or Turnstile data are stored.
CREATE TABLE waitlist (
  email TEXT PRIMARY KEY,           -- the address as typed, trimmed, lower-cased (worker/fields.ts, emailKey)
  providers TEXT NOT NULL,          -- JSON array of service ids from PROVIDERS in worker/fields.ts
  other TEXT,                       -- another service, as typed, if any
  joined_at TEXT NOT NULL,          -- ISO 8601, UTC, first signup
  updated_at TEXT NOT NULL          -- ISO 8601, UTC, latest signup with this address
);

CREATE INDEX waitlist_joined_at ON waitlist (joined_at);
