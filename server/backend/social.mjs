// Social: permanent leaderboards, player settings, crews and referrals in
// Postgres, plus the one-time import of the hub's JSON ledger.
//
//   GET  /v1/leaderboards/:board?limit&around=me  (-/G) -> {board, entries, me?}
//   POST /v1/leaderboards/laps     (G) {track, mode, car, lapMs, raceId, cls?} -> {board, best, newBest, held?}
//                                  raceId = the clientRaceId of a race recorded with POST /v1/races
//   GET  /v1/settings              (G) -> {settings}
//   PUT  /v1/settings              (G) Settings -> {settings}
//   GET  /v1/crews                 (-) -> {crews}
//   GET  /v1/crews/mine            (G) -> {crew|null}
//   GET  /v1/crews/:id             (-) -> {crew}
//   POST /v1/crews                 (G) {name, tag, logo?} -> 201 {crew}
//   POST /v1/crews/:id/join        (G) -> {crew}
//   POST /v1/crews/:id/leave       (G) -> {ok}
//   GET  /v1/referrals             (G) -> {code, usedCode, invited, owed}
//   POST /v1/referrals/redeem      (G) {code} -> {ok, kd}
//   POST /v1/referrals/claim       (G) {token} -> {kd}  (idempotent)
//
// Exports for other modules: submitTime() (races.mjs records a race time),
// recordBattleWin(), validateSettings() (import-save), claimLegacyPid()
// (import-save legacyPid), importLedger() (hub startup).
//
// Board ids: `<track>:<mode>` optionally `:<cls>`, or `battle-wins`.
// Clients never post a battle win or a KD amount; laps are plausibility
// checked (owned car, catalogue car, time floor) and only a personal best
// is kept.

import { readFileSync } from "node:fs";
import { randomInt, randomUUID } from "node:crypto";
import { auth, limit, httpError, v } from "./http.mjs";

const MIN = 60_000;
export const REFERRAL_KD = 10;
/** An invitee must have linked an email or recorded this many races before redeeming. */
export const REFERRAL_MIN_RACES = 3;
/** A host earns at most this many "a friend joined" rewards per rolling 24 h. */
export const REFERRAL_HOST_DAILY_CAP = 5;
export const BATTLE_BOARD = "battle-wins";
export const BOARD_RE = /^[a-z0-9-]{1,24}:[a-z0-9-]{1,16}(:[a-z0-9-]{1,8})?$/;
const PART_RE = /^[a-z0-9][a-z0-9-]{0,23}$/;
/** No lap on any track is faster than this; per-track floors override. */
export const LAP_FLOOR_MS = 20_000;
/**
 * Per-board floors, keyed by any board segment (track or mode). The race
 * distances in src/game/distances.ts at a sustained 300 km/h (83 m/s),
 * which no car in the catalogue averages over a whole run.
 */
export const TRACK_FLOORS_MS = { sprint: 24_000, standard: 60_000, long: 120_000, marathon: 240_000 };
/** A new time this much faster than the board's current best is held for review. */
export const OUTLIER_RATIO = 0.85;
/** A lap must be posted within this long of the race it belongs to. */
export const LAP_RACE_WINDOW_MS = 60 * MIN;
const RACE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const LAP_MAX_MS = 30 * 60_000;
export const MAX_CREWS = 500;
const MAX_CREW_NAME = 28;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_RE = /^[A-Z0-9]{6}$/;
const TOKEN_RE = /^[A-Za-z0-9:_-]{1,80}$/;

// ------------------------------------------------------------ settings

