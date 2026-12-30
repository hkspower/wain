// The community, as the public meets it: two players through the same front
// door the live server has.
//
//   node tests/hubonline.mjs              (the source, server/hub-server.mjs)
//   HUB_FILE=hub.mjs node tests/hubonline.mjs     (the one-file build)
//
// A small proxy stands in for Traefik with the router the deployment uses:
// www answers /live (the socket) and /live/api/v1/status, takes "/live" off
// the front, and adds the visitor's address. Everything else belongs to the
// website, and the panel must not be reachable at all.
//
// HUB_FRONT=https://127.0.0.1:8943 sends the players through a real proxy
// instead (it must route the website to 8942 and the hub to 8941).
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";

const HUB = 8941, WEB = 8942, dir = mkdtempSync(join(tmpdir(), "grn-online-")), FILE = process.env.HUB_FILE || "server/hub-server.mjs";
const FRONT = process.env.HUB_FRONT || "", HOST = "www.nightracergame.com";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const say = (name, ok, note = "") => { console.log(`${name.padEnd(26)} ${ok ? "ok" : "FAIL"}  ${note}`); if (!ok) bad++; };

const start = async (env = {}) => {
  const p = spawn(process.execPath, [FILE], { env: { ...process.env, HUB_PORT: String(HUB), HUB_LEDGER: join(dir, "referrals.json"), HUB_PART_PROPOSALS: join(dir, "p.json"), HUB_ADMINS: join(dir, "a.json"), HUB_ADMIN_AUDIT: join(dir, "aa.json"), HUB_DISABLED_CARS: join(dir, "d.json"), HUB_CAR_TUNING: join(dir, "t.json"), HUB_ADMIN: "off", HUB_TRUST_PROXY: "1", HUB_MAX_PER_IP: "40", NODE_ENV: "production", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  p.log = ""; p.stdout.on("data", (d) => (p.log += d)); p.stderr.on("data", (d) => (p.log += d));
  for (let i = 0; i < 50 && !p.log.includes("listening"); i++) await sleep(100);
  return p;
};
const stop = async (p) => { if (p.exitCode !== null || p.signalCode) return; p.kill("SIGTERM"); await new Promise((r) => p.once("exit", r)); };

// --- the proxy
const mine = (u) => { const p = u.split("?")[0]; return p === "/live" || p === "/live/api/v1/status"; };
const web = http.createServer((q, r) => {
  if (FRONT || !mine(q.url)) { r.writeHead(404, { "x-who": "website" }); return r.end("website"); }
  const f = http.request({ port: HUB, path: q.url.replace(/^\/live/, "") || "/", method: q.method, headers: { ...q.headers, "x-forwarded-for": q.socket.remoteAddress, "x-forwarded-proto": "https" } }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); });
  f.on("error", () => { r.writeHead(502); r.end(); }); q.pipe(f);
});
web.on("upgrade", (q, s, head) => {
  if (FRONT || !mine(q.url)) return s.end("HTTP/1.1 404 Not Found\r\n\r\n");
  const up = net.connect(HUB, "127.0.0.1", () => {
    const h = { ...q.headers, "x-forwarded-for": s.remoteAddress, "x-forwarded-proto": "https" };
    up.write(`GET ${q.url.replace(/^\/live/, "") || "/"} HTTP/1.1\r\n` + Object.entries(h).map(([k, v]) => `${k}: ${v}`).join("\r\n") + "\r\n\r\n"); up.write(head); s.pipe(up).pipe(s);
  });
  up.on("error", () => s.destroy()); s.on("error", () => up.destroy());
});
await new Promise((r) => web.listen(WEB, r));
const get = (p) => new Promise((ok) => {
  const u = new URL((FRONT || `http://127.0.0.1:${WEB}`) + p), q = (u.protocol === "https:" ? https : http).request(u, { headers: { Host: HOST }, servername: HOST, rejectUnauthorized: false }, (r) => { let b = ""; r.on("data", (d) => (b += d)); r.on("end", () => ok({ s: r.statusCode, who: r.headers["x-who"], b })); });
  q.on("error", (e) => ok({ s: 0, b: e.message })); q.end();
});

const join_ = (name, pid, code) => new Promise((ok, no) => {
  const ws = new WebSocket((FRONT || `http://127.0.0.1:${WEB}`).replace(/^http/, "ws") + "/live", { headers: { Host: HOST }, servername: HOST, rejectUnauthorized: false }), c = { ws, name, got: [], send: (m) => ws.send(JSON.stringify(m)), last: (t) => c.got.filter((m) => m.t === t).at(-1), wait: async (t, ms = 3000, from = 0) => { for (let i = 0; i < ms / 20; i++) { const m = c.got.slice(from).find((x) => x.t === t); if (m) return m; await sleep(20); } return null; } };
  ws.on("open", () => c.send({ t: "join", name, color: "#c1121f", pid, code })); ws.on("message", (d) => { const m = JSON.parse(d); c.got.push(m); if (m.t === "welcome") { c.id = m.id; ok(c); } if (m.t === "full") no(new Error("full")); }); ws.on("error", no);
});

let hub = await start();
try {
  const st = await get("/live/api/v1/status"); say("the menu's online count", st.s === 200 && JSON.parse(st.b).online === 0, st.b.slice(0, 90));
  for (const p of ["/live/admin", "/live/api/v1/admin/overview", "/live/api/v1/players", "/admin", "/hub", "/api/v1/status"]) { const r = await get(p); if (r.who !== "website") say(`${p} is the website's`, false, String(r.s)); }
  say("nothing else is taken", true, "/hub, /api and /admin stay with the website");
  const inside = await fetch(`http://127.0.0.1:${HUB}/admin`); say("no panel, even inside", inside.status === 404);
  for (const p of ["/api/v1/tuning", "/api/v1/cars/availability", "/%E0%A4%A"]) await fetch(`http://127.0.0.1:${HUB}${p}`).catch(() => {});
  say("one request cannot end it", (await get("/live/api/v1/status")).s === 200, "/api/v1/tuning used to kill the hub");

  const a = await join_("Ali", "pid-ali-0001", "AAA234"), b = await join_("Badr", "pid-badr-0002", "BBB567");
  say("they see each other", !!(await a.wait("joined")) && b.last("welcome").players.length === 2, b.last("welcome").players.map((p) => p.name).join(", "));
  a.send({ t: "chat", text: "يلا نتسابق · Let's race" }); say("chat arrives", (await b.wait("chat"))?.text === "يلا نتسابق · Let's race");
  a.send({ t: "team-create", name: "Gulf Road Kings", tag: "GRK", logo: { shape: "shield", symbol: "x", bg: "#0d1b2a", fg: "#f5a524" } }); const team = await a.wait("team-you");
  const n = b.got.length; b.send({ t: "team-join", id: team?.team?.id }); say("a crew of two", (await b.wait("team-you", 3000, n))?.team?.members?.length === 2);
  b.send({ t: "ref-claim", code: "AAA234" }); say("a friend's invite pays", (await b.wait("ref-result"))?.ok === true);

  // a duel over the start line: B is 40 m ahead, on the other side of it
  const LAP = Number((await import("node:child_process")).execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--import", "./tools/parity/ts-resolve.mjs", "-e", 'console.log((await import(process.cwd()+"/src/game/track.ts")).LAP_LENGTH)']).toString());
  a.send({ t: "duel-challenge", targetId: b.id, wager: 5 }); await b.wait("duel-invite"); b.send({ t: "duel-answer", accept: true }); await a.wait("duel-start");
  const from = a.got.length; for (let i = 0; i < 6; i++) { a.send({ t: "state", s: LAP - 20, lat: 0, speed: 40 }); b.send({ t: "state", s: 20, lat: 0, speed: 40 }); await sleep(110); }
  const gap = a.got.slice(from).filter((m) => m.t === "duel-sp").at(-1)?.gap; say("the start line is no wall", Math.abs(gap - 40) < 2, `lap ${LAP.toFixed(0)} m, the referee sees ${gap?.toFixed(1)} m`);
  say("cars move for the others", !!a.last("states")?.players?.some((p) => p[0] === b.id));
  b.send({ t: "duel-quit" }); say("the duel is settled", (await a.wait("duel-end"))?.won === true);

  // the phone networks: many players behind one address
  const crowd = await Promise.allSettled([...Array(30)].map((_, i) => join_("P" + i, "pid-crowd-" + i, "CC" + String(1000 + i)))); const inn = crowd.filter((c) => c.status === "fulfilled"); say("30 on one phone network", inn.length === 30, `${inn.length} let in`);
  say("the count follows", JSON.parse((await get("/live/api/v1/status")).b).online === 32); for (const c of inn) c.value.ws.close();

  a.ws.close(); b.ws.close(); await sleep(200); await stop(hub); hub = await start();
  const c = await join_("Ali", "pid-ali-0001", "AAA234"); say("a restart forgets nothing", c.last("welcome").team?.tag === "GRK" && (await c.wait("ref-state"))?.invited === 1, "crew and invite are still there"); c.ws.close();
  const saved = readFileSync(join(dir, "referrals.json"), "utf8"); say("the ledger is on disk", saved.includes("Gulf Road Kings"));

  await stop(hub); hub = await start({ HUB_CHAT: "quick" });
  const d = await join_("Dana", "pid-dana-3", "DDD222"), e = await join_("Esa", "pid-esa-4", "EEE333"); d.send({ t: "chat", text: "visit my site" }); await sleep(1100); d.send({ t: "chat", text: "جاهز · Ready" }); await e.wait("chat");
  const heard = e.got.filter((m) => m.t === "chat").map((m) => m.text); say("quick chat only", heard.length === 1 && heard[0] === "جاهز · Ready" && d.got.some((m) => m.t === "chat" && m.name === "Hub"), "free text stops at the hub"); d.ws.close(); e.ws.close();
} catch (err) { console.log("FAIL", err); bad++; console.log(hub.log.slice(-600)); }
await stop(hub); web.close(); rmSync(dir, { recursive: true, force: true });
console.log(bad ? `\n${bad} FAILED` : "\nthe community works through the front door"); process.exit(bad ? 1 : 0);
