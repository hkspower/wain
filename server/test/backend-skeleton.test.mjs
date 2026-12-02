import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb, migrate } from "../backend/db.mjs";
import { loadCatalogue } from "../backend/catalogue.mjs";
import { createRouter, handler, auth, newToken, hashToken, newPublicId, httpError } from "../backend/http.mjs";

test("pglite boots and 001_init applies once", async () => {
  const db = await openDb({ pglite: true });
  try {
    const first = await migrate(db);
    assert.equal(first[0], "001_init");
    assert.deepEqual(first, [...first].sort());
    assert.deepEqual(await migrate(db), []);
    const { rows } = await db.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1"
    );
    const names = rows.map((r) => r.table_name);
    for (const t of ["accounts", "auth_tokens", "wallets", "kd_ledger", "garage_cars", "car_parts", "races", "leaderboard", "crews", "referral_codes"])
      assert.ok(names.includes(t), t);
    const a = await db.query("INSERT INTO accounts(public_id) VALUES ($1) RETURNING id", [newPublicId()]);
    await assert.rejects(db.query("INSERT INTO wallets(account_id, kd) VALUES ($1, -1)", [a.rows[0].id]));
    await assert.rejects(db.tx(async (q) => {
      await q.query("INSERT INTO wallets(account_id, kd) VALUES ($1, 5)", [a.rows[0].id]);
      throw new Error("roll back");
    }));
    assert.equal((await db.query("SELECT count(*)::int AS n FROM wallets")).rows[0].n, 0);
  } finally {
    await db.close();
  }
});

test("catalogue reads prices from mods.ts", () => {
  const c = loadCatalogue();
  assert.ok(c.cars.size >= 10 && c.parts.size >= 50);
  assert.equal(c.parts.get("turbo").price, 900);
  assert.equal(c.cars.get("zeta-300-gtr").price, 240000);
  assert.ok(c.cars.get("zeta-300-gtr").factoryBuild.includes("twin-turbo"));
  assert.equal(c.resaleCarFrac, 0.62);
  assert.ok(c.exclusive.has("engine"));
});

test("router + bearer auth + errors", async () => {
  const db = await openDb({ pglite: true });
  await migrate(db);
  const tok = newToken();
  const { rows } = await db.query("INSERT INTO accounts(public_id) VALUES ($1) RETURNING id, public_id", [newPublicId()]);
  await db.query("INSERT INTO auth_tokens(token_hash, account_id) VALUES ($1, $2)", [hashToken(tok), rows[0].id]);
  const r = createRouter();
  r.get("/v1/me", auth(db), (req) => ({ id: req.account.public_id }));
  r.post("/v1/boom", () => { throw httpError(409, "conflict", "nope"); });
  const h = handler({ router: r, origins: new Set(["http://ok.test"]) });
  const srv = http.createServer(async (req, res) => { if (!(await h(req, res))) { res.writeHead(404); res.end(); } });
  await new Promise((ok) => srv.listen(0, ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal((await fetch(`${base}/v1/me`)).status, 401);
    const me = await fetch(`${base}/v1/me`, { headers: { authorization: `Bearer ${tok}`, origin: "http://ok.test" } });
    assert.equal(me.status, 200);
    assert.equal(me.headers.get("access-control-allow-origin"), "http://ok.test");
    assert.deepEqual(await me.json(), { id: rows[0].public_id });
    const bad = await fetch(`${base}/v1/me`, { headers: { origin: "http://evil.test" } });
    assert.equal(bad.headers.get("access-control-allow-origin"), null);
    const b = await fetch(`${base}/v1/boom`, { method: "POST" });
    assert.equal(b.status, 409);
    assert.equal((await b.json()).error, "conflict");
    assert.equal((await fetch(`${base}/v1/nope`)).status, 404);
  } finally {
    srv.close();
    await db.close();
  }
});

test("forwardedClientIp trusts only the proxy-appended X-Forwarded-For entry", async () => {
  const { forwardedClientIp } = await import("../backend/http.mjs");
  const req = (xff) => ({ headers: xff === undefined ? {} : { "x-forwarded-for": xff }, socket: { remoteAddress: "10.0.0.2" } });
  assert.equal(forwardedClientIp(req("1.1.1.1, 203.0.113.9"), undefined), "10.0.0.2"); // no proxy configured
  assert.equal(forwardedClientIp(req("1.1.1.1, 203.0.113.9"), "1"), "203.0.113.9"); // spoofed left entry ignored
  assert.equal(forwardedClientIp(req("1.1.1.1, 203.0.113.9, 10.0.0.7"), "2"), "203.0.113.9");
  assert.equal(forwardedClientIp(req(undefined), "1"), "10.0.0.2");
  assert.equal(forwardedClientIp(req("not-an-ip"), "1"), "10.0.0.2");
});
