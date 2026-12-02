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
