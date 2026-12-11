# The persistent backend

Accounts, money, garages, careers, leaderboards, settings, crews and
referrals in PostgreSQL, served as a REST API under `/v1/` from the same
Node process as the hub (`hub-server.mjs` mounts `backend/http.mjs`'s
handler in front of its own routes). Live state (positions, chat, duels)
stays in the hub's memory.

Decisions this document builds on (fixed): guest-first accounts with
optional email linking by one-time code over SMTP; PostgreSQL via `pg`,
PGlite in tests; the server owns KD and every purchase; prices come from
`src/game/mods.ts`.

## Configuration (environment only)

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | Postgres connection string. Required unless `BACKEND_PGLITE` is set. |
| `DATABASE_SSL=1` | TLS to Postgres with certificate verification. |
| `DATABASE_POOL_MAX` | Pool size, default 10. |
| `BACKEND_PGLITE` | `1` = in-memory PGlite; a path = on-disk PGlite (dev only). |
| `BACKEND_CORS_ORIGINS` | Comma-separated allowed origins. Anything else gets no CORS headers. |
| `BACKEND_TRUST_PROXY=N` | Number of proxies you run in front of the hub (Traefik = 1). The client IP is the `X-Forwarded-For` entry N from the right, i.e. the one your outermost proxy appended; anything to its left is client-controlled and ignored. Unset = use the socket address. |
| `BACKEND_MODS_TS` | Override path to `mods.ts` (default `../src/game/mods.ts`). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Hostinger mailbox for codes (e.g. `smtp.hostinger.com`, 465). Never logged, never returned. Unset = email endpoints return 503 `email_disabled`. |
| `HUB_LEDGER` | The existing JSON ledger, imported once (below). |

## Module layout

```
server/
  backend/
    db.mjs            openDb() (pg Pool or PGlite), db.query, db.tx, migrate()       [done]
    http.mjs          router, readJson, v.* validators, auth(), limit(), CORS,
                      handler(), tokens (newToken/hashToken)                          [done]
    catalogue.mjs     loadCatalogue(): CARS/PARTS prices, factory builds, locks,
                      EXCLUSIVE_CATS, resale fractions, STARTING_KD                   [done]
    migrations/001_init.sql                                                           [done]
    accounts.mjs      guest create, /me, rename, token revoke, account bootstrap rows
    mailer.mjs        nodemailer transport from SMTP_* env; sendCode(); test stub
    email.mjs         link/verify/login-by-code flow, code hashing, expiry, limits
    wallet.mjs        credit()/debit() inside a tx; kd_ledger writes (only path to KD)
    garage.mjs        GET garage, buy-car, buy-part, equip, sell-car, fuel, tint, select car
    career.mjs        career + quests sync, rivals beaten, unlocks
    races.mjs         race result recording, payout, history, leaderboard boards
    settings.mjs      GET/PUT settings (whitelisted keys)
    crews.mjs         crews and membership in Postgres
    referrals.mjs     codes, redemption, owed rewards, claim
    import-save.mjs   one-time browser-save import with clamps
    import-ledger.mjs one-time HUB_LEDGER JSON -> Postgres
    index.mjs         createBackend({ db, catalogue, mailer }) -> request handler;
                      wires all routers; used by hub-server.mjs and tests
  test/*.test.mjs     node --test, PGlite, one file per module
```

Each module exports `register(router, ctx)` where
`ctx = { db, catalogue, mailer, now }`; `index.mjs` calls them all.

## Schema (`migrations/001_init.sql`)