/** Mirror of DEFAULT_SETTINGS and the Settings type in src/game/settings.ts. */
export const SETTINGS_SPEC = {
  reducedMotion: { type: "bool", def: false },
  colorBlindSafe: { type: "bool", def: false },
  haptics: { type: "bool", def: true },
  quality: { type: "enum", values: ["auto", "ultra", "high", "balanced", "battery"], def: "auto" },
  resolution: { type: "enum", values: ["native", 2160, 1440, 1080, 720], def: "native" },
  musicVolume: { type: "num", min: 0, max: 1, def: 0.32 },
  sfxVolume: { type: "num", min: 0, max: 1, def: 0.75 },
  largeHud: { type: "bool", def: false },
  clusterTheme: { type: "enum", values: ["sodium", "ice", "neon"], def: "sodium" },
  speedUnit: { type: "enum", values: ["kmh", "mph"], def: "kmh" },
  cameraView: { type: "enum", values: ["chase", "close", "bonnet", "bumper", "cockpit"], def: "chase" },
  sky: { type: "enum", values: ["night", "dawn", "noon", "dusk", "cycle", "kuwait"], def: "kuwait" },
  weather: { type: "enum", values: ["clear", "shower", "downpour"], def: "clear" },
  frameCap: { type: "enum", values: ["display", "vrr", 30, 60, 120, 144, 165, 240, 0], def: "display" },
  autoExposure: { type: "bool", def: true },
  exposure: { type: "num", min: -3, max: 3, def: 0 },
  brightness: { type: "num", min: 0.5, max: 2, def: 1.12 },
  contrast: { type: "num", min: 0.5, max: 2, def: 1.18 },
  highlights: { type: "num", min: -1, max: 1, def: 0 },
  saturation: { type: "num", min: 0, max: 2, def: 1.08 },
};
export const DEFAULT_SETTINGS = Object.fromEntries(Object.entries(SETTINGS_SPEC).map(([k, s]) => [k, s.def]));
const SETTINGS_MAX_BYTES = 8 * 1024;

/** Known keys only, right types, numbers clamped. Returns {settings, dropped}. */
export function validateSettings(input) {
  const out = {};
  const dropped = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { settings: out, dropped };
  for (const [k, val] of Object.entries(input)) {
    const s = Object.hasOwn(SETTINGS_SPEC, k) ? SETTINGS_SPEC[k] : null;
    if (!s) { dropped.push(k); continue; }
    if (s.type === "bool" && typeof val === "boolean") out[k] = val;
    else if (s.type === "num" && typeof val === "number" && Number.isFinite(val)) out[k] = Math.min(s.max, Math.max(s.min, val));
    else if (s.type === "enum" && s.values.includes(val)) out[k] = val;
    else dropped.push(k);
  }
  return { settings: out, dropped };
}

async function readSettings(q, accountId) {
  const { rows } = await q.query("SELECT data FROM settings WHERE account_id = $1", [accountId]);
  return { ...DEFAULT_SETTINGS, ...validateSettings(rows[0]?.data).settings };
}

// --------------------------------------------------------- leaderboards

/**
 * Record a time on a board if it is plausible and a personal best.
 * Returns { accepted, newBest, best }. Call inside a tx.
 */
export async function submitTime(q, { accountId, board, timeMs, carId, raceId = null, catalogue, now = new Date() }) {
  if (!BOARD_RE.test(board)) return { accepted: false, reason: "board" };
  const floor = Math.max(LAP_FLOOR_MS, ...board.split(":").map((seg) => TRACK_FLOORS_MS[seg] ?? 0));
  if (!Number.isInteger(timeMs) || timeMs < floor || timeMs > LAP_MAX_MS) return { accepted: false, reason: "time" };
  if (catalogue && !catalogue.cars.has(carId)) return { accepted: false, reason: "car" };
  const owned = await q.query("SELECT 1 FROM garage_cars WHERE account_id = $1 AND car_id = $2", [accountId, carId]);
  if (!owned.rows[0]) return { accepted: false, reason: "car" };
  // Outliers are kept but held off the public board until reviewed.
  const top = await q.query(
    `SELECT min(l.time_ms) AS t FROM leaderboard l JOIN accounts a ON a.id = l.account_id
      WHERE l.board = $1 AND NOT l.held AND a.banned_at IS NULL AND l.account_id <> $2`,
    [board, accountId]
  );
  const held = top.rows[0]?.t != null && timeMs < Number(top.rows[0].t) * OUTLIER_RATIO;
  const { rows } = await q.query(
    `INSERT INTO leaderboard(board, account_id, time_ms, car_id, race_id, set_at, held)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (board, account_id) DO UPDATE
       SET time_ms = EXCLUDED.time_ms, car_id = EXCLUDED.car_id, race_id = EXCLUDED.race_id,
           set_at = EXCLUDED.set_at, held = EXCLUDED.held
       WHERE leaderboard.time_ms > EXCLUDED.time_ms
     RETURNING time_ms`,
    [board, accountId, timeMs, carId, raceId, now, held]
  );
  if (rows[0]) return { accepted: true, newBest: true, best: rows[0].time_ms, held };
  const cur = await q.query("SELECT time_ms FROM leaderboard WHERE board = $1 AND account_id = $2", [board, accountId]);
  return { accepted: true, newBest: false, best: cur.rows[0]?.time_ms ?? null };
}

