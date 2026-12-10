-- Night Racers backend: the whole schema in one script.
-- Generated from backend/migrations/*.sql by the command in server/BACKEND.md
-- (the same files, in the same order, each recorded in schema_migrations).
-- Use this for a NEW empty database. An existing database should keep
-- running the numbered migrations, which skip anything already recorded.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/schema.sql

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version    text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- ===== 001_init.sql =====
-- 001_init: accounts, garage, career, leaderboards, settings, crews, referrals.
-- Applied once by backend/db.mjs inside a transaction; recorded in schema_migrations.
-- Money is integer KD. Every timestamp is timestamptz.

CREATE TABLE accounts (
  id            bigserial PRIMARY KEY,
  public_id     text NOT NULL UNIQUE,              -- opaque id shown to clients (never the bigserial)
  display_name  text NOT NULL DEFAULT 'Driver' CHECK (char_length(display_name) BETWEEN 1 AND 24),
  email         text UNIQUE,                       -- lower-cased; NULL while guest
  email_verified_at timestamptz,
  imported_save_at  timestamptz,                   -- set once the browser-save import has run
  banned_at     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);

-- Bearer tokens. Only the SHA-256 of the token is stored.
CREATE TABLE auth_tokens (
  token_hash    bytea PRIMARY KEY,
  account_id    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  label         text NOT NULL DEFAULT 'device',
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at    timestamptz
);
CREATE INDEX auth_tokens_account_idx ON auth_tokens(account_id);

-- One-time email codes (link an address, or sign in to a linked account on a new device).
CREATE TABLE email_codes (
  id            bigserial PRIMARY KEY,
  account_id    bigint REFERENCES accounts(id) ON DELETE CASCADE, -- NULL for a sign-in request
  email         text NOT NULL,
  purpose       text NOT NULL CHECK (purpose IN ('link', 'login')),
  code_hash     bytea NOT NULL,
  attempts      int NOT NULL DEFAULT 0,
  expires_at    timestamptz NOT NULL,
  used_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_codes_email_idx ON email_codes(email, created_at DESC);

-- Wallet. A CHECK keeps a bug from ever writing a negative balance.
CREATE TABLE wallets (
  account_id    bigint PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  kd            bigint NOT NULL DEFAULT 10 CHECK (kd >= 0),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Append-only money ledger: every change to wallets.kd writes one row.
CREATE TABLE kd_ledger (
  id            bigserial PRIMARY KEY,
  account_id    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  delta         bigint NOT NULL,
  balance_after bigint NOT NULL,
  reason        text NOT NULL,       -- buy_car | buy_part | sell_car | race_payout | referral | import | admin
  ref           text,                -- car/part id, race id, referral token
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX kd_ledger_account_idx ON kd_ledger(account_id, created_at DESC);
-- Idempotency for payouts and referral credits: one row per (account, reason, ref).
CREATE UNIQUE INDEX kd_ledger_once_idx ON kd_ledger(account_id, reason, ref)
  WHERE reason IN ('race_payout', 'referral', 'import');

CREATE TABLE garage (
  account_id    bigint PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  current_car   text NOT NULL DEFAULT 'wain-special',
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE garage_cars (
  account_id    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  car_id        text NOT NULL,
  fuel          real,                -- NULL = never driven (full tank)
  tint          smallint NOT NULL DEFAULT 0 CHECK (tint BETWEEN 0 AND 100),
  acquired_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, car_id)
);

CREATE TABLE car_parts (
  account_id    bigint NOT NULL,
  car_id        text NOT NULL,
  part_id       text NOT NULL,
  paid_kd       bigint NOT NULL DEFAULT 0,   -- 0 for free/factory/imported parts: resale ignores them
  factory       boolean NOT NULL DEFAULT false,
  acquired_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, car_id, part_id),
  FOREIGN KEY (account_id, car_id) REFERENCES garage_cars(account_id, car_id) ON DELETE CASCADE
);

CREATE TABLE car_equipped (
  account_id    bigint NOT NULL,
  car_id        text NOT NULL,
  slot          text NOT NULL,               -- an EXCLUSIVE_CATS value
  part_id       text NOT NULL,
  PRIMARY KEY (account_id, car_id, slot),
  FOREIGN KEY (account_id, car_id, part_id) REFERENCES car_parts(account_id, car_id, part_id) ON DELETE CASCADE
);

CREATE TABLE careers (
  account_id    bigint PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  xp            bigint NOT NULL DEFAULT 0 CHECK (xp >= 0),
  races         int NOT NULL DEFAULT 0,
  wins          int NOT NULL DEFAULT 0,
  losses        int NOT NULL DEFAULT 0,
  top_speed     real NOT NULL DEFAULT 0,
  best_lap_ms   int NOT NULL DEFAULT 0,
  clean_wins    int NOT NULL DEFAULT 0,
  streak        int NOT NULL DEFAULT 0,
  best_streak   int NOT NULL DEFAULT 0,
  rivals_beaten int NOT NULL DEFAULT 0 CHECK (rivals_beaten >= 0),
  quests        jsonb NOT NULL DEFAULT '{}'::jsonb,   -- QuestProgress counters
  unlocks       jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE settings (
  account_id    bigint PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  data          jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE races (
  id            bigserial PRIMARY KEY,
  account_id    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  client_race_id text NOT NULL,               -- idempotency key from the client
  mode          text NOT NULL,                -- rival | duel | sprint | time_trial ...
  track         text NOT NULL,
  car_id        text NOT NULL,
  place         smallint,
  won           boolean NOT NULL DEFAULT false,
  time_ms       int,
  best_lap_ms   int,
  top_speed     real,
  wager_kd      bigint NOT NULL DEFAULT 0,
  payout_kd     bigint NOT NULL DEFAULT 0,
  xp_gained     int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, client_race_id)
);
CREATE INDEX races_account_idx ON races(account_id, created_at DESC);

-- Permanent best per (account, board). Board = track + mode (+ class).
CREATE TABLE leaderboard (
  board         text NOT NULL,
  account_id    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  time_ms       int NOT NULL CHECK (time_ms > 0),
  car_id        text NOT NULL,
  race_id       bigint REFERENCES races(id) ON DELETE SET NULL,
  set_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board, account_id)
);
CREATE INDEX leaderboard_rank_idx ON leaderboard(board, time_ms, set_at);

CREATE TABLE crews (
  id            text PRIMARY KEY,             -- keeps the hub's "t<n>" ids
  name          text NOT NULL,
  tag           text NOT NULL,
  logo          jsonb,
  founder_account_id bigint REFERENCES accounts(id) ON DELETE SET NULL,
  founder_name  text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX crews_name_idx ON crews(lower(name));
CREATE UNIQUE INDEX crews_tag_idx ON crews(lower(tag));

CREATE TABLE crew_members (
  crew_id       text NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
  member_name   text NOT NULL,
  account_id    bigint REFERENCES accounts(id) ON DELETE SET NULL,
  legacy_pid    text,                          -- hub pid from the JSON ledger, until claimed
  joined_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (crew_id, member_name)
);
CREATE UNIQUE INDEX crew_members_account_idx ON crew_members(account_id) WHERE account_id IS NOT NULL;

-- Referrals. legacy_pid columns carry the hub's per-save pid from the JSON ledger
-- until an account claims it (POST /v1/import/save with its pid).
CREATE TABLE referral_codes (
  code          text PRIMARY KEY,
  account_id    bigint REFERENCES accounts(id) ON DELETE CASCADE,
  legacy_pid    text UNIQUE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (account_id IS NOT NULL OR legacy_pid IS NOT NULL)
);
CREATE UNIQUE INDEX referral_codes_account_idx ON referral_codes(account_id) WHERE account_id IS NOT NULL;

CREATE TABLE referral_redemptions (
  invitee_key   text PRIMARY KEY,              -- 'a:<account id>' or 'p:<legacy pid>': once only
  code          text NOT NULL REFERENCES referral_codes(code) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE referral_rewards (
  token         text PRIMARY KEY,
  owner_key     text NOT NULL,                 -- 'a:<id>' or 'p:<pid>'
  kd            bigint NOT NULL CHECK (kd > 0),
  why           text NOT NULL DEFAULT '',
  paid_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX referral_rewards_owner_idx ON referral_rewards(owner_key) WHERE paid_at IS NULL;

-- Records one-off imports (ledger file) so they never run twice.
CREATE TABLE imports (
  name          text PRIMARY KEY,
  detail        jsonb,
  ran_at        timestamptz NOT NULL DEFAULT now()
);
INSERT INTO schema_migrations(version) VALUES ('001_init') ON CONFLICT DO NOTHING;

-- ===== 002_garage.sql =====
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
INSERT INTO schema_migrations(version) VALUES ('002_garage') ON CONFLICT DO NOTHING;

-- ===== 003_career.sql =====
-- 003_career: race sanity flag and quest sync bookkeeping (backend/career.mjs).
ALTER TABLE races ADD COLUMN flagged text;              -- NULL = plausible; else why the result was not paid
ALTER TABLE races ADD COLUMN rival_id text;
ALTER TABLE careers ADD COLUMN quests_synced_at timestamptz;
CREATE INDEX races_account_id_idx ON races(account_id, id DESC);
INSERT INTO schema_migrations(version) VALUES ('003_career') ON CONFLICT DO NOTHING;

-- ===== 003_social.sql =====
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
INSERT INTO schema_migrations(version) VALUES ('003_social') ON CONFLICT DO NOTHING;

-- ===== 004_colours.sql =====
-- 004_colours: the paint colours the game sells, with their hex and price.
-- Seeded from paints.ts (hex) and the paint parts in mods.ts (names and prices).

CREATE TABLE paint_colours (
  id       text PRIMARY KEY,
  name     text NOT NULL,
  name_ar  text NOT NULL,
  hex      text NOT NULL CHECK (hex ~ '^#[0-9a-f]{6}$'),
  price    int  NOT NULL CHECK (price >= 0),
  sort     int  NOT NULL
);

INSERT INTO paint_colours (id, name, name_ar, hex, price, sort) VALUES
  ('paint-black', 'Midnight Black', 'أسود', '#1a1b1f', 150, 1),
  ('paint-gunmetal', 'Gunmetal', 'رصاصي', '#4a5058', 200, 2),
  ('paint-slate', 'Slate Grey', 'رمادي', '#8593a2', 200, 3),
  ('paint-silver', 'Corniche Silver', 'فضي', '#b9bfc7', 150, 4),
  ('paint-white', 'Factory Finish', 'لون الوكالة', '#f2f4f7', 0, 5),
  ('paint-maroon', 'Maroon', 'عنابي', '#5e1420', 200, 6),
  ('paint-bronze', 'Bronze', 'برونزي', '#8a5a2a', 200, 7),
  ('paint-olive', 'Olive Drab', 'زيتي', '#6d6a2f', 200, 8),
  ('paint-red', 'Falcon Red', 'أحمر', '#c1121f', 150, 9),
  ('paint-gold', 'Desert Gold', 'ذهبي', '#b0ab28', 250, 10),
  ('paint-sand', 'Desert Sand', 'رملي', '#d0cb9d', 200, 11),
  ('paint-molasses', 'Date Molasses', 'دبسي', '#81565e', 200, 12),
  ('paint-mudbrick', 'Old Town Beige', 'طيني', '#a7917b', 200, 13),
  ('paint-navy', 'Deep Navy', 'كحلي', '#16305e', 200, 14),
  ('paint-palm', 'Palm Green', 'أخضر النخل', '#1d6b3f', 250, 15),
  ('paint-teal', 'Towers Teal', 'فيروزي', '#2e8f96', 200, 16),
  ('paint-gulf', 'Gulf Blue', 'أزرق الخليج', '#1e7fd4', 250, 17),
  ('paint-mint', 'Mint', 'نعناعي', '#7fd8b0', 250, 18),
  ('paint-ice', 'Ice Blue', 'ثلجي', '#86c6e6', 250, 19),
  ('paint-diver', 'Pearl Diver Green', 'أخضر الغوص', '#07362d', 250, 20),
  ('paint-sage', 'Sage', 'مريمي', '#7f9376', 200, 21),
  ('paint-indigo', 'Dawn Indigo', 'نيلي', '#695ce0', 250, 22),
  ('paint-purple', 'Salmiya Purple', 'بنفسجي', '#5b2a86', 250, 23),
  ('paint-rose', 'Rose', 'وردي', '#d9557f', 250, 24),
  ('paint-orange', 'Sunset Orange', 'برتقالي', '#ef7a0a', 250, 25),
  ('paint-coral', 'Coral', 'مرجاني', '#ffab95', 250, 26),
  ('paint-yellow', 'Sun Yellow', 'أصفر', '#f7e21c', 250, 27),
  ('paint-lime', 'Acid Lime', 'ليموني', '#9ad11f', 300, 28),
  ('paint-violet', 'Neon Violet', 'بنفسجي نيون', '#c814f5', 300, 29),
  ('paint-signal', 'Signal Green', 'أخضر إشارة', '#079d25', 300, 30),
  ('paint-mauve', 'Ash Mauve', 'بنفسجي رمادي', '#806986', 200, 31),
  ('paint-amber', 'Amber', 'كهرماني', '#f7b538', 250, 32),
  ('paint-cobalt', 'Cobalt', 'كوبالت', '#1a5aa6', 250, 33),
  ('paint-jade', 'Jade', 'يشمي', '#2aa878', 250, 34),
  ('paint-crimson', 'Crimson', 'قرمزي', '#a0163a', 250, 35),
  ('paint-plum', 'Plum', 'برقوقي', '#35163f', 250, 36),
  ('paint-lilac', 'Lilac', 'ليلكي', '#cdb0e6', 200, 37);
INSERT INTO schema_migrations(version) VALUES ('004_colours') ON CONFLICT DO NOTHING;

-- ===== 004_import_guard.sql =====
-- 004_import_guard: cars that arrived through the one-time browser-save
-- import are marked, so selling them never turns imported value into KD.
ALTER TABLE garage_cars ADD COLUMN imported boolean NOT NULL DEFAULT false;

-- Leaderboard moderation: a lap far faster than the board's best is held
-- (kept, hidden from public ranks) until an operator releases or purges it.
ALTER TABLE leaderboard ADD COLUMN held boolean NOT NULL DEFAULT false;
CREATE INDEX leaderboard_held_idx ON leaderboard(board) WHERE held;
INSERT INTO schema_migrations(version) VALUES ('004_import_guard') ON CONFLICT DO NOTHING;

COMMIT;
