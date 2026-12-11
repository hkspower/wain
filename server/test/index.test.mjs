import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { openDb, migrate } from "../backend/db.mjs";
import { loadCatalogue } from "../backend/catalogue.mjs";
import { dryRunMailer } from "../backend/accounts.mjs";
import { createBackend } from "../backend/index.mjs";
import { resetRateLimits } from "../backend/http.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

async function serve() {
  const db = await openDb({ pglite: true });
  await migrate(db);
  const be = createBackend({ db, catalogue: loadCatalogue(), mailer: dryRunMailer(), origins: new Set(["http://ok.test"]) });
  const srv = http.createServer(async (req, res) => {
    if (await be.handle(req, res)) return;
    res.writeHead(418); res.end("hub");
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  return { db, srv, base: `http://127.0.0.1:${srv.address().port}` };
}

test("backend mounts under /api and leaves hub paths alone", async () => {
  resetRateLimits();
  const { db, srv, base } = await serve();
  try {
    assert.equal((await fetch(`${base}/api/v1/status`)).status, 418);
    assert.equal((await fetch(`${base}/api/v1/lap`, { method: "POST" })).status, 418);
    assert.equal((await fetch(`${base}/v1/garage`)).status, 418);
    assert.equal((await fetch(`${base}/api/v1/garage`)).status, 401);
    const g = await fetch(`${base}/api/v1/auth/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(g.status, 201);
    const { token } = await g.json();
    const H = { authorization: `Bearer ${token}`, "content-type": "application/json" };
    const gar = await (await fetch(`${base}/api/v1/garage`, { headers: H })).json();
    assert.ok(gar.cars.includes("wain-special"));
    // A new account starts as a new local save does: in the Black Demon,
    // delivered built, with the free Wain Special beside it.
    assert.equal(gar.car, "black-demon");
    assert.deepEqual([...gar.cars].sort(), ["black-demon", "wain-special"]);
    assert.equal(gar.builds["black-demon"].equipped.aspiration, "twin-turbo");
    assert.equal(gar.builds["wain-special"].equipped.aspiration, undefined);
    const pre = await fetch(`${base}/api/v1/garage`, { method: "OPTIONS", headers: { origin: "http://ok.test" } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), "http://ok.test");
    const imp = await fetch(`${base}/api/v1/import/save`, {
      method: "POST", headers: H,
      body: JSON.stringify({ garage: { kd: 999999, cars: ["wain-special"], car: "wain-special", builds: {} }, rivalsBeaten: 99,
        career: { xp: 1e9, races: 3 }, settings: { speedUnit: "mph", bogus: 1 }, quests: { metDrivers: 1e6 } }),
    });
    assert.equal(imp.status, 200, await imp.clone().text());
    const out = await imp.json();
    assert.ok(out.garage.kd <= 25000);
    assert.ok(out.career.profile ? out.career.profile.xp <= 200000 : true);
    assert.equal(out.settings.speedUnit, "mph");
    assert.ok(out.clamped.some((c) => c.field === "career.xp"));
    const again = await fetch(`${base}/api/v1/import/save`, { method: "POST", headers: H, body: "{}" });
    assert.equal(again.status, 409);
    assert.ok(out.garage.kd <= 5000);

    // The import window closes an hour after the account is created.
    const g2 = await (await fetch(`${base}/api/v1/auth/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json();
    await db.query("UPDATE accounts SET created_at = now() - interval '2 hours' WHERE public_id = $1", [g2.account.id]);
    const late = await fetch(`${base}/api/v1/import/save`, {
      method: "POST", headers: { authorization: `Bearer ${g2.token}`, "content-type": "application/json" }, body: JSON.stringify({ garage: { kd: 100 } }),
    });
    assert.equal(late.status, 409);
  } finally {
    srv.close();
    await db.close();
  }
});

test("hub-server boots with BACKEND_PGLITE and serves both APIs", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "grn-hub-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, [join(HERE, "..", "hub-server.mjs")], {
    cwd: join(HERE, "..", ".."),
    env: { ...process.env, HUB_PORT: String(port), PORT: "", BACKEND_PGLITE: "1", DATABASE_URL: "",
      HUB_LEDGER: join(tmp, "ledger.json"), HUB_PART_PROPOSALS: join(tmp, "proposals.json"),
      HUB_ADMINS: join(tmp, "admins.json"), HUB_ADMIN_AUDIT: join(tmp, "audit.json") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  try {
    const base = `http://127.0.0.1:${port}`;
    let ok = false;
    for (let i = 0; i < 100 && !ok; i++) {
      await new Promise((r) => setTimeout(r, 100));
      ok = await fetch(`${base}/api/v1/status`).then((r) => r.ok, () => false);
    }
    assert.ok(ok, log);
    const g = await fetch(`${base}/api/v1/auth/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(g.status, 201, log);
  } finally {
    child.kill("SIGTERM");
    await new Promise((r) => child.on("exit", r));
    rmSync(tmp, { recursive: true, force: true });
  }
});