/** Server-side only: called when a recorded battle/duel was won. */
export async function recordBattleWin(q, accountId, n = 1) {
  const { rows } = await q.query(
    `INSERT INTO battle_wins(account_id, wins) VALUES ($1, $2)
     ON CONFLICT (account_id) DO UPDATE SET wins = battle_wins.wins + EXCLUDED.wins, updated_at = now()
     RETURNING wins`,
    [accountId, n]
  );
  return rows[0].wins;
}

async function timeBoard(db, board, lim, me) {
  const { rows } = await db.query(
    `SELECT rank() OVER (ORDER BY l.time_ms, l.set_at) AS rank, a.display_name AS name, l.time_ms, l.car_id, l.set_at
       FROM leaderboard l JOIN accounts a ON a.id = l.account_id
      WHERE l.board = $1 AND a.banned_at IS NULL AND NOT l.held
      ORDER BY l.time_ms, l.set_at LIMIT $2`,
    [board, lim]
  );
  const view = (r) => ({ rank: Number(r.rank), name: r.name, timeMs: r.time_ms, car: r.car_id, at: r.set_at });
  const out = { board, entries: rows.map(view) };
  if (me) {
    const m = await db.query(
      `SELECT * FROM (
         SELECT rank() OVER (ORDER BY l.time_ms, l.set_at) AS rank, l.account_id, a.display_name AS name, l.time_ms, l.car_id, l.set_at
           FROM leaderboard l JOIN accounts a ON a.id = l.account_id
          WHERE l.board = $1 AND a.banned_at IS NULL AND NOT l.held) r
        WHERE r.account_id = $2`,
      [board, me]
    );
    if (m.rows[0]) out.me = view(m.rows[0]);
  }
  return out;
}

async function battleBoard(db, lim, me) {
  const sql = `SELECT rank() OVER (ORDER BY b.wins DESC) AS rank, b.account_id, a.display_name AS name, b.wins
                 FROM battle_wins b JOIN accounts a ON a.id = b.account_id
                WHERE a.banned_at IS NULL AND b.wins > 0`;
  const { rows } = await db.query(`${sql} ORDER BY b.wins DESC, b.updated_at LIMIT $1`, [lim]);
  const view = (r) => ({ rank: Number(r.rank), name: r.name, wins: r.wins });
  const out = { board: BATTLE_BOARD, entries: rows.map(view) };
  if (me) {
    const m = await db.query(`SELECT * FROM (${sql}) r WHERE r.account_id = $1`, [me]);
    if (m.rows[0]) out.me = view(m.rows[0]);
  }
  return out;
}

// ---------------------------------------------------------------- crews

