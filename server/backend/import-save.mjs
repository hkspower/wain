// One-time import of an existing browser save into a fresh account.
//
//   POST /v1/import/save (G)
//     {garage, career, settings, rivalsBeaten, quests?, legacyPid?}
//     -> {garage, career, settings, clamped:[...], legacy}
//
// The raw values of localStorage gulf-road-nights-garage, -career,
// -settings, -progress (and the quest counters). A save is self-reported,
// so every number is clamped (BACKEND.md "Import of an existing browser
// save"). Allowed once per account, and only before any purchase or race.

import { auth, limit, httpError } from "./http.mjs";
import { importGarage, getGarage } from "./garage.mjs";
import { RIVAL_IDS, QUESTS, QUEST_METRICS, getCareer } from "./career.mjs";
import { validateSettings, claimLegacyPid, DEFAULT_SETTINGS } from "./social.mjs";

export const CAREER_CAPS = {
  xp: 200_000,
  races: 100_000,
  wins: 100_000,
  losses: 100_000,
  topSpeed: 450,
  bestLapMs: 30 * 60_000,
  cleanWins: 100_000,
  streak: 10_000,
  bestStreak: 10_000,
};
const COLS = {
  xp: "xp", races: "races", wins: "wins", losses: "losses", topSpeed: "top_speed",
  bestLapMs: "best_lap_ms", cleanWins: "clean_wins", streak: "streak", bestStreak: "best_streak",
};

const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const parseMaybe = (x) => {
  if (typeof x !== "string") return x;
  try { return JSON.parse(x); } catch { return undefined; }
};
function clampNum(x, max, field, clamped, { int = true } = {}) {
  if (typeof x !== "number" || !Number.isFinite(x) || x < 0) return 0;
  let n = int ? Math.floor(x) : x;
  if (n > max) { clamped.push({ field, from: n, to: max }); n = max; }
  return n;
}

/** How long after account creation POST /v1/import/save is accepted. */
export const IMPORT_WINDOW_MS = 60 * 60_000;

export async function importSave(q, accountId, body, { catalogue, now } = {}) {
  const acct = await q.query("SELECT imported_save_at, created_at FROM accounts WHERE id = $1 FOR UPDATE", [accountId]);
  if (!acct.rows[0]) throw httpError(404, "not_found", "no account");
  // Only right after the account is created: the import exists for the
  // first launch of a client that already had a browser save.
  const age = (now ? now() : new Date()).getTime() - new Date(acct.rows[0].created_at).getTime();
  if (age > IMPORT_WINDOW_MS) throw httpError(409, "conflict", "the save import window has closed");
  if (acct.rows[0].imported_save_at) throw httpError(409, "conflict", "save already imported");
  const raced = await q.query("SELECT 1 FROM races WHERE account_id = $1 LIMIT 1", [accountId]);
  if (raced.rows.length) throw httpError(409, "conflict", "account already has races");

  const clamped = [];
  const b = obj(body);

  // Rivals beaten first: it gates which imported cars are allowed.
  const rawRivals = parseMaybe(b.rivalsBeaten);
  const rivalsBeaten = clampNum(Number(rawRivals), RIVAL_IDS.length, "rivalsBeaten", clamped);

  const g = await importGarage(q, accountId, obj(parseMaybe(b.garage)), { catalogue, rivalsBeaten });
  for (const c of g?.clamped ?? []) clamped.push(c);

  // Career profile.
  const career = obj(parseMaybe(b.career));
  const prof = obj(career.profile ?? career);
  const sets = [];
  const vals = [accountId];
  for (const [k, max] of Object.entries(CAREER_CAPS)) {
    const n = clampNum(prof[k], max, `career.${k}`, clamped, { int: k !== "topSpeed" });
    vals.push(n);
    sets.push(`${COLS[k]} = $${vals.length}`);
  }
  const unlocks = RIVAL_IDS.slice(0, rivalsBeaten).map((id) => `rival:${id}`);
  if (rivalsBeaten === RIVAL_IDS.length && rivalsBeaten > 0) unlocks.push("champion");

  // Quest counters, each clamped to the largest target for its metric.
  const qs = obj(parseMaybe(b.quests) ?? career.quests);
  const quests = {};
  for (const m of QUEST_METRICS) {
    const cap = Math.max(0, ...QUESTS.filter((x) => x.metric === m).map((x) => x.target));
    quests[m] = clampNum(qs[m], cap, `quests.${m}`, clamped, { int: false });
  }
  vals.push(rivalsBeaten, JSON.stringify(unlocks), JSON.stringify(quests));
  await q.query(
    `UPDATE careers SET ${sets.join(", ")}, rivals_beaten = $${vals.length - 2},
       unlocks = $${vals.length - 1}::jsonb, quests = $${vals.length}::jsonb, quests_synced_at = now(), updated_at = now()
     WHERE account_id = $1`,
    vals
  );
  // Quests already complete in the save were paid in the old client and that
  // KD came over (capped) with the garage: mark them paid so they never pay twice.
  for (const quest of QUESTS) {
    if (quests[quest.metric] < quest.target) continue;
    const done = await q.query("SELECT 1 FROM kd_ledger WHERE account_id = $1 AND reason = 'quest' AND ref = $2", [accountId, quest.id]);
    if (done.rows.length) continue;
    await q.query(
      `INSERT INTO kd_ledger(account_id, delta, balance_after, reason, ref)
       SELECT $1, 0, kd, 'quest', $2 FROM wallets WHERE account_id = $1`,
      [accountId, quest.id]
    );
  }

  // Settings.
  const { settings, dropped } = validateSettings(obj(parseMaybe(b.settings)));
  for (const k of dropped) clamped.push({ field: `settings.${k}`, dropped: true });
  await q.query("UPDATE settings SET data = $2::jsonb, updated_at = now() WHERE account_id = $1", [accountId, JSON.stringify(settings)]);

  const legacy = b.legacyPid !== undefined ? await claimLegacyPid(q, accountId, b.legacyPid) : null;

  await q.query("UPDATE accounts SET imported_save_at = now() WHERE id = $1", [accountId]);
  return {
    garage: await getGarage(q, accountId),
    career: await getCareer(q, accountId),
    settings: { ...DEFAULT_SETTINGS, ...settings },
    clamped,
    legacy,
  };
}

export function register(router, ctx) {
  const { db, catalogue, now } = ctx;
  router.post("/v1/import/save", auth(db), limit("import-save", 5, 60 * 60_000), (req) =>
    db.tx((q) => importSave(q, req.account.id, req.body, { catalogue, now }))
  );
}
