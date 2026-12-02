import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb, migrate } from "../backend/db.mjs";
import { loadCatalogue } from "../backend/catalogue.mjs";
import { createRouter, handler, newToken, hashToken, newPublicId, resetRateLimits } from "../backend/http.mjs";
import { grantCar } from "../backend/garage.mjs";
import { register, RIVAL_IDS, WAGERS, QUESTS, rivalPayout, syncQuests } from "../backend/career.mjs";

const cat = loadCatalogue();
let db, srv, base;
let n = 0;
const rid = () => `race-${Date.now()}-${++n}`;

before(async () => {
  db = await openDb({ pglite: true });
  await migrate(db);
  const r = createRouter();
  register(r, { db, catalogue: cat, now: () => new Date() });
  const h = handler({ router: r, origins: new Set(), log: { warn() {} } });
  srv = http.createServer(async (req, res) => { if (!(await h(req, res))) { res.writeHead(404); res.end(); } });
  await new Promise((ok) => srv.listen(0, ok));
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(async () => { srv.close(); await db.close(); });

async function guest({ kd = 10, rivals = 0 } = {}) {
  resetRateLimits();
  const tok = newToken();
  const id = await db.tx(async (q) => {
    const { rows } = await q.query("INSERT INTO accounts(public_id) VALUES ($1) RETURNING id", [newPublicId()]);
    const id = rows[0].id;
    await q.query("INSERT INTO auth_tokens(token_hash, account_id) VALUES ($1, $2)", [hashToken(tok), id]);
    await q.query("INSERT INTO wallets(account_id, kd) VALUES ($1, $2)", [id, kd]);
    await q.query("INSERT INTO garage(account_id) VALUES ($1)", [id]);
    await q.query("INSERT INTO careers(account_id, rivals_beaten) VALUES ($1, $2)", [id, rivals]);
    await grantCar(q, id, "wain-special", cat);
    return id;
  });
  const call = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { id, call };
}
const win = (extra = {}) => ({ clientRaceId: rid(), mode: "rival", track: "gulf-road", car: "wain-special", won: true, timeMs: 60000, topSpeed: 250, rival: RIVAL_IDS[0], ...extra });

test("game tables parsed from src/game", () => {
  assert.equal(RIVAL_IDS[0], "abu-shanab");
  assert.ok(RIVAL_IDS.length >= 8);
  assert.ok(WAGERS.includes(250));
  assert.equal(QUESTS.find((q) => q.id === "salam").reward, 150);
});

test("new career is empty; auth required", async () => {
  const { call } = await guest();
  const c = await call("GET", "/v1/career");
  assert.equal(c.status, 200);
  assert.equal(c.body.rivalsBeaten, 0);
  assert.equal(c.body.profile.xp, 0);
  assert.deepEqual(c.body.unlocks, []);
  assert.equal((await fetch(base + "/v1/career")).status, 401);
});

test("beating the next rival pays 400 + i*300 + wager, once, and advances the career", async () => {
  const { id, call } = await guest({ kd: 1000 });
  const body = win({ wager: 250, payout: 999999, kd: 999999 });
  const r = await call("POST", "/v1/races", body);
  assert.equal(r.status, 201);
  assert.equal(r.body.race.payout, rivalPayout(0, 250));
  assert.equal(r.body.kd, 1000 + 650);
  assert.equal(r.body.career.rivalsBeaten, 1);
  assert.equal(r.body.career.profile.wins, 1);
  assert.ok(r.body.career.profile.xp > 0);
  assert.deepEqual(r.body.career.unlocks, ["rival:abu-shanab"]);
  const again = await call("POST", "/v1/races", body);
  assert.equal(again.status, 200);
  assert.equal(again.body.replayed, true);
  assert.equal(again.body.kd, 1650);
  // Same rival again is out of order: stored, not paid.
  const dup = await call("POST", "/v1/races", win());
  assert.equal(dup.body.race.flagged, "rival_order");
  assert.equal(dup.body.kd, 1650);
  // Second rival pays 700.
  const two = await call("POST", "/v1/races", win({ rival: RIVAL_IDS[1] }));
  assert.equal(two.body.race.payout, 700);
  assert.equal(two.body.career.rivalsBeaten, 2);
  const l = await db.query("SELECT reason, delta FROM kd_ledger WHERE account_id = $1 ORDER BY id", [id]);
  assert.deepEqual(l.rows, [{ reason: "race_payout", delta: 650 }, { reason: "race_payout", delta: 700 }]);
});

test("losing debits the wager and resets the streak", async () => {
  const { call } = await guest({ kd: 600 });
  const r = await call("POST", "/v1/races", win({ won: false, wager: 500 }));
  assert.equal(r.body.race.payout, -500);
  assert.equal(r.body.kd, 100);
  assert.equal(r.body.career.profile.losses, 1);
  assert.equal(r.body.career.rivalsBeaten, 0);
});

test("sanity limits: speed, time, wager tiers, ceiling, balance, ownership, validation", async () => {
  const { call } = await guest({ kd: 100000 });
  assert.equal((await call("POST", "/v1/races", win({ topSpeed: 900 }))).body.race.flagged, "top_speed");
  assert.equal((await call("POST", "/v1/races", win({ timeMs: 3000 }))).body.race.flagged, "time");
  assert.equal((await call("POST", "/v1/races", win({ wager: 5000 }))).body.race.flagged, "wager_ceiling");
  const flagged = await call("GET", "/v1/career");
  assert.equal(flagged.body.rivalsBeaten, 0);
  assert.equal(flagged.body.profile.races, 0);
  assert.equal((await call("POST", "/v1/races", win({ wager: 777 }))).status, 400);
  assert.equal((await call("POST", "/v1/races", win({ rival: "nobody" }))).status, 404);
  assert.equal((await call("POST", "/v1/races", win({ car: "no-such-car" }))).status, 409);
  assert.equal((await call("POST", "/v1/races", win({ mode: "hax" }))).status, 400);
  assert.equal((await call("POST", "/v1/races", win({ clientRaceId: "x'; drop" }))).status, 400);
  const poor = await guest({ kd: 10 });
  assert.equal((await poor.call("POST", "/v1/races", win({ wager: 250 }))).body.race.flagged, "wager_balance");
  const g = await call("GET", "/v1/career");
  assert.equal(g.status, 200);
});

test("non-rival races earn xp, no KD", async () => {
  const { call } = await guest();
  const r = await call("POST", "/v1/races", { clientRaceId: rid(), mode: "sprint", track: "gulf-road", car: "wain-special", won: true, timeMs: 40000, bestLapMs: 39000 });
  assert.equal(r.body.race.payout, 0);
  assert.equal(r.body.kd, 10);
  assert.equal(r.body.career.profile.bestLapMs, 39000);
});

test("history pages newest first", async () => {
  const { call } = await guest();
  for (let i = 0; i < 5; i++) await call("POST", "/v1/races", { clientRaceId: rid(), mode: "free", track: "gulf-road", car: "wain-special", won: false });
  const p1 = await call("GET", "/v1/races?limit=3");
  assert.equal(p1.body.races.length, 3);
  assert.ok(p1.body.next);
  const p2 = await call("GET", `/v1/races?limit=3&before=${p1.body.next}`);
  assert.equal(p2.body.races.length, 2);
  assert.equal(p2.body.next, undefined);
  assert.ok(p1.body.races[0].id > p2.body.races[0].id);
  assert.equal((await call("GET", "/v1/races?limit=999")).status, 400);
});

test("quests merge monotonically with growth caps and pay rewards once", async () => {
  const { id, call } = await guest();
  const r = await call("PUT", "/v1/career/quests", { metDrivers: 9999, duelWins: 3, togetherM: 1e9 });
  assert.equal(r.status, 200);
  assert.equal(r.body.quests.metDrivers, 50);
  assert.equal(r.body.quests.togetherM, 500);
  assert.ok(r.body.capped.includes("metDrivers"));
  const ids = r.body.paid.map((p) => p.id).sort();
  assert.deepEqual(ids, ["answered", "salam"]);
  const lower = await call("PUT", "/v1/career/quests", { metDrivers: 1 });
  assert.equal(lower.body.quests.metDrivers, 50);
  assert.deepEqual(lower.body.paid, []);
  const k = await db.query("SELECT kd FROM wallets WHERE account_id = $1", [id]);
  assert.equal(k.rows[0].kd, 10 + 150 + 500);
  assert.equal((await call("PUT", "/v1/career/quests", { metDrivers: -1 })).status, 400);
  // Rate-capped growth scales with time since last sync.
  const later = await db.tx((q) => syncQuests(q, id, { towSeconds: 1000 }, new Date(Date.now() + 100_000)));
  assert.ok(later.quests.towSeconds <= 112 && later.quests.towSeconds >= 100);
});