function sanitizeLogo(raw) {
  const hex = (x, fb) => (typeof x === "string" && /^#[0-9a-fA-F]{6}$/.test(x) ? x : fb);
  const shapes = ["shield", "circle", "hex", "diamond"];
  return {
    shape: shapes.includes(raw?.shape) ? raw.shape : "shield",
    symbol: [...String(raw?.symbol ?? "🦅")].slice(0, 2).join("").replace(/[\u0000-\u001f<>]/g, "") || "🦅",
    bg: hex(raw?.bg, "#0d1b2a"),
    fg: hex(raw?.fg, "#f5a524"),
  };
}
const cleanTag = (t) =>
  String(t ?? "").toUpperCase().replace(/[^A-Z0-9ء-ي٠-٩]/g, "").slice(0, 4);
const cleanCrewName = (n) =>
  String(n ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, "").trim().slice(0, MAX_CREW_NAME);

async function crewView(q, id) {
  const c = (await q.query("SELECT * FROM crews WHERE id = $1", [id])).rows[0];
  if (!c) return null;
  const m = await q.query("SELECT member_name, joined_at FROM crew_members WHERE crew_id = $1 ORDER BY joined_at, member_name", [id]);
  return {
    id: c.id, name: c.name, tag: c.tag, logo: c.logo, founder: c.founder_name,
    members: m.rows.map((r) => ({ name: r.member_name })),
  };
}

const isUnique = (e) => e?.code === "23505";

// ------------------------------------------------------------ referrals

const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

async function ensureCode(q, accountId) {
  const r = await q.query("SELECT code FROM referral_codes WHERE account_id = $1", [accountId]);
  if (r.rows[0]) return r.rows[0].code;
  for (let i = 0; i < 8; i++) {
    const ins = await q.query(
      "INSERT INTO referral_codes(code, account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING code",
      [newCode(), accountId]
    );
    if (ins.rows[0]) return ins.rows[0].code;
    const again = await q.query("SELECT code FROM referral_codes WHERE account_id = $1", [accountId]);
    if (again.rows[0]) return again.rows[0].code;
  }
  throw httpError(500, "internal", "internal error");
}

async function credit(q, accountId, delta, reason, ref) {
  const { rows } = await q.query("SELECT kd FROM wallets WHERE account_id = $1 FOR UPDATE", [accountId]);
  if (!rows[0]) throw httpError(404, "not_found", "no wallet");
  const after = Number(rows[0].kd) + delta;
  await q.query("UPDATE wallets SET kd = $2, updated_at = now() WHERE account_id = $1", [accountId, after]);
  await q.query("INSERT INTO kd_ledger(account_id, delta, balance_after, reason, ref) VALUES ($1,$2,$3,$4,$5)", [accountId, delta, after, reason, ref]);
  return after;
}

/**
 * Move everything a ledger pid owned to this account: its referral code,
 * its redemption, its rewards, its crew seat. First account to present a
 * pid wins. Call inside a tx (import-save). Returns what moved.
 */
export async function claimLegacyPid(q, accountId, pid) {
  if (typeof pid !== "string" || !/^[A-Za-z0-9_-]{4,80}$/.test(pid)) return { code: false, rewards: 0, crew: false };
  const p = `p:${pid}`, a = `a:${accountId}`;
  let code = false;
  const has = await q.query("SELECT 1 FROM referral_codes WHERE account_id = $1", [accountId]);
  if (!has.rows[0]) {
    const r = await q.query("UPDATE referral_codes SET account_id = $1, legacy_pid = NULL WHERE legacy_pid = $2 RETURNING code", [accountId, pid]);
    code = !!r.rows[0];
  }
  const mine = await q.query("SELECT 1 FROM referral_redemptions WHERE invitee_key = $1", [a]);
  if (!mine.rows[0]) await q.query("UPDATE referral_redemptions SET invitee_key = $1 WHERE invitee_key = $2", [a, p]);
  const rw = await q.query("UPDATE referral_rewards SET owner_key = $1 WHERE owner_key = $2", [a, p]);
  let crew = false;
  const inCrew = await q.query("SELECT 1 FROM crew_members WHERE account_id = $1", [accountId]);
  if (!inCrew.rows[0]) {
    const r = await q.query(
      `UPDATE crew_members SET account_id = $1, legacy_pid = NULL
        WHERE ctid = (SELECT ctid FROM crew_members WHERE legacy_pid = $2 AND account_id IS NULL LIMIT 1) RETURNING crew_id`,
      [accountId, pid]
    );
    crew = !!r.rows[0];
  }
  return { code, rewards: rw.rowCount || 0, crew };
}

// ------------------------------------------------------- ledger import

/**
 * One-time import of the hub's JSON ledger (server/data/referrals.json).
 * Returns the counts, or null if it already ran or the file is missing.
 */
export async function importLedger(db, path = process.env.HUB_LEDGER || "server/data/referrals.json", log = console) {
  const done = await db.query("SELECT 1 FROM imports WHERE name = 'ledger-v1'");
  if (done.rows[0]) return null;
  let raw;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    if (err.code !== "ENOENT") log.warn?.(`[social] ledger not imported: ${err.code || "parse error"}`);
    return null;
  }
  const str = (x, max) => (typeof x === "string" && x.length > 0 && x.length <= max ? x : null);
  const counts = { codes: 0, redemptions: 0, rewards: 0, paid: 0, crews: 0, members: 0 };
  await db.tx(async (q) => {
    const again = await q.query("SELECT 1 FROM imports WHERE name = 'ledger-v1' FOR UPDATE");
    if (again.rows[0]) return;
    const refs = raw && typeof raw.referrals === "object" && raw.referrals ? Object.entries(raw.referrals) : [];
    for (const [pid, e] of refs) {
      const code = str(e?.code, 6);
      if (!str(pid, 80) || !code || !CODE_RE.test(code)) continue;
      const r = await q.query("INSERT INTO referral_codes(code, legacy_pid) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING code", [code, pid]);
      counts.codes += r.rowCount || 0;
    }
    for (const [pid, e] of refs) {
      if (!str(pid, 80)) continue;
      const key = `p:${pid}`;
      const used = str(e?.usedCode, 6);
      if (used) {
        const r = await q.query(
          "INSERT INTO referral_redemptions(invitee_key, code) SELECT $1, code FROM referral_codes WHERE code = $2 ON CONFLICT DO NOTHING",
          [key, used]
        );
        counts.redemptions += r.rowCount || 0;
      }
      for (const o of Array.isArray(e?.owed) ? e.owed : []) {
        const tok = str(o?.token, 80);
        const kd = Number.isInteger(o?.kd) && o.kd > 0 && o.kd <= 1000 ? o.kd : null;
        if (!tok || !TOKEN_RE.test(tok) || !kd) continue;
        const r = await q.query(
          "INSERT INTO referral_rewards(token, owner_key, kd, why) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
          [tok, key, kd, String(o.why ?? "").slice(0, 80)]
        );
        counts.rewards += r.rowCount || 0;
      }
      for (const t of Array.isArray(e?.paid) ? e.paid : []) {
        const tok = str(t, 80);
        if (!tok || !TOKEN_RE.test(tok)) continue;
        const r = await q.query(
          "INSERT INTO referral_rewards(token, owner_key, kd, why, paid_at) VALUES ($1,$2,$3,'paid before import', now()) ON CONFLICT DO NOTHING",
          [tok, key, REFERRAL_KD]
        );
        counts.paid += r.rowCount || 0;
      }
    }
    let maxId = Number(raw?.nextTeamId) > 1 ? Number(raw.nextTeamId) - 1 : 0;
    for (const t of Array.isArray(raw?.teams) ? raw.teams : []) {
      const id = str(String(t?.id ?? ""), 32);
      const name = cleanCrewName(t?.name);
      const tag = cleanTag(t?.tag);
      if (!id || !name || !tag) continue;
      const n = Number(id.replace(/^t/, ""));
      if (Number.isInteger(n)) maxId = Math.max(maxId, n);
      const r = await q.query(
        "INSERT INTO crews(id, name, tag, logo, founder_name) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id",
        [id, name, tag, JSON.stringify(sanitizeLogo(t.logo)), String(t.founder ?? "").slice(0, 24)]
      );
      if (!r.rows[0]) continue;
      counts.crews++;
      const pids = new Map((Array.isArray(t.pids) ? t.pids : []).filter(Array.isArray).map(([nm, p]) => [String(nm), String(p)]));
      for (const m of Array.isArray(t.members) ? t.members : []) {
        const nm = str(String(m ?? ""), 24);
        if (!nm) continue;
        const pid = pids.get(nm);
        const mr = await q.query(
          "INSERT INTO crew_members(crew_id, member_name, legacy_pid) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
          [id, nm, pid && pid.length <= 80 ? pid : null]
        );
        counts.members += mr.rowCount || 0;
      }
    }
    if (maxId > 0) await q.query("SELECT setval('crew_id_seq', $1)", [maxId]);
    await q.query("INSERT INTO imports(name, detail) VALUES ('ledger-v1', $1)", [JSON.stringify(counts)]);
  });
  log.log?.(`[social] ledger imported: ${counts.codes} codes, ${counts.crews} crews`);
  return counts;
}