| Table | Key | Purpose |
|---|---|---|
| `accounts` | `id` bigserial; `public_id` unique; `email` unique | One player. `public_id` is the only id clients see. |
| `auth_tokens` | `token_hash` (SHA-256) | Bearer tokens, many per account (devices). `revoked_at`. |
| `email_codes` | `id`; idx `(email, created_at)` | Hashed 6-digit codes, `purpose` link/login, `attempts`, `expires_at`, `used_at`. |
| `wallets` | `account_id` | `kd >= 0` CHECK. |
| `kd_ledger` | `id`; unique `(account_id, reason, ref)` for payout/referral/import | Append-only record of every KD change; doubles as idempotency. |
| `garage` | `account_id` | Current car. |
| `garage_cars` | `(account_id, car_id)` | Owned cars, `fuel`, `tint`. |
| `car_parts` | `(account_id, car_id, part_id)` | Parts per car with `paid_kd` and `factory`. |
| `car_equipped` | `(account_id, car_id, slot)` | Exclusive slot -> part; FK to an owned part. |
| `careers` | `account_id` | Profile stats, `rivals_beaten`, `quests` jsonb, `unlocks` jsonb. |
| `settings` | `account_id` | `data` jsonb (validated keys only). |
| `races` | `id`; unique `(account_id, client_race_id)` | Race history. |
| `leaderboard` | `(board, account_id)`; idx `(board, time_ms, set_at)` | Personal best per board. |
| `crews`, `crew_members` | `crews.id` (keeps `t<n>`), unique lower(name), lower(tag); one crew per account | Crews. |
| `referral_codes`, `referral_redemptions`, `referral_rewards` | code; invitee key; token | Referrals; `legacy_pid` columns carry ledger pids until claimed. |
| `imports` | `name` | One-off imports already run. |

Migrations: `migrations/NNN_name.sql`, applied in order by `migrate(db)`
at startup, each inside one transaction, recorded in `schema_migrations`.
Never edit an applied file; add `002_...`. `npm --prefix server run migrate`
applies them by hand.

## Conventions

- All SQL uses `$n` parameters. No string-built SQL with values.
- All money moves go through `wallet.mjs` inside `db.tx`, with
  `SELECT ... FOR UPDATE` on the wallet row; the CHECK is the backstop.
- Ids for cars/parts must match `^[a-z0-9][a-z0-9-]{0,63}$` and exist in
  the catalogue.
- Errors: `{ "error": "<code>", "message": "...", ...extra }` with HTTP
  status. Codes used everywhere: `bad_json` 400, `invalid` 400 (+`field`),
  `unauthorized` 401, `banned` 403, `forbidden` 403, `not_found` 404,
  `method_not_allowed` 405, `conflict` 409, `insufficient_kd` 409,
  `locked` 409, `too_large` 413, `unsupported_media_type` 415,
  `rate_limited` 429 (+`retryAfter`, `Retry-After` header),
  `email_disabled` 503, `internal` 500 (never with detail).
- Logs never contain tokens, codes, email addresses, SMTP settings or bodies.

## Auth

**Guest creation.** On first launch the client calls `POST /v1/auth/guest`.
The server creates `accounts` + `wallets(kd = STARTING_KD)` + `garage`
+ `garage_cars('wain-special')` with its free/factory parts + `careers`
+ `settings`, mints a 32-byte random token, stores only its SHA-256, and
returns the token once. The client keeps it (localStorage key
`gulf-road-nights-account`). Every other call sends
`Authorization: Bearer <token>`.

**Email linking.** `POST /v1/auth/email/start {email}` (authed) stores a
hashed 6-digit code (`purpose='link'`, 10 minute expiry) and emails it.
`POST /v1/auth/email/verify {email, code}` checks hash, expiry, `used_at`
and `attempts < 5`, marks it used, sets `accounts.email`. If the address
is already on another account: 409 `conflict` — reported only here, after
the caller has proved they read that inbox. `/start` answers the same
`{ok, expiresIn}` whether or not the address is taken, so a free guest
cannot use it to probe which addresses have accounts.

**New device.** `POST /v1/auth/login/start {email}` (no auth) sends a
`purpose='login'` code if the address is linked, and returns the same
200 either way (no account enumeration). The SMTP send is queued, not
awaited, and the miss branch does an equivalent hash and database round
trip, so response timing does not tell the two apart either. `POST /v1/auth/login/verify
{email, code}` returns a new token for that account.

Limits: guest creation 10/hour/IP; code start 3/15 min per email and
10/hour per IP; verify 10/15 min per IP; 5 wrong attempts burn a code.

