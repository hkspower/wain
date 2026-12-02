import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, migrate } from "../backend/db.mjs";
import { loadCatalogue } from "../backend/catalogue.mjs";
import { createRouter, handler, newToken, hashToken, newPublicId, resetRateLimits } from "../backend/http.mjs";
import { register, submitTime, recordBattleWin, importLedger, claimLegacyPid, validateSettings, DEFAULT_SETTINGS, REFERRAL_KD, REFERRAL_HOST_DAILY_CAP } from "../backend/social.mjs";

const cat = loadCatalogue();
let db, srv, base;
const quiet = { warn() {}, log() {} };

before(async () => {
  db = await openDb({ pglite: true });
  await migrate(db);
  const r = createRouter();
  register(r, { db, catalogue: cat, now: () => new Date() });
  const h = handler({ router: r, origins: new Set(), log: quiet });
  srv = http.createServer(async (req, res) => { if (!(await h(req, res))) { res.writeHead(404); res.end(); } });
  await new Promise((ok) => srv.listen(0, ok));
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(async () => { srv.close(); await db.close(); });

let n = 0;
async function guest(name = `P${++n}`) {
  resetRateLimits();
  const tok = newToken();
  const id = await db.tx(async (q) => {
    const { rows } = await q.query("INSERT INTO accounts(public_id, display_name) VALUES ($1,$2) RETURNING id", [newPublicId(), name]);
    const id = rows[0].id;
    await q.query("INSERT INTO auth_tokens(token_hash, account_id) VALUES ($1,$2)", [hashToken(tok), id]);
    await q.query("INSERT INTO wallets(account_id, kd) VALUES ($1, 10)", [id]);
    await q.query("INSERT INTO garage_cars(account_id, car_id) VALUES ($1, 'wain-special')", [id]);
    await q.query("INSERT INTO settings(account_id) VALUES ($1)", [id]);
    return id;
  });
  const call = async (method, path, body, auth = true) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(auth ? { authorization: `Bearer ${tok}` } : {}), "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { id, name, call };
}

let rn = 0;
/** A recorded race row (what POST /v1/races would have stored); returns its clientRaceId. */
async function race(p, { track = "corniche", car = "wain-special", bestLapMs = 20_000, flagged = null, at = new Date() } = {}) {
  const id = `race-${++rn}-xxxx`;
  await db.query(
    `INSERT INTO races(account_id, client_race_id, mode, track, car_id, won, best_lap_ms, flagged, created_at)
     VALUES ($1,$2,'sprint',$3,$4,true,$5,$6,$7)`,
    [p.id, id, track, car, bestLapMs, flagged, at]
  );
  return id;
}

test("lap submissions keep only plausible personal bests and rank them", async () => {
  const a = await guest("Ace");
  const b = await guest("Bee");
  const lap = async (p, body, auth) => p.call("POST", "/v1/leaderboards/laps", { raceId: await race(p, { car: body.car === "nope" ? "wain-special" : body.car }), ...body }, auth);
  let r = await lap(a, { track: "corniche", mode: "sprint", car: "wain-special", lapMs: 65000 });
  assert.equal(r.status, 200);
  assert.equal(r.body.newBest, true);
  r = await lap(a, { track: "corniche", mode: "sprint", car: "wain-special", lapMs: 70000 });
  assert.equal(r.body.newBest, false);
  assert.equal(r.body.best, 65000);
  // too fast, unowned car, unknown car
  assert.equal((await lap(a, { track: "corniche", mode: "sprint", car: "wain-special", lapMs: 500 })).status, 400);
  const other = [...cat.cars.keys()].find((c) => c !== "wain-special");
  assert.equal((await lap(a, { track: "corniche", mode: "sprint", car: other, lapMs: 60000 })).status, 400);
  assert.equal((await lap(a, { track: "corniche", mode: "sprint", car: "nope", lapMs: 60000 })).status, 400);
  assert.equal((await lap(a, { track: "corniche", mode: "sprint", car: "wain-special", lapMs: 60000 }, false)).status, 401);
  await lap(b, { track: "corniche", mode: "sprint", car: "wain-special", lapMs: 62000 });

  const pub = await a.call("GET", "/v1/leaderboards/corniche:sprint", undefined, false);
  assert.equal(pub.status, 200);
  assert.deepEqual(pub.body.entries.map((e) => [e.rank, e.name, e.timeMs]), [[1, "Bee", 62000], [2, "Ace", 65000]]);
  assert.equal(pub.body.me, undefined);
  const me = await a.call("GET", "/v1/leaderboards/corniche:sprint?around=me&limit=1");
  assert.equal(me.body.entries.length, 1);
  assert.equal(me.body.me.rank, 2);
  assert.equal((await a.call("GET", "/v1/leaderboards/BAD;board", undefined, false)).status, 400);

  // Laps must belong to a recent, unflagged race of this account on that track and car.
  const L = (body) => a.call("POST", "/v1/leaderboards/laps", { track: "corniche", mode: "sprint", car: "wain-special", lapMs: 61000, ...body });
  assert.equal((await L({})).status, 400); // no raceId
  assert.equal((await L({ raceId: "never-recorded" })).body.field, "raceId");
  assert.equal((await L({ raceId: await race(b) })).body.field, "raceId"); // someone else's race
  assert.equal((await L({ raceId: await race(a, { track: "other" }) })).body.field, "raceId");
  assert.equal((await L({ raceId: await race(a, { flagged: "time" }) })).body.field, "raceId");
  assert.equal((await L({ raceId: await race(a, { at: new Date(Date.now() - 2 * 3600_000) }) })).body.field, "raceId");
  assert.equal((await L({ raceId: await race(a, { bestLapMs: 63000 }) })).body.field, "lapMs"); // faster than the race itself
  // Per-distance floor: a 2 km sprint under 24 s is refused.
  assert.equal((await L({ raceId: await race(a), lapMs: 23000 })).status, 400);

  // An outlier far ahead of the board is held off the public ranks.
  const c = await guest("Cheat");
  const held = await lap(c, { track: "corniche", mode: "sprint", car: "wain-special", lapMs: 30000 });
  assert.equal(held.status, 200);
  assert.equal(held.body.held, true);
  const after = await a.call("GET", "/v1/leaderboards/corniche:sprint", undefined, false);
  assert.ok(!after.body.entries.some((e) => e.name === "Cheat"));
});

test("submitTime and battle wins are server-side helpers", async () => {
  const a = await guest("Racer");
  const out = await db.tx((q) => submitTime(q, { accountId: a.id, board: "gulf:race", timeMs: 90000, carId: "wain-special", catalogue: cat }));
  assert.equal(out.newBest, true);
  await db.tx((q) => recordBattleWin(q, a.id));
  const w = await db.tx((q) => recordBattleWin(q, a.id));
  assert.equal(w, 2);
  const b = await a.call("GET", "/v1/leaderboards/battle-wins?around=me");
  assert.equal(b.body.me.wins, 2);
  assert.equal(b.body.entries[0].name, "Racer");
});

test("settings: defaults, validation, clamping, unknown keys dropped", async () => {
  const a = await guest();
  let r = await a.call("GET", "/v1/settings");
  assert.deepEqual(r.body.settings, DEFAULT_SETTINGS);
  r = await a.call("PUT", "/v1/settings", { musicVolume: 7, quality: "high", frameCap: 144, sky: "mars", evil: 1, haptics: "yes" });
  assert.equal(r.status, 200);
  assert.equal(r.body.settings.musicVolume, 1);
  assert.equal(r.body.settings.quality, "high");
  assert.equal(r.body.settings.frameCap, 144);
  assert.equal(r.body.settings.sky, "kuwait");
  assert.equal(r.body.settings.evil, undefined);
  assert.deepEqual(r.body.dropped.sort(), ["evil", "haptics", "sky"]);
  r = await a.call("GET", "/v1/settings");
  assert.equal(r.body.settings.quality, "high");
  assert.deepEqual(validateSettings({ __proto__: { x: 1 }, largeHud: true }).settings, { largeHud: true });
});

test("crews: create, uniqueness, join, one crew per account, leave deletes empty crew", async () => {
  const a = await guest("Founder");
  const b = await guest("Mate");
  let r = await a.call("POST", "/v1/crews", { name: "Night Owls", tag: "owl!", logo: { shape: "hex", bg: "javascript:" } });
  assert.equal(r.status, 201);
  const id = r.body.crew.id;
  assert.match(id, /^t\d+$/);
  assert.equal(r.body.crew.tag, "OWL");
  assert.equal(r.body.crew.logo.bg, "#0d1b2a");
  assert.equal((await b.call("POST", "/v1/crews", { name: "night owls", tag: "ZZ" })).status, 409);
  assert.equal((await a.call("POST", "/v1/crews", { name: "Other", tag: "OTH" })).status, 409);
  r = await b.call("POST", `/v1/crews/${id}/join`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.crew.members.map((m) => m.name), ["Founder", "Mate"]);
  assert.equal((await b.call("GET", "/v1/crews/mine")).body.crew.id, id);
  assert.equal((await b.call("GET", `/v1/crews/${id}`, undefined, false)).body.crew.name, "Night Owls");
  assert.ok((await b.call("GET", "/v1/crews", undefined, false)).body.crews.some((c) => c.id === id));
  assert.equal((await a.call("POST", `/v1/crews/${id}/leave`)).status, 200);
  assert.equal((await b.call("POST", `/v1/crews/${id}/leave`)).status, 200);
  assert.equal((await b.call("GET", `/v1/crews/${id}`, undefined, false)).status, 404);
  assert.equal((await b.call("GET", "/v1/crews/mine")).body.crew, null);
});

test("referrals: code, redeem once, not own code, claim credits once", async () => {
  const host = await guest();
  const kid = await guest();
  const code = (await host.call("GET", "/v1/referrals")).body.code;
  assert.match(code, /^[A-Z0-9]{6}$/);
  assert.equal((await host.call("GET", "/v1/referrals")).body.code, code);
  assert.equal((await host.call("POST", "/v1/referrals/redeem", { code })).status, 409);
  assert.equal((await kid.call("POST", "/v1/referrals/redeem", { code: "ZZZZZZ" })).status, 404);
  // A fresh guest is not eligible (guests are free; that would mint KD).
  assert.equal((await kid.call("POST", "/v1/referrals/redeem", { code })).status, 403);
  await db.query("UPDATE accounts SET email_verified_at = now(), email = $2 WHERE id = $1", [kid.id, `kid${kid.id}@example.com`]);
  assert.equal((await kid.call("POST", "/v1/referrals/redeem", { code: code.toLowerCase() })).status, 200);
  assert.equal((await kid.call("POST", "/v1/referrals/redeem", { code })).status, 409);
  const st = (await kid.call("GET", "/v1/referrals")).body;
  assert.equal(st.usedCode, code);
  assert.equal(st.owed.length, 1);
  const h = (await host.call("GET", "/v1/referrals")).body;
  assert.equal(h.invited, 1);
  const tok = h.owed[0].token;
  assert.equal((await kid.call("POST", "/v1/referrals/claim", { token: tok })).status, 404);
  let c = await host.call("POST", "/v1/referrals/claim", { token: tok });
  assert.equal(c.body.kd, 10 + REFERRAL_KD);
  c = await host.call("POST", "/v1/referrals/claim", { token: tok });
  assert.equal(c.body.kd, 10 + REFERRAL_KD);
  assert.equal((await host.call("GET", "/v1/referrals")).body.owed.length, 0);
  const led = await db.query("SELECT count(*)::int AS n FROM kd_ledger WHERE account_id = $1 AND reason = 'referral'", [host.id]);
  assert.equal(led.rows[0].n, 1);
});

test("ledger import runs once and legacy pids can be claimed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ledger-"));
  const path = join(dir, "referrals.json");
  writeFileSync(path, JSON.stringify({
    referrals: {
      pidHost1: { code: "HOST01", usedCode: null, invited: ["pidKid1"], owed: [{ token: "invited:x1", kd: 10, why: "A friend" }], paid: ["joined:old"] },
      pidKid1: { code: "KIDK01", usedCode: "HOST01", invited: [], owed: [], paid: [] },
      bad: { code: "'; DROP TABLE accounts; --" },
    },
    teams: [
      { id: "t7", name: "Legacy Crew", tag: "LEG", logo: { shape: "circle" }, founder: "Old", members: ["Old", "Young"], pids: [["Old", "pidHost1"]] },
      { id: "t8", name: "", tag: "X" },
    ],
    nextTeamId: 9,
  }));
  const counts = await importLedger(db, path, quiet);
  assert.deepEqual(counts, { codes: 2, redemptions: 1, rewards: 1, paid: 1, crews: 1, members: 2 });
  assert.equal(await importLedger(db, path, quiet), null);
  assert.equal(await importLedger(db, join(dir, "missing.json"), quiet), null);

  const a = await guest("Old");
  const moved = await db.tx((q) => claimLegacyPid(q, a.id, "pidHost1"));
  assert.deepEqual(moved, { code: true, rewards: 2, crew: true });
  const st = (await a.call("GET", "/v1/referrals")).body;
  assert.equal(st.code, "HOST01");
  assert.equal(st.invited, 1);
  assert.deepEqual(st.owed.map((o) => o.token), ["invited:x1"]);
  assert.equal((await a.call("GET", "/v1/crews/mine")).body.crew.id, "t7");
  const late = await guest();
  const again = await db.tx((q) => claimLegacyPid(q, late.id, "pidHost1"));
  assert.deepEqual(again, { code: false, rewards: 0, crew: false });
  // new crews continue past the imported ids
  const b = await guest("Newbie");
  const r = await b.call("POST", "/v1/crews", { name: "Fresh", tag: "FRS" });
  assert.ok(Number(r.body.crew.id.slice(1)) >= 9);
});

test("referrals: host rewards are capped per day", async () => {
  const host = await guest();
  const code = (await host.call("GET", "/v1/referrals")).body.code;
  for (let i = 0; i < REFERRAL_HOST_DAILY_CAP + 2; i++) {
    const kid = await guest();
    await db.query("UPDATE accounts SET email_verified_at = now(), email = $2 WHERE id = $1", [kid.id, `cap${kid.id}@example.com`]);
    assert.equal((await kid.call("POST", "/v1/referrals/redeem", { code })).status, 200);
  }
  const h = (await host.call("GET", "/v1/referrals")).body;
  assert.equal(h.owed.length, REFERRAL_HOST_DAILY_CAP);
});