// ------------------------------------------------------------- register

export function register(router, ctx) {
  const db = ctx.db;
  const cat = ctx.catalogue;
  const now = ctx.now || (() => new Date());
  const authed = auth(db);
  const maybe = auth(db, { optional: true });

  // ---- leaderboards
  router.post("/v1/leaderboards/laps", authed, limit("lap", 60, 10 * MIN), async (req) => {
    const b = req.body;
    const track = v.str(b, "track", { max: 24, re: PART_RE });
    const mode = v.str(b, "mode", { max: 16, re: PART_RE });
    const cls = v.str(b, "cls", { max: 8, re: PART_RE, optional: true });
    const car = v.str(b, "car", { max: 64, re: v.id });
    const lapMs = v.int(b, "lapMs", { min: 1, max: LAP_MAX_MS });
    const raceId = v.str(b, "raceId", { max: 64, re: RACE_ID_RE });
    const board = cls ? `${track}:${mode}:${cls}` : `${track}:${mode}`;
    const r = await db.tx(async (q) => {
      // A lap is only accepted against a race this account recorded (POST
      // /v1/races), recently, unflagged, on the same track and car, and no
      // faster than that race's own best lap.
      const race = await q.query(
        `SELECT id, best_lap_ms, created_at FROM races
          WHERE account_id = $1 AND client_race_id = $2 AND track = $3 AND car_id = $4 AND flagged IS NULL`,
        [req.account.id, raceId, track, car]
      );
      const rr = race.rows[0];
      if (!rr) return { accepted: false, reason: "race" };
      if (now().getTime() - new Date(rr.created_at).getTime() > LAP_RACE_WINDOW_MS) return { accepted: false, reason: "race" };
      if (rr.best_lap_ms == null || lapMs < rr.best_lap_ms) return { accepted: false, reason: "time" };
      const used = await q.query("SELECT 1 FROM leaderboard WHERE race_id = $1 AND board <> $2", [rr.id, board]);
      if (used.rows[0]) return { accepted: false, reason: "race" };
      return submitTime(q, { accountId: req.account.id, board, timeMs: lapMs, carId: car, raceId: rr.id, catalogue: cat, now: now() });
    });
    if (!r.accepted) {
      const field = r.reason === "car" ? "car" : r.reason === "race" ? "raceId" : "lapMs";
      throw httpError(400, "implausible", "lap was not accepted", { field });
    }
    return { board, best: r.best, newBest: r.newBest, ...(r.held ? { held: true } : {}) };
  });

  router.get("/v1/leaderboards/:board", maybe, limit("board", 120, MIN, (r) => `ip${r.ip}`), async (req) => {
    const board = req.params.board;
    if (board !== BATTLE_BOARD && !BOARD_RE.test(board)) throw httpError(400, "invalid", "board is invalid", { field: "board" });
    const n = Number(req.query.limit ?? 50);
    const lim = Number.isInteger(n) && n >= 1 ? Math.min(n, 100) : 50;
    const me = req.query.around === "me" && req.account ? req.account.id : null;
    return board === BATTLE_BOARD ? battleBoard(db, lim, me) : timeBoard(db, board, lim, me);
  });

  // ---- settings
  router.get("/v1/settings", authed, async (req) => ({ settings: await readSettings(db, req.account.id) }));

  router.put("/v1/settings", authed, limit("settings", 60, 10 * MIN), async (req) => {
    if (Buffer.byteLength(JSON.stringify(req.body)) > SETTINGS_MAX_BYTES) throw httpError(413, "too_large", "settings too large");
    const { settings, dropped } = validateSettings(req.body);
    const merged = await db.tx(async (q) => {
      const cur = await readSettings(q, req.account.id);
      const next = { ...cur, ...settings };
      await q.query(
        `INSERT INTO settings(account_id, data, updated_at) VALUES ($1, $2, now())
         ON CONFLICT (account_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
        [req.account.id, JSON.stringify(next)]
      );
      return next;
    });
    return { settings: merged, ...(dropped.length ? { dropped } : {}) };
  });

  // ---- crews
  router.get("/v1/crews", limit("crews", 60, MIN, (r) => `ip${r.ip}`), async () => {
    const { rows } = await db.query("SELECT id FROM crews ORDER BY created_at, id LIMIT $1", [MAX_CREWS]);
    const crews = [];
    for (const r of rows) crews.push(await crewView(db, r.id));
    return { crews };
  });

  router.get("/v1/crews/mine", authed, async (req) => {
    const { rows } = await db.query("SELECT crew_id FROM crew_members WHERE account_id = $1", [req.account.id]);
    return { crew: rows[0] ? await crewView(db, rows[0].crew_id) : null };
  });

  router.get("/v1/crews/:id", async (req) => {
    const id = req.params.id;
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(id)) throw httpError(404, "not_found", "no such crew");
    const crew = await crewView(db, id);
    if (!crew) throw httpError(404, "not_found", "no such crew");
    return { crew };
  });

  router.post("/v1/crews", authed, limit("crew-create", 5, 60 * MIN), async (req) => {
    const name = cleanCrewName(v.str(req.body, "name", { max: 64 }));
    const tag = cleanTag(v.str(req.body, "tag", { max: 16 }));
    if (!name) throw httpError(400, "invalid", "name is invalid", { field: "name" });
    if (!tag) throw httpError(400, "invalid", "tag is invalid", { field: "tag" });
    const logo = sanitizeLogo(req.body.logo);
    const crew = await db.tx(async (q) => {
      const count = await q.query("SELECT count(*)::int AS n FROM crews");
      if (count.rows[0].n >= MAX_CREWS) throw httpError(409, "conflict", "too many crews");
      const inCrew = await q.query("SELECT 1 FROM crew_members WHERE account_id = $1", [req.account.id]);
      if (inCrew.rows[0]) throw httpError(409, "conflict", "already in a crew");
      const taken = await q.query("SELECT 1 FROM crews WHERE lower(name) = lower($1) OR lower(tag) = lower($2)", [name, tag]);
      if (taken.rows[0]) throw httpError(409, "conflict", "name or tag taken");
      const id = `t${(await q.query("SELECT nextval('crew_id_seq') AS n")).rows[0].n}`;
      await q.query(
        "INSERT INTO crews(id, name, tag, logo, founder_account_id, founder_name) VALUES ($1,$2,$3,$4,$5,$6)",
        [id, name, tag, JSON.stringify(logo), req.account.id, req.account.display_name]
      );
      await q.query("INSERT INTO crew_members(crew_id, member_name, account_id) VALUES ($1,$2,$3)", [id, req.account.display_name, req.account.id]);
      return crewView(q, id);
    }).catch((e) => { throw isUnique(e) ? httpError(409, "conflict", "name or tag taken") : e; });
    return { status: 201, body: { crew } };
  });

  router.post("/v1/crews/:id/join", authed, limit("crew-join", 20, 60 * MIN), async (req) => {
    const id = req.params.id;
    const crew = await db.tx(async (q) => {
      const c = await q.query("SELECT id FROM crews WHERE id = $1 FOR UPDATE", [id]);
      if (!c.rows[0]) throw httpError(404, "not_found", "no such crew");
      const inCrew = await q.query("SELECT crew_id FROM crew_members WHERE account_id = $1", [req.account.id]);
      if (inCrew.rows[0]) {
        if (inCrew.rows[0].crew_id === id) return crewView(q, id);
        throw httpError(409, "conflict", "already in a crew");
      }
      const ins = await q.query(
        "INSERT INTO crew_members(crew_id, member_name, account_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING crew_id",
        [id, req.account.display_name, req.account.id]
      );
      if (!ins.rows[0]) throw httpError(409, "conflict", "a member already has that name");
      return crewView(q, id);
    });
    return { crew };
  });

  router.post("/v1/crews/:id/leave", authed, async (req) => {
    await db.tx(async (q) => {
      const r = await q.query("DELETE FROM crew_members WHERE crew_id = $1 AND account_id = $2 RETURNING crew_id", [req.params.id, req.account.id]);
      if (!r.rows[0]) throw httpError(404, "not_found", "not in that crew");
      const left = await q.query("SELECT 1 FROM crew_members WHERE crew_id = $1 LIMIT 1", [req.params.id]);
      if (!left.rows[0]) await q.query("DELETE FROM crews WHERE id = $1", [req.params.id]);
    });
    return { ok: true };
  });

  // ---- referrals
  router.get("/v1/referrals", authed, async (req) => {
    const a = `a:${req.account.id}`;
    return db.tx(async (q) => {
      const code = await ensureCode(q, req.account.id);
      const used = await q.query("SELECT code FROM referral_redemptions WHERE invitee_key = $1", [a]);
      const inv = await q.query("SELECT count(*)::int AS n FROM referral_redemptions WHERE code = $1", [code]);
      const owed = await q.query("SELECT token, kd, why FROM referral_rewards WHERE owner_key = $1 AND paid_at IS NULL ORDER BY created_at, token", [a]);
      return { code, usedCode: used.rows[0]?.code ?? null, invited: inv.rows[0].n, owed: owed.rows.map((r) => ({ token: r.token, kd: r.kd, why: r.why })) };
    });
  });

  router.post("/v1/referrals/redeem", authed, limit("ref-redeem", 10, 60 * MIN), async (req) => {
    const code = String(v.str(req.body, "code", { max: 16 })).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!CODE_RE.test(code)) throw httpError(400, "invalid", "code is invalid", { field: "code" });
    const a = `a:${req.account.id}`;
    await db.tx(async (q) => {
      const owner = await q.query("SELECT account_id, legacy_pid FROM referral_codes WHERE code = $1", [code]);
      const o = owner.rows[0];
      if (!o) throw httpError(404, "not_found", "nobody is using that code");
      if (o.account_id === req.account.id) throw httpError(409, "conflict", "that is your own code");
      // Guests are free, so a brand-new one must not be able to mint KD for
      // a host. Require something real first: a linked email or a few races.
      const me = await q.query(
        `SELECT a.email_verified_at, (SELECT count(*)::int FROM races r WHERE r.account_id = a.id) AS races
           FROM accounts a WHERE a.id = $1`,
        [req.account.id]
      );
      const m = me.rows[0];
      if (!m || (!m.email_verified_at && m.races < REFERRAL_MIN_RACES))
        throw httpError(403, "not_eligible", `link an email or finish ${REFERRAL_MIN_RACES} races before using an invite`);
      const ins = await q.query("INSERT INTO referral_redemptions(invitee_key, code) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING code", [a, code]);
      if (!ins.rows[0]) throw httpError(409, "conflict", "you have already used an invite");
      const stamp = randomUUID();
      const hostKey = o.account_id ? `a:${o.account_id}` : `p:${o.legacy_pid}`;
      await q.query("INSERT INTO referral_rewards(token, owner_key, kd, why) VALUES ($1,$2,$3,$4)", [`joined:${stamp}`, a, REFERRAL_KD, "Joined on an invite"]);
      // Per-host daily cap: the redemption still counts, the host reward stops.
      const recent = await q.query(
        "SELECT count(*)::int AS n FROM referral_rewards WHERE owner_key = $1 AND token LIKE 'invited:%' AND created_at > now() - interval '24 hours'",
        [hostKey]
      );
      if (recent.rows[0].n < REFERRAL_HOST_DAILY_CAP)
        await q.query("INSERT INTO referral_rewards(token, owner_key, kd, why) VALUES ($1,$2,$3,$4)", [`invited:${stamp}`, hostKey, REFERRAL_KD, "A friend joined on your code"]);
    });
    return { ok: true, kd: REFERRAL_KD };
  });

  router.post("/v1/referrals/claim", authed, limit("ref-claim", 60, 10 * MIN), async (req) => {
    const token = v.str(req.body, "token", { max: 80, re: TOKEN_RE });
    const a = `a:${req.account.id}`;
    const kd = await db.tx(async (q) => {
      const r = await q.query("SELECT kd, paid_at FROM referral_rewards WHERE token = $1 AND owner_key = $2 FOR UPDATE", [token, a]);
      const row = r.rows[0];
      if (!row) throw httpError(404, "not_found", "no such reward");
      if (row.paid_at) return Number((await q.query("SELECT kd FROM wallets WHERE account_id = $1", [req.account.id])).rows[0]?.kd ?? 0);
      await q.query("UPDATE referral_rewards SET paid_at = now() WHERE token = $1", [token]);
      return credit(q, req.account.id, Number(row.kd), "referral", token);
    });
    return { kd };
  });
}
