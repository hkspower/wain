// The headlight beams from above: where the light lands on the road.
//
//   npm run dev
//   node tools/shots/beamview.mjs                # writes press/beamview/beams.png
//   OUT=/tmp/beams node tools/shots/beamview.mjs
//
// Two plan views of the road in front of the car, dipped beam on the left
// and main beam on the right, each 24 m across by 100 m ahead of the
// lamps. The light is read off the game's own lamps (their live world
// transforms, cookie, intensity, cone and fall-off) copied into an empty
// scene over a white road plane and rendered to a float target, as in
// tests/lowbeam.mjs, so the numbers are light and not tone-mapped pixels.
//
// Drawn on a dark ground: the lit area coloured by how much light it gets
// (dim to bright), contour lines at fractions of the beam's peak, a
// distance scale in metres, the lane edges, and the car's outline. The
// reach is printed on the picture: how far ahead the light is still at 10 %
// and 25 % of the peak, down the car's centre line and 3 m to either side.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync } from "node:fs";
import sharp from "sharp";

const OUT = process.env.OUT ?? "press/beamview";
mkdirSync(OUT, { recursive: true });

const exe = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium/chrome-linux/chrome`,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
  "/usr/bin/chromium",
].filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("No Chromium found. Set CHROME_PATH."); process.exit(2); }

const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
page.setDefaultTimeout(240000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 240000 });
await page.waitForTimeout(3000);

// Plan view geometry, metres. The map starts 5 m behind the lamps so the
// car's own nose is in frame.
const BACK = 5, AHEAD = 100, WIDTH = 24;
const RW = 240, RH = Math.round(((BACK + AHEAD) / WIDTH) * 240); // float target size

await page.evaluate(({ BACK, AHEAD, WIDTH, RW, RH }) => {
  const THREE = window.__grnThree;
  const e = window.__grnEngine;
  e.setPaused(true);
  e.timeReal = false; e.timeCycling = false; e.timeHours = 2.5;
  e.world.setTimeOfDay(2.5);
  e.applyDaylight();
  window.__bvSettle = (extra) => {
    for (let i = 0; i < 30; i++) {
      const away = e.track.wrap(2400 + e.track.length / 2);
      for (const t of e.traffic) t.s = away;
      if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
      e.player.s = 2400; e.player.lat = 0; e.player.speed = 0;
      e.setTouchInput({ throttle: 0, brake: 0, steer: 0 });
      extra?.();
      e.update(1 / 60);
    }
    e.scene.updateMatrixWorld(true);
  };
  window.__bvSettle();
  const R = e.renderer;
  const rt = new THREE.WebGLRenderTarget(RW, RH, { type: THREE.FloatType, depthBuffer: true });
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  window.__bvRoad = () => {
    const lamps = [];
    for (const src of [e.headlight, e.headlightR]) {
      const l = new THREE.SpotLight(src.color, src.intensity, src.distance, src.angle, src.penumbra, src.decay);
      l.map = src.map;
      l.shadow.camera.near = 0.3;
      src.getWorldPosition(l.position);
      src.target.getWorldPosition(l.target.position);
      lamps.push(l);
    }
    const mid = lamps[0].position.clone().add(lamps[1].position).multiplyScalar(0.5);
    const fwd = lamps[0].target.position.clone().sub(lamps[0].position); fwd.y = 0; fwd.normalize();
    const roadY = e.playerMesh.getWorldPosition(new THREE.Vector3()).y;
    const scene = new THREE.Scene();
    for (const l of lamps) scene.add(l, l.target);
    const L = BACK + AHEAD;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, L), white);
    const c = mid.clone().addScaledVector(fwd, (AHEAD - BACK) / 2); c.y = roadY;
    plane.position.copy(c);
    plane.lookAt(c.clone().add(new THREE.Vector3(0, 1, 0)));
    scene.add(plane);
    const cam = new THREE.OrthographicCamera(-WIDTH / 2, WIDTH / 2, L / 2, -L / 2, 0.1, 100);
    cam.position.copy(c).add(new THREE.Vector3(0, 30, 0));
    cam.up.copy(fwd);
    cam.lookAt(c);
    scene.updateMatrixWorld(true);
    const prevT = R.getRenderTarget(), prevAuto = R.autoClear, prevSE = R.shadowMap.enabled;
    R.setRenderTarget(rt); R.autoClear = true; R.setClearColor(0x000000, 1); R.shadowMap.enabled = false;
    R.render(scene, cam);
    R.setRenderTarget(prevT); R.autoClear = prevAuto; R.shadowMap.enabled = prevSE;
    const buf = new Float32Array(RW * RH * 4);
    R.readRenderTargetPixels(rt, 0, 0, RW, RH, buf);
    const lum = new Float32Array(RW * RH);
    for (let i = 0; i < RW * RH; i++) lum[i] = 0.2126 * buf[i * 4] + 0.7152 * buf[i * 4 + 1] + 0.0722 * buf[i * 4 + 2];
    return { lum: Array.from(lum), lampSpan: lamps[0].position.distanceTo(lamps[1].position), lampHeight: mid.y - roadY, car: e.carDef?.id ?? null };
  };
}, { BACK, AHEAD, WIDTH, RW, RH });

const dipped = await page.evaluate(() => window.__bvRoad());
await page.evaluate(() => {
  const e = window.__grnEngine;
  e.highBeam = true; e.highBeamK = 1;
  window.__bvSettle(() => { e.highBeamK = 1; });
});
const main = await page.evaluate(() => window.__bvRoad());
await browser.close();

// ---- Draw ---------------------------------------------------------------
const MPP = 1 / 12;           // 12 px per metre
const PW = Math.round(WIDTH / MPP), PH = Math.round((BACK + AHEAD) / MPP);
const lumAt = (b, xm, ym) => {
  // xm: metres right of the centre line, ym: metres ahead of the lamps.
  // The float target is read bottom-up: row 0 is nearest the car.
  const c = Math.max(0, Math.min(RW - 1, Math.round((xm / WIDTH + 0.5) * RW)));
  const r = Math.max(0, Math.min(RH - 1, Math.round(((ym + BACK) / (BACK + AHEAD)) * (RH - 1))));
  return b.lum[r * RW + c];
};
// One brightness scale for both beams, so the main beam's reach reads against
// the dipped beam's strength rather than against its own peak.
const SHARED = [dipped.lum, main.lum].reduce((m, arr) => arr.reduce((x, v) => (v > x ? v : x), m), 0);
const panel = (b, title) => {
  const peak = SHARED;
  const raw = Buffer.alloc(PW * PH * 3);
  const colour = (t) => {
    // dark blue-black -> deep amber -> warm white
    const s = Math.max(0, Math.min(1, t));
    const g = Math.pow(s, 0.55);
    const r = Math.round(14 + 241 * Math.min(1, g * 1.15));
    const gr = Math.round(16 + 215 * Math.pow(g, 1.25));
    const bl = Math.round(24 + 150 * Math.pow(g, 2.2));
    return [r, gr, bl];
  };
  for (let py = 0; py < PH; py++) {
    const ym = AHEAD - py * MPP;
    for (let px = 0; px < PW; px++) {
      const xm = (px / PW - 0.5) * WIDTH;
      const t = peak > 0 ? lumAt(b, xm, ym) / peak : 0;
      const [r, g, bl] = colour(t);
      const o = (py * PW + px) * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = bl;
    }
  }
  const reach = (xm, frac) => {
    let far = 0;
    for (let ym = 0; ym <= AHEAD; ym += 0.5) if (lumAt(b, xm, ym) >= peak * frac) far = ym;
    return far;
  };
  const stats = [0, -3, 3].map((xm) => ({ xm, r10: reach(xm, 0.1), r25: reach(xm, 0.04) }));
  return { raw, peak, stats, title };
};

const A = panel(dipped, "DIPPED BEAM"), B = panel(main, "MAIN BEAM");
const LEFTPAD = 52, TOP = 100, BOTTOM = 100, GAP = 40;
const TW = LEFTPAD + PW * 2 + GAP + 24, TH = TOP + PH + BOTTOM;

const yOf = (ym) => TOP + (AHEAD - ym) / MPP;
const contourPaths = (P, b, x0) => {
  // Iso-light lines at 10 / 25 / 50 / 75 % of the peak, traced by marching
  // along rows and columns and marking where the level is crossed.
  const out = [];
  for (const frac of [0.04, 0.1, 0.25, 0.5]) {
    const pts = [];
    for (let py = 0; py < PH; py += 2) {
      const ym = AHEAD - py * MPP;
      let prev = lumAt(b, (-0.5) * WIDTH, ym) >= P.peak * frac;
      for (let px = 1; px < PW; px += 1) {
        const cur = lumAt(b, (px / PW - 0.5) * WIDTH, ym) >= P.peak * frac;
        if (cur !== prev) pts.push([x0 + px, TOP + py]);
        prev = cur;
      }
    }
    for (let px = 0; px < PW; px += 2) {
      const xm = (px / PW - 0.5) * WIDTH;
      let prev = lumAt(b, xm, AHEAD) >= P.peak * frac;
      for (let py = 1; py < PH; py += 1) {
        const cur = lumAt(b, xm, AHEAD - py * MPP) >= P.peak * frac;
        if (cur !== prev) pts.push([x0 + px, TOP + py]);
        prev = cur;
      }
    }
    const a = frac >= 0.5 ? 0.9 : 0.6;
    out.push(`<g fill="rgba(255,255,255,${a})">${pts.map(([x, y]) => `<rect x="${x}" y="${y}" width="1.6" height="1.6"/>`).join("")}</g>`);
  }
  return out.join("");
};

const x0A = LEFTPAD, x0B = LEFTPAD + PW + GAP;
const grid = (x0) => {
  let s = "";
  for (let ym = 0; ym <= AHEAD; ym += 10) {
    const y = yOf(ym);
    s += `<line x1="${x0}" y1="${y}" x2="${x0 + PW}" y2="${y}" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>`;
  }
  // centre line and a 3.5 m lane either side
  const cx = x0 + PW / 2;
  s += `<line x1="${cx}" y1="${TOP}" x2="${cx}" y2="${TOP + PH}" stroke="rgba(255,255,255,0.22)" stroke-dasharray="6 8"/>`;
  for (const xm of [-3.5, 3.5]) {
    const x = cx + xm / MPP;
    s += `<line x1="${x}" y1="${TOP}" x2="${x}" y2="${TOP + PH}" stroke="rgba(255,255,255,0.3)" stroke-width="1.2"/>`;
  }
  // the car: 1.9 m wide, nose at the lamps (ym = 0), 4.5 m long behind
  const cw = 1.9 / MPP, cl = 4.5 / MPP;
  s += `<rect x="${cx - cw / 2}" y="${yOf(0)}" width="${cw}" height="${cl}" rx="6" fill="#0c0d10" stroke="#ffffff" stroke-opacity="0.85" stroke-width="1.5"/>`;
  return s;
};
const labels = (P, x0) => {
  let s = `<text x="${x0}" y="${TOP - 62}" fill="#fff" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="700" letter-spacing="1.5">${P.title}</text>`;
  const st = P.stats;
  const rows = [["ahead", st[0]], ["3 m left", st[1]], ["3 m right", st[2]]];
  rows.forEach(([name, v], i) => {
    s += `<text x="${x0}" y="${TOP - 42 + i * 14}" fill="rgba(255,255,255,0.75)" font-family="Helvetica, Arial, sans-serif" font-size="12">${name}: ${v.r10 ? v.r10.toFixed(0) + " m" : "not reached"} at 10%, ${v.r25 ? v.r25.toFixed(0) + " m" : "not reached"} at 4%</text>`;
  });
  return s;
};
const scale = () => {
  let s = "";
  for (let ym = 0; ym <= AHEAD; ym += 10) {
    s += `<text x="${LEFTPAD - 8}" y="${yOf(ym) + 4}" text-anchor="end" fill="rgba(255,255,255,0.8)" font-family="Helvetica, Arial, sans-serif" font-size="12">${ym} m</text>`;
  }
  return s;
};
const legend = () => {
  const y = TOP + PH + 26;
  const lines = [
    "Lit area: the light the road gets, on one scale for both beams.",
    "Contours at 4, 10, 25 and 50 % of the brightest spot. Lane lines 3.5 m either side.",
    "Read off the game's own lamps (cookie, intensity, cone, fall-off) on a white road at night.",
    "The car is drawn at scale, nose at the lamps. Both beams stop at the lamp's set distance.",
  ];
  return lines.map((t, i) => `<text x="${LEFTPAD}" y="${y + i * 18}" fill="rgba(255,255,255,${i < 2 ? 0.85 : 0.6})" font-family="Helvetica, Arial, sans-serif" font-size="12">${t}</text>`).join("");
};
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${TH}">
<rect width="100%" height="100%" fill="#0b0c0f"/>
${labels(A, x0A)}${labels(B, x0B)}
${scale()}
</svg>`;
const svgOver = `<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${TH}">
${grid(x0A)}${grid(x0B)}
${contourPaths(A, dipped, x0A)}${contourPaths(B, main, x0B)}
${legend()}
</svg>`;

const png = await sharp({ create: { width: TW, height: TH, channels: 3, background: "#0b0c0f" } })
  .composite([
    { input: Buffer.from(svg), left: 0, top: 0 },
    { input: A.raw, raw: { width: PW, height: PH, channels: 3 }, left: x0A, top: TOP },
    { input: B.raw, raw: { width: PW, height: PH, channels: 3 }, left: x0B, top: TOP },
    { input: Buffer.from(svgOver), left: 0, top: 0 },
  ])
  .png().toBuffer();
await sharp(png).toFile(`${OUT}/beams.png`);
console.log(`wrote ${OUT}/beams.png ${TW}x${TH}`);
for (const P of [A, B]) {
  console.log(`${P.title}: shared peak ${P.peak.toFixed(3)}; ` + P.stats.map((s) => `x ${s.xm} m: 10% to ${s.r10.toFixed(0)} m, 4% to ${s.r25.toFixed(0)} m`).join("; "));
}
