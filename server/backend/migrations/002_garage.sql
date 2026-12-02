-- 002_garage: idempotency keys for garage purchases (garage.mjs).
-- A client retrying a buy/sell with the same key gets the first answer back
-- instead of being charged twice.
CREATE TABLE garage_requests (
  account_id    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  request_key   text NOT NULL CHECK (request_key ~ '^[A-Za-z0-9_-]{8,64}$'),
  action        text NOT NULL,
  fingerprint   text NOT NULL,                -- action + ids, so a key cannot be reused for a different purchase
  response      jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, request_key)
);
CREATE INDEX garage_requests_created_idx ON garage_requests(created_at);
