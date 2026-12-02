#!/usr/bin/env node
// Tests the panel against a stub upstream — no token, no network, no spend.
import http from "node:http";
import assert from "node:assert/strict";
import { createPanel, summary } from "./server.mjs";

const VM = {
  id: 2058651, hostname: "srv2058651.hstgr.cloud", plan: "KVM 4", state: "running",
  actions_lock: "unlocked", cpus: 4, memory: 16384, disk: 204800, billing_secret: "x",
  ipv4: [{ id: 1, address: "187.7.78.123", ptr: "x" }], template: { id: 1210, name: "Ubuntu 24.04" },
  created_at: "2026-10-13T12:18:51Z", ns1: "153.92.2.6", ssh_keys: ["secret"],
};

const calls = [];
const stub = http.createServer((req, res) => {
  calls.push(`${req.method} ${req.url} ${req.headers.authorization}`);
  if (req.url === "/virtual-machines") return res.end(JSON.stringify([VM]));
  if (req.url === "/virtual-machines/2058651") return res.end(JSON.stringify(VM));
  if (req.url === "/virtual-machines/2058651/restart") { res.writeHead(202); return res.end("{}"); }
  if (req.url === "/virtual-machines/999/start") { res.writeHead(404); return res.end(JSON.stringify({ message: "nope" })); }
  res.writeHead(500); res.end("{}");
});
await new Promise((r) => stub.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${stub.address().port}`;

const handler = createPanel({ token: "tok-123", apiBase: base });
const panel = http.createServer((req, res) => handler(req, res).catch(() => { res.writeHead(502); res.end("{}"); }));
await new Promise((r) => panel.listen(0, "127.0.0.1", r));
const p = `http://127.0.0.1:${panel.address().port}`;

let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log("ok  ", name); }
  catch (e) { failed++; console.log("FAIL", name, "\n     ", e.message); }
}

await check("constructor refuses an empty token", () => {
  assert.throws(() => createPanel({ token: "  " }), /not set/);
});

await check("page is served with a CSP and no-store", async () => {
  const r = await fetch(`${p}/`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy"), /default-src 'self'/);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.match(await r.text(), /لوحة الخوادم/);
});

await check("list returns only the safe fields and sends the bearer token", async () => {
  const r = await fetch(`${p}/api/vms`);
  const body = await r.json();
  assert.equal(body.vms.length, 1);
  const vm = body.vms[0];
  assert.equal(vm.hostname, "srv2058651.hstgr.cloud");
  assert.deepEqual(vm.ipv4, ["187.7.78.123"]);
  assert.equal("billing_secret" in vm, false);
  assert.equal("ssh_keys" in vm, false);
  assert.equal("ns1" in vm, false);
  assert.ok(calls.includes("GET /virtual-machines Bearer tok-123"));
  assert.equal(JSON.stringify(body).includes("tok-123"), false, "token must never reach the browser");
});

await check("detail returns the summary for one VM", async () => {
  const vm = await (await fetch(`${p}/api/vms/2058651`)).json();
  assert.deepEqual(vm, summary(VM));
});

await check("restart is proxied as POST and reports 202", async () => {
  const r = await fetch(`${p}/api/vms/2058651/restart`, { method: "POST", headers: { "X-Panel": "1" } });
  assert.equal(r.status, 202);
  assert.deepEqual(await r.json(), { ok: true, action: "restart" });
  assert.ok(calls.includes("POST /virtual-machines/2058651/restart Bearer tok-123"));
});

await check("upstream error passes its status through", async () => {
  const r = await fetch(`${p}/api/vms/999/start`, { method: "POST", headers: { "X-Panel": "1" } });
  assert.equal(r.status, 404);
});

// Raw http so we control the Host header (fetch will not let us set it).
function raw({ method, path: pth, headers = {} }) {
  const u = new URL(p);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: u.hostname, port: u.port, method, path: pth, headers }, (res) => {
      let data = ""; res.on("data", (c) => (data += c)); res.on("end", () => resolve({ status: res.statusCode, data }));
    });
    req.on("error", reject); req.end();
  });
}

await check("DNS rebinding: a foreign Host header is refused on GET", async () => {
  const before = calls.length;
  const r = await raw({ method: "GET", path: "/api/vms", headers: { Host: "evil.example" } });
  assert.equal(r.status, 403);
  assert.equal(calls.length, before, "must not reach upstream");
  const page = await raw({ method: "GET", path: "/", headers: { Host: "evil.example:8787" } });
  assert.equal(page.status, 403);
});

await check("DNS rebinding: a foreign Host header is refused on POST", async () => {
  const before = calls.length;
  const r = await raw({ method: "POST", path: "/api/vms/2058651/restart", headers: { Host: "evil.example", "X-Panel": "1" } });
  assert.equal(r.status, 403);
  assert.equal(calls.length, before);
});

await check("localhost and 127.0.0.1 hosts are accepted", async () => {
  const port = new URL(p).port;
  assert.equal((await raw({ method: "GET", path: "/api/vms", headers: { Host: `localhost:${port}` } })).status, 200);
  assert.equal((await raw({ method: "GET", path: "/api/vms", headers: { Host: "127.0.0.1" } })).status, 200);
});

await check("cross-site POST without X-Panel is refused and never reaches upstream", async () => {
  const before = calls.length;
  // What a hostile page's simple POST looks like: no custom header, foreign Origin.
  const r = await raw({ method: "POST", path: "/api/vms/2058651/stop", headers: { Origin: "https://evil.example" } });
  assert.equal(r.status, 403);
  assert.equal(JSON.parse(r.data).error, "missing_panel_header");
  assert.equal(calls.length, before);
});

await check("a POST with X-Panel from the panel's own page still works", async () => {
  const r = await raw({ method: "POST", path: "/api/vms/2058651/restart", headers: { "X-Panel": "1" } });
  assert.equal(r.status, 202);
});

await check("the page's own script sends X-Panel on every POST", async () => {
  const html = await (await fetch(`${p}/`)).text();
  assert.match(html, /method: "POST", headers: \{ "X-Panel": "1" \}/);
});

await check("GET on an action is refused (no state change by link)", async () => {
  const r = await fetch(`${p}/api/vms/2058651/stop`);
  assert.equal(r.status, 405);
});

await check("destructive recreate is not exposed", async () => {
  const r = await fetch(`${p}/api/vms/2058651/recreate`, { method: "POST", headers: { "X-Panel": "1" } });
  assert.equal(r.status, 404);
});

await check("non-numeric id is rejected before reaching upstream", async () => {
  const before = calls.length;
  const r = await fetch(`${p}/api/vms/..%2Fsecret`);
  assert.equal(r.status, 404);
  assert.equal(calls.length, before);
});

panel.close(); stub.close();
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log("\nall passed");
