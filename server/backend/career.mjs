// Career and progress: profile stats, rivals beaten, quests, unlocks,
// race results (with the server-side KD payout) and race history.
// See BACKEND.md "Career, quests, settings" and "race payout".
//
//   register(router, { db, catalogue, now })
//   getCareer(q, accountId)                     -> { profile, rivalsBeaten, quests, unlocks }
//   recordRace(q, accountId, body, ctx)         -> { race, kd, career, replayed? }
//   syncQuests(q, accountId, sent, now)         -> { quests, paid }
//
// Payout rule mirrors src/game/engine.ts: beating rival `i` pays
// 400 + i * 300 + wager; losing debits the wager. Rivals are raced in
// order, so only rival index == rivals_beaten can pay. XP mirrors the
// engine's breakdown, computed here from fields the server can bound.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { auth, limit, httpError, v } from "./http.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME = process.env.BACKEND_GAME_DIR || join(HERE, "..", "..", "src", "game");

// ------------------------------------------------------- game tables

function readGame(file) {
  try { return readFileSync(join(GAME, file), "utf8"); } catch { return ""; }
}

/** Rival ids in roster order, parsed from rivals.ts (the RIVALS array). */
export function parseRivals(src) {
  const at = src.indexOf("export const RIVALS");
  if (at < 0) return [];
  return [...src.slice(at).matchAll(/^ {4}id: "([a-z0-9-]+)"/gm)].map((m) => m[1]);
}
/** WAGERS from mods.ts. */
export function parseWagers(src) {
  const m = /export const WAGERS\s*=\s*\[([\d,\s]+)\]/.exec(src);
  return m ? m[1].split(",").map((x) => Number(x.trim())).filter(Number.isFinite) : [];
}
/** Quests: id, metric, target, reward, from quests.ts. */
export function parseQuests(src) {
  const at = src.indexOf("export const QUESTS");
  if (at < 0) return [];
  const out = [];
  for (const blk of src.slice(at).split(/\n {2}\{/).slice(1)) {
    const id = /id: "([a-z0-9-]+)"/.exec(blk)?.[1];
    const metric = /metric: "([A-Za-z]+)"/.exec(blk)?.[1];
    const target = Number(/target: (\d+)/.exec(blk)?.[1]);
    const reward = Number(/reward: (\d+)/.exec(blk)?.[1]);
    if (id && metric && target > 0 && reward >= 0) out.push({ id, metric, target, reward });
  }
  return out;
}

export const RIVAL_IDS = parseRivals(readGame("rivals.ts"));
export const WAGERS = parseWagers(readGame("mods.ts"));
export const QUESTS = parseQuests(readGame("quests.ts"));
if (!RIVAL_IDS.length || !WAGERS.length || !QUESTS.length)
  throw new Error("career: could not parse rivals/wagers/quests from src/game");

export const QUEST_METRICS = ["metDrivers", "togetherM", "towSeconds", "duelWins", "matchedSeconds", "driftBeside"];

/** Per-sync growth caps. Rate-based caps scale with wall time since the last sync. */
const GROWTH = {
  metDrivers: { flat: 50 },
  duelWins: { flat: 10 },
  driftBeside: { flat: 2000, perSec: 50 },
  togetherM: { flat: 500, perSec: 130 }, // ~470 km/h
  towSeconds: { flat: 10, perSec: 1 },
  matchedSeconds: { flat: 10, perSec: 1 },
};

export const MAX_TOP_SPEED = 450;
export const MIN_RACE_MS = 15_000; // a rival battle cannot be won faster than this
export const MAX_RACE_MS = 60 * 60_000;
export const rivalPayout = (index, wager) => 400 + index * 300 + wager;
export const wagerCeiling = (index) => 1000 * Math.pow(2, index);
const MODES = ["rival", "duel", "sprint", "time_trial", "free"];
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const TRACK_RE = /^[a-z0-9-]{1,48}$/;

// -------------------------------------------------------------- wallet

async function move(q, accountId, delta, reason, ref) {
  const { rows } = await q.query("SELECT kd FROM wallets WHERE account_id = $1 FOR UPDATE", [accountId]);
  if (!rows[0]) throw httpError(404, "not_found", "no wallet");
  const after = Number(rows[0].kd) + delta;
  if (after < 0) throw httpError(409, "insufficient_kd", "not enough KD");
  await q.query("UPDATE wallets SET kd = $2, updated_at = now() WHERE account_id = $1", [accountId, after]);
  await q.query(
    "INSERT INTO kd_ledger(account_id, delta, balance_after, reason, ref) VALUES ($1, $2, $3, $4, $5)",
    [accountId, delta, after, reason, ref]
  );
  return after;
}
async function kdOf(q, accountId, lock = false) {
  const { rows } = await q.query(`SELECT kd FROM wallets WHERE account_id = $1${lock ? " FOR UPDATE" : ""}`, [accountId]);
  return Number(rows[0]?.kd ?? 0);
}

// -------------------------------------------------------------- career

const jsonOf = (x, d) => (x == null ? d : typeof x === "string" ? JSON.parse(x) : x);

function cleanQuests(raw) {
  const out = {};
  for (const k of QUEST_METRICS) out[k] = Number.isFinite(raw?.[k]) && raw[k] > 0 ? raw[k] : 0;
  return out;
}

function careerView(r) {
  return {
    profile: {
      xp: Number(r.xp), races: r.races, wins: r.wins, losses: r.losses, topSpeed: r.top_speed,
      bestLapMs: r.best_lap_ms, cleanWins: r.clean_wins, streak: r.streak, bestStreak: r.best_streak,
    },
    rivalsBeaten: r.rivals_beaten,
    quests: cleanQuests(jsonOf(r.quests, {})),
    unlocks: jsonOf(r.unlocks, []),
  };
}

async function careerRow(q, accountId, lock = false) {
  const { rows } = await q.query(`SELECT * FROM careers WHERE account_id = $1${lock ? " FOR UPDATE" : ""}`, [accountId]);
  if (!rows[0]) throw httpError(404, "not_found", "no career");
  return rows[0];
}
export async function getCareer(q, accountId) {
  return careerView(await careerRow(q, accountId));
}

// -------------------------------------------------------------- quests

/** Monotonic, growth-capped merge; pays each quest reward once (kd_ledger reason=quest). */
export async function syncQuests(q, accountId, sent, now = new Date()) {
  const row = await careerRow(q, accountId, true);
  const have = cleanQuests(jsonOf(row.quests, {}));
  const last = row.quests_synced_at ? new Date(row.quests_synced_at) : null;
  const secs = last ? Math.max(0, (now - last) / 1000) : 0;
  const next = { ...have };
  const capped = [];
  for (const k of QUEST_METRICS) {
    const x = sent?.[k];
    if (x === undefined) continue;
    if (typeof x !== "number" || !Number.isFinite(x) || x < 0) throw httpError(400, "invalid", `${k} is invalid`, { field: k });
    const g = GROWTH[k];
    const max = have[k] + g.flat + (g.perSec ?? 0) * secs;
    const val = Math.min(x, max);
    if (val < x) capped.push(k);
    next[k] = Math.max(have[k], k === "metDrivers" || k === "duelWins" ? Math.floor(val) : val);
  }
  await q.query("UPDATE careers SET quests = $2, quests_synced_at = $3, updated_at = now() WHERE account_id = $1", [
    accountId, JSON.stringify(next), now,
  ]);
  const paid = [];
  for (const quest of QUESTS) {
    if (next[quest.metric] < quest.target || quest.reward <= 0) continue;
    const done = await q.query("SELECT 1 FROM kd_ledger WHERE account_id = $1 AND reason = 'quest' AND ref = $2", [accountId, quest.id]);
    if (done.rows.length) continue;
    await move(q, accountId, quest.reward, "quest", quest.id);
    paid.push({ id: quest.id, kd: quest.reward });
  }
  return { quests: next, paid, capped };
}

// --------------------------------------------------------------- races

function parseRace(b) {
  const r = {
    clientRaceId: v.str(b, "clientRaceId", { max: 64, re: CLIENT_ID_RE }),
    mode: v.str(b, "mode", { max: 16 }),
    track: v.str(b, "track", { max: 48, re: TRACK_RE }),
    car: v.str(b, "car", { max: 64, re: v.id }),
    won: v.bool(b, "won"),
    place: v.int(b, "place", { min: 1, max: 64, optional: true }),
    timeMs: v.int(b, "timeMs", { min: 1, max: MAX_RACE_MS, optional: true }),
    bestLapMs: v.int(b, "bestLapMs", { min: 1, max: MAX_RACE_MS, optional: true }),
    topSpeed: v.num(b, "topSpeed", { min: 0, max: 2000, optional: true }),
    wager: v.int(b, "wager", { min: 0, max: 10_000_000, optional: true }) ?? 0,
    rival: v.str(b, "rival", { max: 64, re: v.id, optional: true }),
    clean: v.bool(b, "clean", { optional: true }) ?? false,
  };
  if (!MODES.includes(r.mode)) throw httpError(400, "invalid", "mode is invalid", { field: "mode" });
  if (r.wager && !WAGERS.includes(r.wager)) throw httpError(400, "invalid", "wager is not a stake tier", { field: "wager" });
  if (r.mode === "rival" && !r.rival) throw httpError(400, "invalid", "rival is required", { field: "rival" });
  if (r.mode !== "rival" && r.wager) throw httpError(400, "invalid", "only rival races carry a wager", { field: "wager" });
  if (r.rival && !RIVAL_IDS.includes(r.rival)) throw httpError(404, "not_found", "unknown rival", { field: "rival" });
  return r;
}

function raceView(row) {
  return {
    id: row.id, clientRaceId: row.client_race_id, mode: row.mode, track: row.track, car: row.car_id,
    rival: row.rival_id ?? undefined, place: row.place ?? undefined, won: row.won,
    timeMs: row.time_ms ?? undefined, bestLapMs: row.best_lap_ms ?? undefined, topSpeed: row.top_speed ?? undefined,
    wager: Number(row.wager_kd), payout: Number(row.payout_kd), xp: row.xp_gained,
    flagged: row.flagged ?? undefined, at: new Date(row.created_at).toISOString(),
  };
}

/** XP as engine.ts buildResult() itemises it, from what the server can bound. */
function xpFor(r, tier, champion) {
  if (!r.won) return 30;
  let xp = 150;
  if (tier >= 0) xp += 40 * (tier + 1);
  if (r.clean) xp += 75;
  if ((r.topSpeed ?? 0) >= 280) xp += 40;
  if (r.wager > 0) xp += 50;
  if (champion) xp += 500;
  return xp;
}

export async function recordRace(q, accountId, body) {
  const r = parseRace(body);
  // Serialise this account's results on the career row.
  const row = await careerRow(q, accountId, true);
  const prior = await q.query("SELECT * FROM races WHERE account_id = $1 AND client_race_id = $2", [accountId, r.clientRaceId]);
  if (prior.rows[0]) {
    return { race: raceView(prior.rows[0]), kd: await kdOf(q, accountId), career: careerView(row), replayed: true };
  }
  const owned = await q.query("SELECT 1 FROM garage_cars WHERE account_id = $1 AND car_id = $2", [accountId, r.car]);
  if (!owned.rows.length) throw httpError(409, "conflict", "car not owned", { field: "car" });

  const beaten = row.rivals_beaten;
  const tier = r.rival ? RIVAL_IDS.indexOf(r.rival) : -1;
  let flagged = null;
  if ((r.topSpeed ?? 0) > MAX_TOP_SPEED) flagged = "top_speed";
  else if (r.mode === "rival" && r.won && (r.timeMs === undefined || r.timeMs < MIN_RACE_MS)) flagged = "time";
  else if (r.mode === "rival" && tier !== beaten) flagged = "rival_order";
  else if (r.wager > wagerCeiling(Math.max(tier, 0))) flagged = "wager_ceiling";
  else if (r.wager > (await kdOf(q, accountId, true))) flagged = "wager_balance";

  let payout = 0;
  let wonRival = false;
  if (!flagged && r.mode === "rival") {
    if (r.won) { payout = rivalPayout(tier, r.wager); wonRival = true; }
    else payout = -r.wager;
  }
  const champion = wonRival && tier === RIVAL_IDS.length - 1;
  const xp = flagged ? 0 : xpFor(r, tier, champion);

  const ins = await q.query(
    `INSERT INTO races(account_id, client_race_id, mode, track, car_id, place, won, time_ms, best_lap_ms,
                       top_speed, wager_kd, payout_kd, xp_gained, flagged, rival_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
    [accountId, r.clientRaceId, r.mode, r.track, r.car, r.place ?? null, r.won, r.timeMs ?? null,
      r.bestLapMs ?? null, r.topSpeed ?? null, flagged ? 0 : r.wager, payout, xp, flagged, r.rival ?? null]
  );
  if (payout > 0) await move(q, accountId, payout, "race_payout", r.clientRaceId);
  else if (payout < 0) await move(q, accountId, payout, "race_wager", r.clientRaceId);

  if (!flagged) {
    const unlocks = jsonOf(row.unlocks, []);
    let rivals = beaten;
    if (wonRival && !unlocks.includes(`rival:${r.rival}`)) {
      unlocks.push(`rival:${r.rival}`);
      rivals = Math.min(RIVAL_IDS.length, beaten + 1);
      if (champion && !unlocks.includes("champion")) unlocks.push("champion");
    }
    const lap = r.bestLapMs && (row.best_lap_ms === 0 || r.bestLapMs < row.best_lap_ms) ? r.bestLapMs : row.best_lap_ms;
    const streak = r.won ? row.streak + 1 : 0;
    await q.query(
      `UPDATE careers SET xp = xp + $2, races = races + 1, wins = wins + $3, losses = losses + $4,
         top_speed = GREATEST(top_speed, $5), best_lap_ms = $6, clean_wins = clean_wins + $7,
         streak = $8, best_streak = GREATEST(best_streak, $8), rivals_beaten = $9, unlocks = $10, updated_at = now()
       WHERE account_id = $1`,
      [accountId, xp, r.won ? 1 : 0, r.won ? 0 : 1, Math.round(r.topSpeed ?? 0), lap,
        r.won && r.clean ? 1 : 0, streak, rivals, JSON.stringify(unlocks)]
    );
  }
  return { race: raceView(ins.rows[0]), kd: await kdOf(q, accountId), career: await getCareer(q, accountId) };
}

export async function listRaces(q, accountId, { limit: n = 20, before } = {}) {
  const lim = Math.max(1, Math.min(50, n));
  const { rows } = await q.query(
    `SELECT * FROM races WHERE account_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT $3`,
    [accountId, before ?? null, lim + 1]
  );
  const races = rows.slice(0, lim).map(raceView);
  return rows.length > lim ? { races, next: races[races.length - 1].id } : { races };
}

// -------------------------------------------------------------- routes

export function register(router, ctx) {
  const { db } = ctx;
  const now = ctx.now ?? (() => new Date());
  const authed = auth(db);
  const raceLimit = limit("race-write", 30, 60_000);
  const questLimit = limit("quest-sync", 30, 60_000);

  router.get("/v1/career", authed, (req) => getCareer(db, req.account.id));

  router.put("/v1/career/quests", authed, questLimit, async (req) => {
    const b = req.body;
    if (!b || typeof b !== "object" || Array.isArray(b)) throw httpError(400, "invalid", "body must be an object");
    return db.tx((q) => syncQuests(q, req.account.id, b, now()));
  });

  router.post("/v1/races", authed, raceLimit, async (req) => {
    const out = await db.tx((q) => recordRace(q, req.account.id, req.body));
    return out.replayed ? out : { status: 201, body: out };
  });

  router.get("/v1/races", authed, async (req) => {
    const u = req.query ?? new URL(req.url, "http://x").searchParams;
    const get = (k) => (typeof u.get === "function" ? u.get(k) : u[k]);
    const num = (k, max) => {
      const s = get(k);
      if (s == null || s === "") return undefined;
      if (!/^\d{1,15}$/.test(s) || Number(s) < 1 || Number(s) > max) throw httpError(400, "invalid", `${k} is invalid`, { field: k });
      return Number(s);
    };
    return listRaces(db, req.account.id, { limit: num("limit", 50), before: num("before", Number.MAX_SAFE_INTEGER) });
  });
}
