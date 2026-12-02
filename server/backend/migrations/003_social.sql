-- 003_social: battle-win board, crew id sequence, lap submission throttle (social.mjs).

-- Permanent battle (duel) win count per account. Written only by the server
-- (social.recordBattleWin, called from race recording), never by a client.
CREATE TABLE battle_wins (
  account_id    bigint PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  wins          int NOT NULL DEFAULT 0 CHECK (wins >= 0),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX battle_wins_rank_idx ON battle_wins(wins DESC, updated_at);

-- New crews get ids "t<n>" from this sequence; the ledger import moves it
-- past the highest imported id so an imported crew id is never reissued.
CREATE SEQUENCE crew_id_seq START 1;
