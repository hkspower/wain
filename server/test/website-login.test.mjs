// The website (www.nightracergame.com) signs people in with the same email-code
// flow as the game, from its own origin. These tests pin the cross-origin part:
// the site's origin is answered, another origin is not, and a full sign-in
// completes the way a browser on the site would run it.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb, migrate } from "../backend/db.mjs";
import { loadCatalogue } from "../backend/catalogue.mjs";
import { createRouter, handler, resetRateLimits, parseOrigins } from "../backend/http.mjs";
import { register, dryRunMailer } from "../backend/accounts.mjs";

const SITE = "https://www.nightracergame.com";

let db, srv, base, mailer, clock;
const now = () => new Date(clock);

before(async () => {
  db = await openDb({ pglite: true });
  await migrate(db);
  mailer = dryRunMailer();
  clock = Date.now();
  const r = createRouter();
  register(r, { db, catalogue: loadCatalogue(), mailer, now });
  // The same allow-list the server uses, given the site's origin the way docker-compose does.
  const h = handler({ router: r, origins: parseOrigins(SITE), log: { warn() {} } });
  srv = http.createServer(async (req, res) => {
    if (!(await h(req, res))) { res.writeHead(404); res.end(); }
  });
  await new Promise((ok) => srv.listen(0, ok));
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(async () => { srv.close(); await db.close(); });
beforeEach(() => { resetRateLimits(); mailer.outbox.length = 0; clock = Date.now(); });

async function call(method, path, { body, token, origin = SITE } = {}) {
  const headers = {};
  if (body) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  if (origin) headers.origin = origin;
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch {}
  return {
    status: res.status,
    body: json,
    allow: res.headers.get("access-control-allow-origin"),
    allowHeaders: res.headers.get("access-control-allow-headers"),
  };
}
const lastCode = () => mailer.outbox.at(-1).code;

test("the site's preflight for sign-in is answered, with Authorization allowed", async () => {
  const r = await call("OPTIONS", "/v1/auth/login/start", { origin: SITE });
  assert.equal(r.allow, SITE);
  assert.match(r.allowHeaders, /Authorization/);
});

test("another origin gets no CORS grant on sign-in", async () => {
  const r = await call("POST", "/v1/auth/login/start", { body: { email: "nobody@example.com" }, origin: "https://evil.example" });
  assert.equal(r.status, 200);
  assert.equal(r.allow, null);
});

test("a sign-in from the site: link on one browser, sign in on a new device", async () => {
  // Browser one: a guest links an email.
  const g = await call("POST", "/v1/auth/guest", { body: { name: "Rashid" } });
  assert.equal(g.status, 201);
  assert.equal(g.allow, SITE);
  const start = await call("POST", "/v1/auth/email/start", { body: { email: "rashid@example.com" }, token: g.body.token });
  assert.equal(start.status, 200);
  const link = await call("POST", "/v1/auth/email/verify", { body: { email: "rashid@example.com", code: lastCode() }, token: g.body.token });
  assert.equal(link.status, 200);
  assert.equal(link.body.account.linked, true);

  // Browser two, a new device: sign in with the emailed code.
  mailer.outbox.length = 0;
  const ls = await call("POST", "/v1/auth/login/start", { body: { email: "rashid@example.com" } });
  assert.equal(ls.status, 200);
  assert.equal(ls.allow, SITE);
  const lv = await call("POST", "/v1/auth/login/verify", { body: { email: "rashid@example.com", code: lastCode() } });
  assert.equal(lv.status, 200);
  assert.equal(lv.allow, SITE);
  assert.match(lv.body.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(lv.body.account.id, g.body.account.id);

  // The token from the site signs in to /me, and the wrong code is refused.
  const me = await call("GET", "/v1/me", { token: lv.body.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.account.email, "rashid@example.com");
  const wrong = await call("POST", "/v1/auth/login/verify", { body: { email: "rashid@example.com", code: "000000" } });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.error, "invalid_code");
});