## REST contract

Auth column: G = bearer required, - = none.

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| POST | `/v1/auth/guest` | - | `{name?}` | 201 `{token, account}` |
| POST | `/v1/auth/email/start` | G | `{email}` | `{ok, expiresIn}` always (no enumeration) |
| POST | `/v1/auth/email/verify` | G | `{email, code}` | `{account}`; 400 `invalid_code`; 409 if linked elsewhere |
| POST | `/v1/auth/login/start` | - | `{email}` | `{ok}` always |
| POST | `/v1/auth/login/verify` | - | `{email, code}` | `{token, account}`; 400 `invalid_code` |
| POST | `/v1/auth/logout` | G | - | `{ok}` (revokes this token) |
| GET | `/v1/me` | G | - | `{account: {id, name, email?, linked}, kd}` |
| PATCH | `/v1/me` | G | `{name}` 1-24 chars | `{account}` |
| GET | `/v1/garage` | G | - | `GarageState` shape: `{kd, cars, car, builds:{[car]:{owned, equipped, fuel?, tint}}}` |
| POST | `/v1/garage/buy-car` | G | `{car}` | `{garage}`; 409 `insufficient_kd`/`locked`/`conflict`(owned) |
| POST | `/v1/garage/buy-part` | G | `{car, part}` | `{garage}`; 409 `insufficient_kd`/`conflict` |
| POST | `/v1/garage/equip` | G | `{car, part}` | `{garage}`; 409 if not owned or not exclusive |
| POST | `/v1/garage/sell-car` | G | `{car}` | `{garage, paid}`; 409 if last car |
| POST | `/v1/garage/select` | G | `{car}` | `{garage}` |
| PUT | `/v1/garage/cars/:car` | G | `{fuel?, tint?}` | `{garage}` (fuel clamped 0..tank, tint 0..100) |
| GET | `/v1/career` | G | - | `{profile, rivalsBeaten, quests, unlocks}` |
| PUT | `/v1/career/quests` | G | QuestProgress | `{quests}` (monotonic merge) |
| POST | `/v1/races` | G | race result (below) | `{race, kd, career, newBest?}`; idempotent on `clientRaceId` |
| GET | `/v1/races?limit&before` | G | - | `{races:[...], next?}` |
| POST | `/v1/leaderboards/laps` | G | `{track, mode, car, lapMs, raceId, cls?}` | `{board, best, newBest, held?}`; 400 `implausible` (`field` = raceId/lapMs/car) |
| GET | `/v1/leaderboards/:board?limit&around=me` | -/G | - | `{board, entries:[{rank, name, timeMs, car, at}], me?}` |
| GET | `/v1/settings` | G | - | `{settings}` |
| PUT | `/v1/settings` | G | Settings | `{settings}` |
| GET | `/v1/crews/:id` | - | - | `{crew}` |
| GET | `/v1/crews/mine` | G | - | `{crew|null}` |
| POST | `/v1/crews` | G | `{name, tag, logo?}` | 201 `{crew}`; 409 name/tag taken or already in a crew |
| POST | `/v1/crews/:id/join` | G | - | `{crew}` |
| POST | `/v1/crews/:id/leave` | G | - | `{ok}` |
| GET | `/v1/referrals` | G | - | `{code, usedCode, invited, owed:[{token,kd,why}]}` |
| POST | `/v1/referrals/redeem` | G | `{code}` | `{ok}`; 409 already redeemed / own code; 403 `not_eligible` until the invitee has a linked email or 3 recorded races |
| POST | `/v1/referrals/claim` | G | `{token}` | `{kd}`; idempotent |
| POST | `/v1/import/save` | G | browser save bundle (below) | `{garage, career, settings, clamped:[...]}`; 409 if already imported or the account is older than 1 hour |

## Server-authoritative purchases

All in one transaction, wallet row locked:

