import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb, migrate } from "../backend/db.mjs";
import { loadCatalogue } from "../backend/catalogue.mjs";
import { createRouter, handler, newToken, hashToken, newPublicId, resetRateLimits } from "../backend/http.mjs";
import { register, grantCar, importGarage, getGarage, IMPORT_KD_CAP } from "../backend/garage.mjs";

const cat = loadCatalogue();
let db, srv, base;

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

/** Stand-in for accounts.mjs guest bootstrap. */
async function guest({ kd = cat.startingKd, rivals = 0 } = {}) {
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
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${tok}`, "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { id, call };
}

const cheapCar = [...cat.cars.values()].filter((c) => c.price > 0 && !c.lockedRivals && !c.lockedCar).sort((a, b) => a.price - b.price)[0];
const turbo = cat.parts.get("turbo");

test("new guest garage matches the client shape", async () => {
  const { call } = await guest();
  const g = await call("GET", "/v1/garage");
  assert.equal(g.status, 200);
  assert.equal(g.body.kd, cat.startingKd);
  assert.deepEqual(g.body.cars, ["wain-special"]);
  assert.equal(g.body.car, "wain-special");
  assert.deepEqual(g.body.builds["wain-special"].equipped, { paint: "paint-white", glow: "glow-none", intake: "intake-basic", diff: "diff-open", wing: "wing-stock", wingskin: "wingskin-twill" });
  assert.equal((await fetch(base + "/v1/garage")).status, 401);
});

test("buy-part debits the catalogue price, equips, refuses duplicates and overdraft", async () => {
  const { id, call } = await guest({ kd: 1000 });
  const poor = await guest({ kd: 5 });
  assert.equal((await poor.call("POST", "/v1/garage/buy-part", { car: "wain-special", part: "turbo" })).body.error, "insufficient_kd");
  const r = await call("POST", "/v1/garage/buy-part", { car: "wain-special", part: "turbo", price: 1, kd: 999999 });
  assert.equal(r.status, 200);
  assert.equal(r.body.garage.kd, 1000 - turbo.price);
  assert.ok(r.body.garage.builds["wain-special"].owned.includes("turbo"));
  const dup = await call("POST", "/v1/garage/buy-part", { car: "wain-special", part: "turbo" });
  assert.equal(dup.status, 409);
  const l = await db.query("SELECT delta, reason FROM kd_ledger WHERE account_id = $1", [id]);
  assert.deepEqual(l.rows, [{ delta: -turbo.price, reason: "buy_part" }]);
  assert.equal((await call("POST", "/v1/garage/buy-part", { car: "wain-special", part: "no-such" })).status, 404);
  assert.equal((await call("POST", "/v1/garage/buy-part", { car: "Bad Id!", part: "turbo" })).status, 400);
  assert.equal((await call("POST", "/v1/garage/buy-part", { car: cheapCar.id, part: "turbo" })).status, 409);
});

test("buy-car, select, sell, last car, locks", async () => {
  const { call } = await guest({ kd: cheapCar.price + 5000 });
  const b = await call("POST", "/v1/garage/buy-car", { car: cheapCar.id });
  assert.equal(b.status, 200);
  assert.equal(b.body.garage.kd, 5000);
  assert.equal((await call("POST", "/v1/garage/buy-car", { car: cheapCar.id })).status, 409);
  const s = await call("POST", "/v1/garage/select", { car: cheapCar.id });
  assert.equal(s.body.garage.car, cheapCar.id);
  await call("POST", "/v1/garage/buy-part", { car: cheapCar.id, part: "turbo" });
  const sold = await call("POST", "/v1/garage/sell-car", { car: cheapCar.id });
  const expect = Math.round(cheapCar.price * cat.resaleCarFrac) + Math.round(turbo.price * cat.resalePartFrac);
  assert.equal(sold.body.paid, expect);
  assert.equal(sold.body.garage.car, "wain-special");
  assert.equal(sold.body.garage.kd, 5000 - turbo.price + expect);
  assert.equal((await call("POST", "/v1/garage/sell-car", { car: "wain-special" })).status, 409);

  const locked = [...cat.cars.values()].find((c) => c.lockedRivals > 0);
  if (locked) {
    const rich = await guest({ kd: 10_000_000 });
    const r = await rich.call("POST", "/v1/garage/buy-car", { car: locked.id });
    assert.equal(r.body.error, "locked");
  }
});

test("factory build is granted at 0 KD and resells for nothing", async () => {
  const gtr = cat.cars.get("zeta-300-gtr");
  const q = { query: (t, p) => db.query(t, p) };
  const { id, call } = await guest({ kd: gtr.price, rivals: 999 });
  if (gtr.lockedCar) await db.tx((t) => grantCar(t, id, gtr.lockedCar, cat));
  const b = await call("POST", "/v1/garage/buy-car", { car: gtr.id });
  assert.equal(b.status, 200, JSON.stringify(b.body));
  assert.ok(b.body.garage.builds[gtr.id].owned.includes("twin-turbo"));
  const sold = await call("POST", "/v1/garage/sell-car", { car: gtr.id });
  assert.equal(sold.body.paid, Math.round(gtr.price * cat.resaleCarFrac));
  void q;
});

test("equip / unequip", async () => {
  const { call } = await guest({ kd: 100000 });
  const exhaust = [...cat.parts.values()].filter((p) => p.cat === "exhaust" && p.price > 0).slice(0, 2);
  assert.equal(exhaust.length, 2);
  await call("POST", "/v1/garage/buy-part", { car: "wain-special", part: exhaust[0].id });
  await call("POST", "/v1/garage/buy-part", { car: "wain-special", part: exhaust[1].id });
  let g = await call("GET", "/v1/garage");
  assert.equal(g.body.builds["wain-special"].equipped.exhaust, exhaust[0].id);
  g = await call("POST", "/v1/garage/equip", { car: "wain-special", part: exhaust[1].id });
  assert.equal(g.body.garage.builds["wain-special"].equipped.exhaust, exhaust[1].id);
  assert.equal((await call("POST", "/v1/garage/equip", { car: "wain-special", part: "turbo" })).status, 409);
  g = await call("POST", "/v1/garage/unequip", { car: "wain-special", slot: "exhaust" });
  assert.equal(g.body.garage.builds["wain-special"].equipped.exhaust, undefined);
  g = await call("POST", "/v1/garage/unequip", { car: "wain-special", slot: "paint" });
  assert.equal(g.body.garage.builds["wain-special"].equipped.paint, "paint-white");
});

test("idempotency key: retry charges once, reuse for another item is refused", async () => {
  const { id, call } = await guest({ kd: 5000 });
  const h = { "idempotency-key": "buy-turbo-0001" };
  const a = await call("POST", "/v1/garage/buy-part", { car: "wain-special", part: "turbo" }, h);
  const b = await call("POST", "/v1/garage/buy-part", { car: "wain-special", part: "turbo" }, h);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(b.body.replayed, true);
  assert.equal(b.body.garage.kd, 5000 - turbo.price);
  const c = await call("POST", "/v1/garage/buy-part", { car: "wain-special", part: "nitrous" }, h);
  assert.equal(c.status, 409);
  assert.equal((await call("POST", "/v1/garage/buy-part", { car: "wain-special", part: "turbo" }, { "idempotency-key": "x" })).status, 400);
  const n = await db.query("SELECT count(*)::int AS n FROM kd_ledger WHERE account_id = $1", [id]);
  assert.equal(n.rows[0].n, 1);
});

test("fuel and tint are clamped", async () => {
  const { call } = await guest();
  const tank = cat.cars.get("wain-special").tankLitres;
  const r = await call("PUT", "/v1/garage/cars/wain-special", { fuel: 9999, tint: 40 });
  assert.equal(r.body.garage.builds["wain-special"].fuel, tank);
  assert.equal(r.body.garage.builds["wain-special"].tint, 40);
  assert.equal((await call("PUT", "/v1/garage/cars/wain-special", { tint: 101 })).status, 400);
});

test("importGarage clamps a self-reported browser save", async () => {
  const { id, call } = await guest();
  const pricey = [...cat.cars.values()].filter((c) => !c.lockedRivals && !c.lockedCar && c.price > 0).sort((a, b) => b.price - a.price);
  const save = {
    kd: 9_999_999,
    car: pricey[0].id,
    cars: ["wain-special", "made-up-car", ...pricey.map((c) => c.id)],
    builds: {
      "wain-special": { owned: ["turbo", "fake-part"], equipped: { paint: "turbo", engine: "fake" }, fuel: -5, tint: 300 },
    },
  };
  const { clamped } = await db.tx((q) => importGarage(q, id, save, { catalogue: cat, rivalsBeaten: 0 }));
  const g = await getGarage(db, id);
  assert.equal(g.kd, IMPORT_KD_CAP);
  assert.ok(g.cars.includes("wain-special"));
  assert.ok(!g.cars.includes("made-up-car"));
  const value = g.cars.reduce((s, c) => s + (c === "wain-special" ? 0 : cat.cars.get(c).price), 0);
  assert.ok(value <= 150000);
  const b = g.builds["wain-special"];
  assert.ok(b.owned.includes("turbo") && !b.owned.includes("fake-part"));
  assert.equal(b.equipped.paint, "paint-white");
  assert.equal(b.tint, 100);
  assert.equal(b.fuel, cat.cars.get("wain-special").tankLitres * 0.1);
  const paid = await db.query("SELECT max(paid_kd)::int AS m FROM car_parts WHERE account_id = $1", [id]);
  assert.equal(paid.rows[0].m, 0);
  assert.ok(clamped.some((c) => c.field === "kd"));
  assert.ok(clamped.some((c) => c.dropped === "made-up-car"));
  await assert.rejects(db.tx((q) => importGarage(q, id, save, { catalogue: cat })), /already/);
  // Imported cars resell for nothing: the allowance never becomes KD.
  const imported = g.cars.find((c) => c !== "wain-special");
  assert.ok(imported);
  const sold = await call("POST", "/v1/garage/sell-car", { car: imported });
  assert.equal(sold.status, 200);
  assert.equal(sold.body.paid, 0);
  assert.equal(sold.body.garage.kd, IMPORT_KD_CAP);
});

test("importGarage accepts the legacy top-level owned shape", async () => {
  const { id } = await guest();
  await db.tx((q) => importGarage(q, id, { kd: 50, owned: ["turbo"], equipped: {} }, { catalogue: cat }));
  const g = await getGarage(db, id);
  assert.equal(g.kd, 50);
  assert.ok(g.builds["wain-special"].owned.includes("turbo"));
});
