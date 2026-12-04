-- The backup copy of every enquiry the forms send (DEPLOYMENT.md, Phase 4).
-- Saved before the email goes, so an enquiry is never lost if sending fails.
-- No IP address or Turnstile data is stored.
CREATE TABLE enquiries (
  id TEXT PRIMARY KEY,                           -- a random UUID
  received_at TEXT NOT NULL,                     -- ISO 8601, UTC
  form TEXT NOT NULL,                            -- a name from FORMS in worker/fields.ts
  data TEXT NOT NULL,                            -- the checked fields, as JSON
  email_status TEXT NOT NULL DEFAULT 'pending',  -- pending | sent | failed
  email_error TEXT                               -- the sending error, when email_status is failed
);

CREATE INDEX enquiries_received_at ON enquiries (received_at);
CREATE INDEX enquiries_email_status ON enquiries (email_status);