- **buy-car**: car exists; not owned; `rivals_beaten >= lockedRivals`;
  `lockedCar` owned if set; `kd >= price`. Debit `price`
  (`kd_ledger reason=buy_car ref=car`), insert `garage_cars`, free parts
  (`paid_kd 0`) and factory parts (`factory true, paid_kd 0`), equip
  free/factory exclusives (same rule as `freshBuild`).
- **buy-part**: car owned; part exists; not already owned on that car;
  `kd >= price`. Debit, insert `car_parts(paid_kd=price)`; if the slot
  is empty and exclusive, equip it.
- **equip**: part owned on that car and exclusive; upsert `car_equipped`.
- **sell-car**: not the only car. Pay
  `round(car.price * RESALE_CAR_FRAC) + sum(round(paid_kd * RESALE_PART_FRAC))`
  over non-factory parts (mirrors `tradeInValue`; factory/free/imported
  parts are worth 0). Credit, delete the car (cascade), reselect if it
  was current.
- **race payout** (`POST /v1/races`): body
  `{clientRaceId, mode, track, car, place?, won, timeMs?, bestLapMs?, topSpeed?, wager?, rival?}`.
  Car must be owned. Payout is computed server-side from mode, wager
  (must be in `WAGERS`, debited on loss, `2x` on win) and rival tables
  owned by `races.mjs`; the client's own payout number is ignored.
  Plausibility bounds: `topSpeed <= 450`, `timeMs` above a per-track
  floor; out-of-bounds results are stored with `payout 0` and kept off
  the leaderboard. `kd_ledger reason=race_payout ref=clientRaceId` makes
  retries idempotent. Beating a rival increments `rivals_beaten` once per
  rival (stored in `unlocks`).

The client never sends a KD balance. `GET /v1/garage` is the truth; the
client overwrites its local `gulf-road-nights-garage` with it.

## Career, quests, settings

- Career profile fields (`xp, races, wins, ...`) are written only by
  `POST /v1/races`; there is no PUT for them.
- `PUT /v1/career/quests`: each counter becomes `max(stored, sent)` with a
  per-request cap on growth (e.g. `metDrivers +50`, `duelWins +10`,
  seconds/metres capped by wall time since last sync) so a client cannot
  jump straight to completion.
- Settings: only keys in `DEFAULT_SETTINGS` (src/game/settings.ts) with
  their types/enums; unknown keys dropped; numbers clamped. Size cap 8 KB.

## Leaderboards and history

Board id = `<track>:<mode>` optionally `:<cls>`, matching
`^[a-z0-9:-]{1,64}$`. A race with `timeMs` upserts `leaderboard` when
faster than the stored best. Ranks are computed with
`rank() OVER (ORDER BY time_ms, set_at)`; `around=me` returns the window
around the caller. History pages by `before` (race id), newest first,
limit <= 50.

## Import of an existing browser save (once per account)

`POST /v1/import/save` with
`{garage, career, runs, settings, rivalsBeaten, legacyPid?}` — the raw
values of `gulf-road-nights-garage`, `-career`, `-runs`, `-settings`,
`-progress`. Allowed only within 1 hour of account creation
(`IMPORT_WINDOW_MS`: the import exists for a client's first launch with an
old browser save), while `accounts.imported_save_at IS NULL` and the
account has no purchases or races yet; sets `imported_save_at`.

Residual risk, accepted: a browser save is client data, so a fresh guest
can forge one and start with up to 5000 KD, up to 150000 KD of cars
(unsellable) and career/rival unlocks up to the caps. Guest creation is
rate-limited per IP (see the proxy note under settings), and the caps are
the bound on what any single forged save is worth.

Trust rules (an old save is self-reported, so it is clamped):

- **KD**: `min(save.kd, 5000)` (`IMPORT_KD_CAP`), recorded as
  `kd_ledger reason=import`. Never above the cap whatever the save says.
- **Cars**: unknown ids dropped. Accepted cars limited by total sticker
  value: keep cars in ascending price until their sum exceeds
  `IMPORT_CAR_VALUE_CAP` (150000); locked cars (`lockedRivals >
  imported rivals`) dropped. The starter car is always kept. Imported
  cars are marked `garage_cars.imported` and **sell for 0 KD**, so the
  car allowance can never be turned into KD.
