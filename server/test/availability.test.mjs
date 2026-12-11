import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, migrate } from "../backend/db.mjs";
import { loadCatalogue } from "../backend/catalogue.mjs";
import { createRouter, handler, newToken, hashToken, newPublicId, resetRateLimits } from "../backend/http.mjs";
import { register, grantCar } from "../backend/garage.mjs";
import { availability, ALWAYS_ON } from "../car-availability.mjs";

const cat = loadCatalogue();
const dir = mkdtempSync(join(tmpdir(), "grn-avail-"));
const file = join(dir, "disabled-cars.json");
let db, srv, base;

before(async () => {
  availability.configure({ file });
  db = await openDb({ pglite: true });
  await migrate(db);
  const r = createRouter();
  register(r, { db, catalogue: cat, now: () => new Date() });
  const h = handler({ router: r, origins: new Set(), log: { warn() {} } });
  srv = http.createServer(async (req, res) => { if (!(await h(req, res))) { res.writeHead(404); res.end(); } });
  await new Promise((ok) => srv.listen(0, ok));
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(async () => { availability.configure({ file }); srv.close(); await db.close(); });

test("the store switches cars off and on, saves, and keeps the cars every account starts with", () => {
  assert.equal(availability.isDisabled("deera-sedan"), false);
  assert.equal(availability.set("deera-sedan", false), true);
  assert.equal(availability.isDisabled("deera-sedan"), true);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).disabled, ["deera-sedan"]);
  // A fresh process reads it back.
  availability.configure({ file });
  assert.deepEqual(availability.list(), ["deera-sedan"]);
  for (const id of ALWAYS_ON) assert.equal(availability.set(id, false), false, `${id} must stay on sale`);
  assert.equal(availability.set("deera-sedan", true), true);
  assert.deepEqual(availability.list(), []);
  assert.ok(existsSync(file));
});

test("a car switched off cannot be bought, and can again once it is switched on", async () => {
  resetRateLimits();
  const car = [...cat.cars.values()].filter((c) => c.price > 0 && !c.lockedRivals && !c.lockedCar && !ALWAYS_ON.has(c.id)).sort((a, b) => a.price - b.price)[0];
  const tok = newToken();
  await db.tx(async (q) => {
    const { rows } = await q.query("INSERT INTO accounts(public_id) VALUES ($1) RETURNING id", [newPublicId()]);
    const id = rows[0].id;
    await q.query("INSERT INTO auth_tokens(token_hash, account_id) VALUES ($1, $2)", [hashToken(tok), id]);
    await q.query("INSERT INTO wallets(account_id, kd) VALUES ($1, $2)", [id, car.price + 1000]);
    await q.query("INSERT INTO garage(account_id) VALUES ($1)", [id]);
    await q.query("INSERT INTO careers(account_id, rivals_beaten) VALUES ($1, 0)", [id]);
    await grantCar(q, id, "wain-special", cat);
  });
  const buy = () => fetch(`${base}/v1/garage/buy-car`, {
    method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: JSON.stringify({ car: car.id }),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
  availability.set(car.id, false);
  const refused = await buy();
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, "unavailable");
  availability.set(car.id, true);
  assert.equal((await buy()).status, 200);
});
