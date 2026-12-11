// The game's bridges, exported out of the running game as glTF binaries for
// tools/blender/render_cars.py.
//
//   npm run dev
//   node tools/shots/export-bridges.mjs [--out press/renders/bridges]
//
// Writes <out>/glb/<id>.glb for each Ring Road overpass (world.ts FLYOVERS,
// built by flyover()) and the canal footbridge (CANALS, canalBridge()), and
// <out>/bridges.json with one record per bridge (the file render_cars.py reads
// with --cars). Each bridge is exported at the origin, square to the road: the
// group's world position and heading are reset, its own skew is kept.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const OUT = arg("out", "press/renders/bridges");
// A scale model: the studio lights are sized for a car, so a 42 m overpass is
// rendered at 1/10 (4.2 m) to be lit like one. Default 1 = true size.
const SCALE = Number(arg("scale", "1"));
mkdirSync(`${OUT}/glb`, { recursive: true });

// The world's own s positions, read from world.ts so this file cannot drift.
const worldSrc = readFileSync("src/game/world.ts", "utf8");
const flyoverBlock = worldSrc.match(/const FLYOVERS: ReadonlyArray<\{[\s\S]*?\}> = \[([\s\S]*?)\n\];/);
if (!flyoverBlock) { console.error("FLYOVERS not found in world.ts"); process.exit(2); }
const flyovers = [...flyoverBlock[1].matchAll(/\{ s: (\d+), skew: ([-\d.]+), deck: (\d+), deep: (true|false) \}/g)]
  .map((m) => ({ s: +m[1], skew: +m[2], deck: +m[3], deep: m[4] === "true" }));
const canalS = [...worldSrc.matchAll(/const CANALS: ReadonlyArray<\{ s: number \}> = \[\{ s: (\d+) \}\]/g)].map((m) => +m[1]);
if (flyovers.length !== 5 || canalS.length !== 1) { console.error(`expected 5 flyovers and 1 canal, found ${flyovers.length} and ${canalS.length}`); process.exit(2); }

const require = createRequire(import.meta.url);
const exporterSrc = readFileSync(require.resolve("three/examples/jsm/exporters/GLTFExporter.js"), "utf8");
const importBlock = exporterSrc.match(/^import \{([\s\S]*?)\} from 'three';\s*$/m);
if (!importBlock) { console.error("GLTFExporter.js no longer has the single import block this rewrites"); process.exit(2); }
const exporterGlobal = exporterSrc
  .replace(importBlock[0], `const {${importBlock[1]}} = window.__grnThree;`)
  .replace(/^export \{ GLTFExporter \};\s*$/m, "window.__grnGLTFExporter = GLTFExporter;");

const exe = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium", "/opt/pw-browsers/chromium"]
  .filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("no Chromium: set CHROME_PATH"); process.exit(2); }
const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
page.setDefaultTimeout(600000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(
  () => !!window.__grnEngine && !!window.__grnThree && !!window.__grnEngine.scene?.getObjectByName("canal-bridge"),
  null,
  { timeout: 600000 }
);
await page.evaluate(() => { window.__grnEngine.skipCinematic?.(); window.__grnEngine.setPaused(true); });
await page.setViewportSize({ width: 80, height: 60 });
await page.addScriptTag({ content: exporterGlobal });
if (!(await page.evaluate(() => typeof window.__grnGLTFExporter === "function"))) {
  console.error("the exporter did not load in the page"); await browser.close(); process.exit(2);
}

const r = await page.evaluate(async ({ flyovers, canalS, SCALE }) => {
  const THREE = window.__grnThree;
  const e = window.__grnEngine;
  const scene = e.scene;
  const track = e.track;
  const at = (s) => { const p = new THREE.Vector3(); track.pointAt(s, p); return p; };
  // Overpasses are the unnamed groups the world places on the road at each
  // FLYOVERS s. Matched by position, and taken only if they span the carriageway.
  const picks = [];
  for (const f of flyovers) {
    const want = at(f.s);
    let best = null, bestD = Infinity;
    const cands = [];
    scene.traverse((o) => { if (o.isGroup && !o.name && o.parent && o.children.length >= 6) cands.push(o); });
    for (const o of cands) {
      // Measured on the group's own box, not its origin: the origin is where
      // the deck's skew is hung from, not the middle of the crossing.
      const box = new THREE.Box3().setFromObject(o);
      const c = box.getCenter(new THREE.Vector3());
      const span = box.getSize(new THREE.Vector3()).x;
      if (span < 12) continue;
      const d = Math.hypot(c.x - want.x, c.z - want.z);
      if (d < bestD) { bestD = d; best = o; }
    }
    if (!best || bestD > 25) throw new Error(`no overpass group found at s=${f.s} (nearest ${bestD.toFixed(1)} m)`);
    picks.push({ id: `overpass-${f.s}`, group: best, dist: bestD, f });
  }
  const canal = scene.getObjectByName("canal-bridge");
  if (!canal) throw new Error("canal-bridge not found");
  picks.push({ id: `canal-${canalS[0]}`, group: canal, dist: 0, f: null });

  const out = [];
  for (const { id, group, dist, f } of picks) {
    const g = group.clone(true);
    g.position.set(0, 0, 0);
    g.rotation.set(0, 0, 0);
    g.scale.setScalar(SCALE);
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    let tris = 0;
    g.traverse((o) => {
      o.userData = {};
      if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    });
    const scn = new THREE.Scene();
    scn.add(g);
    const buf = await new window.__grnGLTFExporter().parseAsync(scn, { binary: true, onlyVisible: true, embedImages: true, maxTextureSize: 2048 });
    const bytes = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    out.push({ id, b64: btoa(s), bytes: bytes.length, tris: Math.round(tris), size: [size.x, size.y, size.z].map((v) => +v.toFixed(2)), dist: +dist.toFixed(2), skew: f ? f.skew : 0, deep: f ? f.deep : false, deck: f ? f.deck : 0, s: f ? f.s : canalS[0] });
  }
  return out;
}, { flyovers, canalS, SCALE });

const records = [];
for (const b of r) {
  writeFileSync(`${OUT}/glb/${b.id}.glb`, Buffer.from(b.b64, "base64"));
  console.log(`  ${b.id.padEnd(16)} ${(b.bytes / 1e6).toFixed(2)} MB  ${b.tris} tris  size ${b.size.join(" x ")} m (scale ${SCALE})  (placed ${b.dist} m off)`);
  records.push({
    id: b.id,
    name: b.id.startsWith("canal") ? "Canal footbridge" : `Ring Road overpass at ${b.s} m`,
    ar: b.id.startsWith("canal") ? "جسر القناة" : "جسر الدائري",
    cls: "bridge", price: 0, color: "#8a8f96", finish: "gloss", lengthM: +b.size[2].toFixed(2),
    s: b.s, skew: b.skew, deep: b.deep, deck: b.deck,
  });
}
writeFileSync(`${OUT}/bridges.json`, JSON.stringify(records, null, 2) + "\n");
await browser.close();
console.log(`${r.length} bridges -> ${OUT}/glb`);
