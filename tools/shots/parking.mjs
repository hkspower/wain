// The forecourt's parking, as the game draws it.
//
//   npm run dev
//   node tools/shots/parking.mjs                          # defaults below
//   STATION=1 HOURS=22.5 node tools/shots/parking.mjs
//   OUT=/tmp/parking W=2560 H=1440 VIEWS=bays node tools/shots/parking.mjs
//
// Each petrol forecourt (STATIONS in track.ts, built by fuelStation() in
// world.ts) has six marked bays between the shop and the pumps: wheel stops,
// one blue accessible bay, the shop's glazed front behind them. The station
// is a group at STATIONS[i], square to the road: local +Z runs along
// the road, +X out toward the kerb, the shop's glass at x = -9.
//
// STATION picks which (0 = Shuwaikh, 1 = Dasma). Views:
//   bays   a low three-quarter on the six bays with the shop behind them
//   wide   from the road side, taking in the whole forecourt
//   along  from the pump island looking along the row of bays
//   cars   square on to the row, from between the pumps and the bays
// BASE sets the server (default http://localhost:3000).
// Written as <OUT>/parking-st<STATION>-<hour>-<view>.png. The player,
// traffic and rival are parked half a lap away and the player's car hidden,
// so the frame is the forecourt and whatever the world has put on it.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const C = [
  process.env.CHROME_PATH,
  "/opt/pw-browsers/chromium",
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
  "/usr/bin/chromium",
].filter(Boolean);
const exe = C.find((p) => existsSync(p));
if (!exe) { console.error("no Chromium: set CHROME_PATH"); process.exit(2); }

const list = (v, d) => (process.env[v] ?? d).split(",").map(Number).filter(Number.isFinite);
const STATIONS = list("STATION", "0");
const HOURS = list("HOURS", "22.5,18.2");
const W = Number(process.env.W ?? 2560), H = Number(process.env.H ?? 1440);
const OUT = process.env.OUT ?? "press/parking";
const SETTLE = Number(process.env.SETTLE ?? 30);
const VIEWS = (process.env.VIEWS ?? "bays,wide,along").split(",");
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(900000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.addInitScript(() => {
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.goto(`${process.env.BASE ?? "http://localhost:3000"}/race`, { waitUntil: "domcontentloaded" });
await page.getByText(/START ENGINE|CONTINUE/).first().click();
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 900000 });
await page.evaluate(() => window.__grnEngine?.skipCinematic?.());
await page.waitForTimeout(4000);

const fmt = (h) => String(h).replace(".", "_");
for (const st of STATIONS) {
  for (const hour of HOURS) {
    for (const view of VIEWS) {
      const res = await page.evaluate(async ([st, hour, view, SETTLE]) => {
        const THREE = window.__grnThree;
        const e = window.__grnEngine;
        e.setPaused(true);
        e.applyQualityTier("high");
        e.timeReal = false; e.timeCycling = false; e.timeHours = hour;
        e.world.setTimeOfDay(hour);
        e.applyDaylight();
        // The game does not name the station object (placeBeside only records its
        // distance), so find it where world.ts put it: STATIONS[st], on the inland
        // side, as a direct child of the scene. s and lat match track.ts STATIONS.
        const STATION = [{ s: 3900, lat: 19 }, { s: 6900, lat: 19 }][st];
        const s = STATION.s;
        const pp = new THREE.Vector3(), sd = new THREE.Vector3();
        e.track.pointAt(s, pp); e.track.sideAt(s, sd);
        const want = new THREE.Vector3(pp.x + sd.x * STATION.lat, 0, pp.z + sd.z * STATION.lat);
        let group = null, best = 3;
        for (const o of e.scene.children) {
          if (!o.isGroup) continue;
          const d = Math.hypot(o.position.x - want.x, o.position.z - want.z);
          if (d < best) { best = d; group = o; }
        }
        if (!group) return { error: `no group within 3 m of station ${st} at (${want.x.toFixed(0)}, ${want.z.toFixed(0)})` };
        group.updateMatrixWorld(true);
        const at = new THREE.Vector3();
        group.getWorldPosition(at);
        const away = e.track.wrap(s + e.track.length / 2);
        const park = () => {
          for (const t of e.traffic) t.s = away;
          if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
          e.player.s = away; e.player.lat = 1.75; e.player.speed = 0;
        };
        park();
        for (let i = 0; i < 40; i++) { e.update(1 / 60); park(); }
        if (e.playerMesh) e.playerMesh.visible = false;
        // Station-local to world, so every view is written in the forecourt's
        // own frame: +Z along the road, +X toward the kerb.
        const L = (x, y, z) => group.localToWorld(new THREE.Vector3(x, y, z));
        const cam = e.camera;
        cam.up.set(0, 1, 0);
        let eye, look, fov;
        if (view === "bays") {
          eye = L(7.5, 1.5, -11); look = L(-7, 0.9, -1); fov = 58;
        } else if (view === "wide") {
          eye = L(26, 3.2, -4); look = L(-5, 2.4, 0); fov = 66;
        } else if (view === "cars") {
          // From between the pumps and the bays, square on to the row.
          eye = L(1.2, 1.7, 0); look = L(-7, 0.8, 0); fov = 78;
        } else {
          eye = L(1.5, 1.4, 11); look = L(-6, 1.0, -4); fov = 62;
        }
        cam.position.copy(eye);
        cam.lookAt(look);
        cam.fov = fov;
        cam.updateProjectionMatrix();
        e.updateBeamVisibility?.();
        for (let i = 0; i < SETTLE; i++) e.composer.render();
        e.composer.render();
        // What is parked: every car-like mesh near the bays, by name.
        const near = [];
        e.scene.traverse((o) => {
          if (!o.isMesh && !o.isGroup) return;
          const p = new THREE.Vector3(); o.getWorldPosition(p);
          if (p.distanceTo(at) < 30 && /car|parked|vehicle/i.test(o.name || "")) near.push(o.name);
        });
        return { png: e.renderer.domElement.toDataURL("image/png"), near: [...new Set(near)].slice(0, 12) };
      }, [st, hour, view, SETTLE]);
      if (res.error) { console.log(res.error); continue; }
      const name = `parking-st${st}-${fmt(hour)}-${view}.png`;
      writeFileSync(`${OUT}/${name}`, Buffer.from(res.png.split(",")[1], "base64"));
      console.log(name, res.near.length ? `(parked: ${res.near.join(", ")})` : "(no car-named meshes near the bays)");
    }
  }
}
await browser.close();
