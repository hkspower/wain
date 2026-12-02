-- 004_import_guard: cars that arrived through the one-time browser-save
-- import are marked, so selling them never turns imported value into KD.
ALTER TABLE garage_cars ADD COLUMN imported boolean NOT NULL DEFAULT false;

-- Leaderboard moderation: a lap far faster than the board's best is held
-- (kept, hidden from public ranks) until an operator releases or purges it.
ALTER TABLE leaderboard ADD COLUMN held boolean NOT NULL DEFAULT false;
CREATE INDEX leaderboard_held_idx ON leaderboard(board) WHERE held;
