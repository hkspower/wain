-- 003_career: race sanity flag and quest sync bookkeeping (backend/career.mjs).
ALTER TABLE races ADD COLUMN flagged text;              -- NULL = plausible; else why the result was not paid
ALTER TABLE races ADD COLUMN rival_id text;
ALTER TABLE careers ADD COLUMN quests_synced_at timestamptz;
CREATE INDEX races_account_id_idx ON races(account_id, id DESC);
