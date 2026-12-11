// Kuwait Towers, exported out of the running game as a glTF binary for
// tools/blender/render_cars.py.
//
//   npm run dev
//   node tools/shots/export-towers.mjs [--out press/renders/towers] [--scale 0.1]
//
// Writes <out>/glb/kuwait-towers.glb and <out>/towers.json (the records file
// render_cars.py reads with --cars). The group is the one world.ts places on
// the seaward side of the road (kuwaitTowers(), placed at s = 117 m). It is
// exported at the origin, square to the road, with its own three masts kept.
// --scale 0.1 (the default) makes a scale model, since the studio lights are
// sized for a car; 1 is the true size (about 187 m tall).
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const OUT = arg("out", "press/renders/towers");
const SCALE = Number(arg("scale", "0.1"));
mkdirSync(`${OUT}/glb`, { recursive: true });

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
  () => !!window.__grnEngine && !!window.__grnThree && !!window.__grnEngine.track,
  null,
  { timeout: 600000 }
);
await page.evaluate(() => { window.__grnEngine.skipCinematic?.(); window.__grnEngine.setPaused(true); });
await page.setViewportSize({ width: 80, height: 60 });
await page.addScriptTag({ content: exporterGlobal });
if (!(await page.evaluate(() => typeof window.__grnGLTFExporter === "function"))) {
  console.error("the exporter did not load in the page"); await browser.close(); process.exit(2);
}

const r = await page.evaluate(async ({ SCALE }) => {
  const THREE = window.__grnThree;
  const scene = window.__grnEngine.scene;
  // The group is unnamed in the scene: placeBeside() records the landmark's s, not
  // a name. Found where it is placed: 95 m seaward of s = 117 (world.ts).
  const track = window.__grnEngine.track;
  const p0 = new THREE.Vector3(); track.pointAt(117, p0);
  const side = new THREE.Vector3(); track.sideAt(117, side);
  const want = { x: p0.x + side.x * -95, z: p0.z + side.z * -95 };
  let towers = null, best = Infinity;
  for (const o of scene.children) {
    if (!o.isGroup || o.name) continue;
    const d = Math.hypot(o.position.x - want.x, o.position.z - want.z);
    if (d < best) { best = d; towers = o; }
  }
  if (!towers || best > 1) throw new Error(`kuwait towers not found (nearest group ${best.toFixed(1)} m away)`);
  const g = towers.clone(true);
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
  return { b64: btoa(s), bytes: bytes.length, tris: Math.round(tris), size: [size.x, size.y, size.z].map((v) => +v.toFixed(2)) };
}, { SCALE });

writeFileSync(`${OUT}/glb/kuwait-towers.glb`, Buffer.from(r.b64, "base64"));
console.log(`  kuwait-towers  ${(r.bytes / 1e6).toFixed(2)} MB  ${r.tris} tris  size ${r.size.join(" x ")} m (scale ${SCALE})`);
writeFileSync(`${OUT}/towers.json`, JSON.stringify([{
  id: "kuwait-towers", name: "Kuwait Towers", ar: "أبراج الكويت", cls: "landmark", price: 0,
  color: "#9aa3ad", finish: "gloss", lengthM: r.size[2],
}], null, 2) + "\n");
await browser.close();
console.log(`1 landmark -> ${OUT}/glb`);