- **Parts**: unknown ids dropped; parts on dropped cars dropped; imported
  parts are stored with `paid_kd 0` so they never resell for money.
  `equipped` kept only when it names an owned exclusive part in the right
  slot; otherwise the free default.
- **Fuel/tint**: clamped like `fuelOf`/`clampTint`.
- **Career**: numbers clamped to sane maxima (`xp <= 200000`,
  `rivalsBeaten <= number of rivals`, `topSpeed <= 450`).
- **Quests**: each counter clamped to its quest target.
- **Settings**: validated as in `PUT /v1/settings`.
- **legacyPid**: if it matches a ledger `referral_codes.legacy_pid` or
  crew member, ownership moves to this account (code, owed rewards,
  crew seat). Only the first account to present a pid gets it.
- The response lists every clamp in `clamped` so the client can tell the
  player.

## Ledger import (once per database)

`import-ledger.mjs` runs at hub startup when `imports` has no
`ledger-v1` row and `HUB_LEDGER` exists. In one transaction:
`referrals[pid].code` -> `referral_codes(code, legacy_pid)`;
`usedCode` -> `referral_redemptions('p:'+pid)`; `owed` ->
`referral_rewards(owner_key 'p:'+pid)`; `paid` tokens -> rewards with
`paid_at`; `teams` -> `crews` (same ids, name, tag, logo, founder) and
`crew_members` (name, `legacy_pid` from `pids`). Then inserts
`imports('ledger-v1', counts)`. The JSON file is left in place, read-only
from then on; the hub's crews/referrals code switches to the Postgres
modules.

## Tests

`cd server && npm test`. Tests use `openDb({ pglite: true })`, so no
Postgres server is needed. `test/backend-skeleton.test.mjs` covers
migrations, the catalogue parser, routing, auth and CORS.

## Abuse limits and moderation

- **Client IP.** Every IP-keyed limit uses `BACKEND_TRUST_PROXY=N`: the
  `X-Forwarded-For` entry N from the right (the one our own proxy
  appended). Client-sent entries to its left are ignored, so they cannot
  dodge guest, code, verify or board limits. Do not set it without a proxy.
- **Referrals.** An invitee must have a linked email or `REFERRAL_MIN_RACES`
  (3) recorded races before redeeming, and a host earns at most
  `REFERRAL_HOST_DAILY_CAP` (5) "friend joined" rewards per 24 h (further
  redemptions still count, without the host reward).
- **Race results** are reported by the client. The server bounds them
  (owned car, rival order, stake tiers and balance, top speed and minimum
  race time, flagged results pay nothing) but cannot prove a win.
  Residual risk, accepted until a server-side referee covers solo races.
- **Leaderboard laps** must name the `raceId` (the `clientRaceId`) of a
  race this account recorded in the last hour, unflagged, on the same
  track and car, and may not beat that race's own `bestLapMs`. Floors per
  distance (`TRACK_FLOORS_MS`, 300 km/h average over 2/5/10/20 km) on top
  of the 20 s global floor. A time more than 15 % faster than the board's
  best (`OUTLIER_RATIO`) is stored with `held = true` and hidden from the
  public board until an operator releases it.
- **Moderation** (no HTTP surface; run in the hub container):

      docker compose -f server/docker-compose.backend.yml exec hub node server/backend/moderation.mjs held [board]
      ... moderation.mjs release <board> <publicId>
      ... moderation.mjs purge <board> <publicId>
      ... moderation.mjs purge-account <publicId>
      ... moderation.mjs ban <publicId>      # revokes every token, hides from boards
      ... moderation.mjs unban <publicId>

## Database roles (docker-compose.backend.yml)

- `gulf_admin`: the bootstrap superuser (`POSTGRES_USER`). Used only by the
  `db-roles` one-shot job and by an operator; its password file is mounted
  only into `db` and `db-roles`.
