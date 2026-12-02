import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb, migrate } from "../backend/db.mjs";
import { loadCatalogue } from "../backend/catalogue.mjs";
import { createRouter, handler, resetRateLimits } from "../backend/http.mjs";
import { register, dryRunMailer, createMailer } from "../backend/accounts.mjs";

let db, srv, base, mailer, clock;
const now = () => new Date(clock);

before(async () => {
  db = await openDb({ pglite: true });
  await migrate(db);
  mailer = dryRunMailer();
  clock = Date.now();
  const r = createRouter();
  register(r, { db, catalogue: loadCatalogue(), mailer, now });
  const h = handler({ router: r, origins: new Set(), log: { warn() {} } });
  srv = http.createServer(async (req, res) => { if (!(await h(req, res))) { res.writeHead(404); res.end(); } });
  await new Promise((ok) => srv.listen(0, ok));
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(async () => { srv.close(); await db.close(); });
beforeEach(() => { resetRateLimits(); mailer.outbox.length = 0; clock = Date.now(); });

async function call(method, path, body, token) {
  const headers = {};
  if (body) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
}
const guest = async (name) => (await call("POST", "/v1/auth/guest", name ? { name } : {})).body;
const lastCode = () => mailer.outbox.at(-1).code;

test("guest creation bootstraps account rows and stores only a token hash", async () => {
  const r = await call("POST", "/v1/auth/guest", { name: "  Fahad " });
  assert.equal(r.status, 201);
  assert.match(r.body.token, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(Object.keys(r.body.account).sort(), ["id", "linked", "name"]);
  assert.equal(r.body.account.name, "Fahad");
  const { rows } = await db.query("SELECT id FROM accounts WHERE public_id = $1", [r.body.account.id]);
  const id = rows[0].id;
  const tok = await db.query("SELECT token_hash FROM auth_tokens WHERE account_id = $1", [id]);
  assert.equal(tok.rows.length, 1);
  assert.notEqual(Buffer.from(tok.rows[0].token_hash).toString(), r.body.token);
  for (const t of ["wallets", "garage", "garage_cars", "careers", "settings", "car_parts", "car_equipped"])
    assert.ok((await db.query(`SELECT count(*)::int n FROM ${t} WHERE account_id = $1`, [id])).rows[0].n >= 1, t);
  const me = await call("GET", "/v1/me", null, r.body.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.kd, loadCatalogue().startingKd);
  assert.equal(me.body.account.linked, false);
});

test("guest name validated; guest creation rate limited per IP", async () => {
  assert.equal((await call("POST", "/v1/auth/guest", { name: "x".repeat(30) })).status, 400);
  assert.equal((await call("POST", "/v1/auth/guest", { name: 5 })).status, 400);
  resetRateLimits();
  for (let i = 0; i < 10; i++) assert.equal((await call("POST", "/v1/auth/guest", {})).status, 201);
  const r = await call("POST", "/v1/auth/guest", {});
  assert.equal(r.status, 429);
  assert.ok(r.body.retryAfter > 0);
});

test("rename, rotate and logout", async () => {
  const g = await guest();
  assert.equal((await call("PATCH", "/v1/me", { name: "Noor" }, g.token)).body.account.name, "Noor");
  assert.equal((await call("PATCH", "/v1/me", { name: "" }, g.token)).status, 400);
  const rot = await call("POST", "/v1/auth/rotate", null, g.token);
  assert.equal(rot.status, 200);
  assert.notEqual(rot.body.token, g.token);
  assert.equal((await call("GET", "/v1/me", null, g.token)).status, 401);
  assert.equal((await call("GET", "/v1/me", null, rot.body.token)).body.account.name, "Noor");
  assert.equal((await call("POST", "/v1/auth/logout", null, rot.body.token)).status, 200);
  assert.equal((await call("GET", "/v1/me", null, rot.body.token)).status, 401);
  assert.equal((await call("GET", "/v1/me", null, "not-a-real-token-but-long-enough")).status, 401);
});

test("email link: code is single-use, verify sets email", async () => {
  const g = await guest();
  assert.equal((await call("POST", "/v1/auth/email/start", { email: "bad" }, g.token)).status, 400);
  const s = await call("POST", "/v1/auth/email/start", { email: "Racer@Example.com" }, g.token);
  assert.deepEqual(s.body, { ok: true, expiresIn: 600 });
  assert.equal(mailer.outbox.length, 1);
  assert.equal(mailer.outbox[0].to, "racer@example.com");
  const code = lastCode();
  const stored = await db.query("SELECT code_hash FROM email_codes WHERE email = $1", ["racer@example.com"]);
  assert.ok(!Buffer.from(stored.rows[0].code_hash).toString("latin1").includes(code));
  const wrong = code === "000000" ? "111111" : "000000";
  assert.equal((await call("POST", "/v1/auth/email/verify", { email: "racer@example.com", code: wrong }, g.token)).body.error, "invalid_code");
  const ok = await call("POST", "/v1/auth/email/verify", { email: "racer@example.com", code }, g.token);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.account, { id: g.account.id, name: "Driver", email: "racer@example.com", linked: true });
  assert.equal((await call("POST", "/v1/auth/email/verify", { email: "racer@example.com", code }, g.token)).status, 400);

  // Another account cannot take the address, and /start does not reveal
  // that it is taken: the conflict appears only after proving the inbox.
  const h = await guest();
  assert.deepEqual((await call("POST", "/v1/auth/email/start", { email: "racer@example.com" }, h.token)).body, { ok: true, expiresIn: 600 });
  const hv = await call("POST", "/v1/auth/email/verify", { email: "racer@example.com", code: lastCode() }, h.token);
  assert.equal(hv.status, 409);
});

test("email codes expire and 5 wrong attempts burn them", async () => {
  const g = await guest();
  await call("POST", "/v1/auth/email/start", { email: "exp@example.com" }, g.token);
  const code = lastCode();
  clock += 11 * 60_000;
  assert.equal((await call("POST", "/v1/auth/email/verify", { email: "exp@example.com", code }, g.token)).status, 400);

  clock = Date.now();
  await call("POST", "/v1/auth/email/start", { email: "exp@example.com" }, g.token);
  const c2 = lastCode();
  const wrong = c2 === "999999" ? "888888" : "999999";
  for (let i = 0; i < 5; i++)
    assert.equal((await call("POST", "/v1/auth/email/verify", { email: "exp@example.com", code: wrong }, g.token)).status, 400);
  assert.equal((await call("POST", "/v1/auth/email/verify", { email: "exp@example.com", code: c2 }, g.token)).status, 400);
});

test("code requests are rate limited per email", async () => {
  const g = await guest();
  for (let i = 0; i < 3; i++)
    assert.equal((await call("POST", "/v1/auth/email/start", { email: "lim@example.com" }, g.token)).status, 200);
  assert.equal((await call("POST", "/v1/auth/email/start", { email: "lim@example.com" }, g.token)).status, 429);
});

test("recover on a new device by email code; no enumeration", async () => {
  const g = await guest("Old");
  await call("POST", "/v1/auth/email/start", { email: "dev@example.com" }, g.token);
  await call("POST", "/v1/auth/email/verify", { email: "dev@example.com", code: lastCode() }, g.token);
  mailer.outbox.length = 0;

  const unknown = await call("POST", "/v1/auth/login/start", { email: "nobody@example.com" });
  assert.deepEqual(unknown.body, { ok: true });
  assert.equal(mailer.outbox.length, 0);

  const s = await call("POST", "/v1/auth/login/start", { email: "dev@example.com" });
  assert.deepEqual(s.body, { ok: true });
  assert.equal(mailer.outbox[0].purpose, "login");
  const v = await call("POST", "/v1/auth/login/verify", { email: "dev@example.com", code: lastCode() });
  assert.equal(v.status, 200);
  assert.equal(v.body.account.id, g.account.id);
  assert.notEqual(v.body.token, g.token);
  assert.equal((await call("GET", "/v1/me", null, v.body.token)).body.account.name, "Old");
  // old device still works (many tokens per account)
  assert.equal((await call("GET", "/v1/me", null, g.token)).status, 200);
  // a link code cannot be used to log in
  await call("POST", "/v1/auth/email/start", { email: "other@example.com" }, g.token);
  assert.equal((await call("POST", "/v1/auth/login/verify", { email: "other@example.com", code: lastCode() })).status, 400);
});

test("delete account removes everything", async () => {
  const g = await guest();
  assert.equal((await call("DELETE", "/v1/me", {}, g.token)).status, 400);
  assert.equal((await call("DELETE", "/v1/me", { confirm: "DELETE" }, g.token)).status, 200);
  assert.equal((await call("GET", "/v1/me", null, g.token)).status, 401);
  const n = await db.query("SELECT count(*)::int n FROM accounts WHERE public_id = $1", [g.account.id]);
  assert.equal(n.rows[0].n, 0);
});

test("mailer: dry-run without SMTP, disabled in production, real transport with SMTP env", async () => {
  assert.equal((await createMailer({})).dryRun, true);
  assert.equal((await createMailer({ NODE_ENV: "production" })).enabled, false);
  const m = await createMailer({ SMTP_HOST: "smtp.invalid", SMTP_PORT: "465", SMTP_USER: "u", SMTP_PASS: "p", SMTP_FROM: "a@b.c" });
  assert.equal(m.dryRun, false);
  assert.equal(m.enabled, true);
});
