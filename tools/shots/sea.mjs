// The Arabian Gulf, as the game draws it.
//
//   npm run dev
//   node tools/shots/sea.mjs                          # defaults below
//   S=600,2404,5000 HOURS=5.8,12,18,22.5 node tools/shots/sea.mjs
//   OUT=/tmp/sea W=2560 H=1440 node tools/shots/sea.mjs
//   LAT=38 SETTLE=30 VIEWS=out node tools/shots/sea.mjs
//
// LAT is how far past the seaward kerb the "out" camera stands, metres:
// the beach is wide (the sea edge is 48 m from the kerb), so a camera at
// the kerb sees sand with a thin band of water at the horizon, and one
// near the waterline sees the sea. SETTLE is how many frames are rendered
// for the exposure to settle (software GL is slow: ~1 s a frame).
//
// For each stretch of road (S, metres along the lap) and each hour, a
// frame from the sea-side kerb looking out over the water, and a second
// from a driver's lane looking along the road with the sea on the left.
// Written as <OUT>/sea-s<S>-<hour>-<view>.png.
//
// The sea is the negative-lateral side of the road: track.pose(s, lat)
// with lat < 0 stands on the beach side (palms.mjs stages its sea-side
// palm at -(halfWidth + 2.6)). The player, the traffic and the rival are
// parked half a lap away and the player's car hidden, so the frame is the
// water, the shore and the lamps and nothing else. Bloom stays on: the
// glow of the lamps on the water is the picture.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync } from "node:fs";

const C = [
  process.env.CHROME_PATH,
  "/opt/pw-browsers/chromium",
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);
const exe = C.find((p) => existsSync(p));
if (!exe) { console.error("no Chromium: set CHROME_PATH"); process.exit(2); }

const list = (v, d) => (process.env[v] ?? d).split(",").map(Number).filter(Number.isFinite);
const STRETCHES = list("S", "600,1500,2404,3300,5000");
const HOURS = list("HOURS", "5.8,12,18,22.5");
const W = Number(process.env.W ?? 1920), H = Number(process.env.H ?? 1080);
const OUT = process.env.OUT ?? "press/sea";
const LAT = Number(process.env.LAT ?? 38);
const SETTLE = Number(process.env.SETTLE ?? 30);
const VIEWS = (process.env.VIEWS ?? "out,along").split(",");
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(600000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.addInitScript(() => {
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" });
await page.getByText(/START ENGINE|CONTINUE/).first().click();
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 600000 });
await page.evaluate(() => window.__grnEngine?.skipCinematic?.());
await page.waitForTimeout(4000);

const fmt = (h) => String(h).replace(".", "_");
for (const s of STRETCHES) {
  for (const hour of HOURS) {
    for (const view of VIEWS) {
      const png = await page.evaluate(async ([s, hour, view, LAT, SETTLE]) => {
        const THREE = window.__grnThree;
        const e = window.__grnEngine;
        e.setPaused(true);
        e.applyQualityTier("high");
        e.timeReal = false; e.timeCycling = false; e.timeHours = hour;
        e.world.setTimeOfDay(hour);
        e.applyDaylight();
        // Park everything away from the camera and hide the player.
        const away = e.track.wrap(s + e.track.length / 2);
        const park = () => {
          for (const t of e.traffic) t.s = away;
          if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
          e.player.s = s; e.player.lat = 1.75; e.player.speed = 0;
        };
        park();
        for (let i = 0; i < 40; i++) { e.update(1 / 60); park(); }
        if (e.playerMesh) e.playerMesh.visible = false;

        const half = e.track.halfWidthAt(s);
        const pos = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
        e.track.sideAt(s, side);
        const cam = e.camera;
        cam.up.set(0, 1, 0);
        if (view === "out") {
          // On the seaward kerb, eye height of someone standing there,
          // looking straight out over the water, a little above the horizon.
          e.track.pose(s, -(half + LAT), pos, dir);
          cam.position.set(pos.x, 1.8, pos.z);
          cam.lookAt(pos.x - side.x * 400, 4, pos.z - side.z * 400);
          cam.fov = 58;
        } else {
          // In the driver's lane, looking down the road, the sea on the left.
          e.track.pose(s, 1.75, pos, dir);
          cam.position.set(pos.x, 1.35, pos.z);
          cam.lookAt(pos.x + dir.x * 60 - side.x * 14, 2.2, pos.z + dir.z * 60 - side.z * 14);
          cam.fov = 62;
        }
        cam.updateProjectionMatrix();
        e.updateBeamVisibility?.();
        for (let i = 0; i < SETTLE; i++) e.composer.render(); // exposure settles
        e.composer.render();
        return e.renderer.domElement.toDataURL("image/png");
      }, [s, hour, view, LAT, SETTLE]);
      const name = `sea-s${s}-${fmt(hour)}-${view}.png`;
      (await import("node:fs")).writeFileSync(`${OUT}/${name}`, Buffer.from(png.split(",")[1], "base64"));
      console.log(name);
    }
  }
}
await browser.close();