- `gulf_app`: the hub. LOGIN, no SUPERUSER/CREATEDB/CREATEROLE/REPLICATION/
  BYPASSRLS; owns schema `gulf` (its `search_path`) and nothing else, so
  `COPY ... PROGRAM` and other superuser features are out of reach.
- `gulf_backup`: `pg_read_all_data` only, used by the nightly `pg_dump -n gulf`.

`server/db/init-roles.sh` creates or repairs all of this on every `up`;
each password lives in its own volume, generated by `db-secret`. The hub
container runs as the unprivileged `node` user.


## The game client (src/game/cloud.ts)

The browser half. Off unless `NEXT_PUBLIC_API_BASE` is set at build time
(for example `https://api.example.com/api`; the paths are `/v1/...` under
it). When it is on:

- First launch creates a guest (`POST /v1/auth/guest`) and keeps the token
  in `gulf-road-nights-account`. A browser that already has a save sends it
  once to `/v1/import/save` (clamped by the server).
- Every save goes through `writeJSON` (storage.ts), which tells cloud.ts;
  it diffs the garage against the server's copy and sends the matching
  calls (buy-car, buy-part, equip, unequip, sell-car, select), one at a
  time, and settings (`PUT /v1/settings`) and the display name
  (`PATCH /v1/me`) after a short delay. The client never sends KD.
- A finished rival race goes to `POST /v1/races`; the server computes the
  payout and unlocks, and the local save is overwritten with the server's
  garage, career, rivals beaten and settings.
- A call the server refuses leaves the server's state and the local save is
  put back in line; a network failure leaves the browser save in charge and
  the settings panel says "Offline - saved on this device".
- `tests/cloud.mjs` drives all of this in a real browser against the hub
  with `BACKEND_PGLITE=1`. Set `BACKEND_CORS_ORIGINS` to the game's origin.
- Not synced yet: quest counters (`gulf-road-nights-runs`, imported once
  only), lap boards, crews and referrals, and email sign-in screens.

## Cars on sale (the admin panel's Cars list)

`/admin` has a "Cars in the shop" table (viewers read it, operators switch
cars on and off). A car that is off is not sold: the showroom shows it
greyed out as "Not for sale right now" and `POST /v1/garage/buy-car`
answers 409 `unavailable`. Cars a player already owns are untouched, and the
two cars every new account starts with (`wain-special`, `black-demon`) cannot
be switched off.

- State: `server/data/disabled-cars.json` (`HUB_DISABLED_CARS` overrides the
  path), written atomically by `server/car-availability.mjs`, shared by the
  hub's routes and the backend's buy-car in one process.
- Admin API: `GET /api/v1/admin/cars` (viewer+), `PUT /api/v1/admin/cars/:id`
  `{enabled}` (operator+, CSRF, audited as `car.enable` / `car.disable`).
- Public: `GET /api/v1/cars/availability` -> `{disabled:[ids]}`; the game
  client (cloud.ts) reads it and refreshes every five minutes.
- Tests: `server/test/availability.test.mjs`; `tests/cloud.mjs` step "shop".

## Player sign-in (src/app/(en)/race/AccountPanel.tsx)

In the game's Settings, under the profile chip (only when the cloud is on):

- A guest can **keep the profile** by linking an email: code by email
  (`/v1/auth/email/start`, `/verify`). A linked account shows the masked
  email and can sign out of the device (`/v1/auth/logout`).
- **I already have an account** (new device): a warning that the account's
  progress replaces this device's, then a code (`/v1/auth/login/start`,
  `/verify`). The client takes the returned token, skips the one-time import
  and pulls, so the server's save wins.
- Errors (wrong or expired code, rate limit with `retryAfter`, email already
  on another account, email disabled, offline) are shown in English and
  Arabic. Sending real codes needs `SMTP_HOST/PORT/USER/PASS/FROM` on the
  server; without them (and outside production) a dry-run mailer keeps the
  codes in memory.
- `tests/helpers/dev-backend.mjs` runs the backend on its own with that
  dry-run mailer and `GET /__outbox`; `tests/account.mjs` drives link, wrong
  code, sign-in on a second browser, taken email and sign-out against it.
