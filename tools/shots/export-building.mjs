// One city-block building, exported out of the running game as a glTF binary
// for tools/blender/render_cars.py.
//
//   npm run dev
//   node tools/shots/export-building.mjs [--out press/renders/building] [--s 3480] [--scale 0.1]
//
// The city blocks are one InstancedMesh named "cityBlocks" (world.ts). This
// picks the block nearest the road at --s whose height is between 20 and 35 m,
// takes its own matrix from the instance buffer, and writes it as a single
// mesh at the origin. --scale 0.1 (the default) makes a scale model, since the
// studio lights are sized for a car; 1 is the true size.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const OUT = arg("out", "press/renders/building");
const S_AT = Number(arg("s", "3480"));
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
  () => !!window.__grnEngine && !!window.__grnThree && !!window.__grnEngine.scene?.getObjectByName("cityBlocks"),
  null,
  { timeout: 600000 }
);
await page.evaluate(() => { window.__grnEngine.skipCinematic?.(); window.__grnEngine.setPaused(true); });
await page.setViewportSize({ width: 80, height: 60 });
await page.addScriptTag({ content: exporterGlobal });
if (!(await page.evaluate(() => typeof window.__grnGLTFExporter === "function"))) {
  console.error("the exporter did not load in the page"); await browser.close(); process.exit(2);
}

const r = await page.evaluate(async ({ S_AT, SCALE }) => {
  const THREE = window.__grnThree;
  const e = window.__grnEngine;
  const blocks = e.scene.getObjectByName("cityBlocks");
  const p0 = new THREE.Vector3(); e.track.pointAt(S_AT, p0);
  const M = new THREE.Matrix4();
  const pos = new THREE.Vector3(), scl = new THREE.Vector3();
  let best = -1, bestD = Infinity;
  for (let i = 0; i < blocks.count; i++) {
    blocks.getMatrixAt(i, M);
    pos.setFromMatrixPosition(M);
    scl.setFromMatrixScale(M);
    if (scl.y < 20 || scl.y > 35) continue;
    const d = Math.hypot(pos.x - p0.x, pos.z - p0.z);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best < 0) throw new Error("no block of 20-35 m height found near that s");
  blocks.getMatrixAt(best, M);
  scl.setFromMatrixScale(M);
  const geo = blocks.geometry.clone();
  if (geo.getAttribute("grnMasonry")) geo.deleteAttribute("grnMasonry");
  const mesh = new THREE.Mesh(geo, Array.isArray(blocks.material) ? blocks.material[0] : blocks.material);
  mesh.name = `city-building-${best}`;
  // Its own transform, then the scale model's, so the building stands at the origin.
  mesh.applyMatrix4(M);
  mesh.position.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  const center = box.getCenter(new THREE.Vector3());
  mesh.position.set(-center.x, -box.min.y, -center.z);
  const g = new THREE.Group();
  g.add(mesh);
  g.scale.setScalar(SCALE);
  g.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
  const scn = new THREE.Scene();
  scn.add(g);
  const buf = await new window.__grnGLTFExporter().parseAsync(scn, { binary: true, onlyVisible: true, embedImages: true, maxTextureSize: 2048 });
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { b64: btoa(s), bytes: bytes.length, id: mesh.name, dist: bestD, size: [size.x, size.y, size.z].map((v) => +v.toFixed(2)), trueH: scl.y };
}, { S_AT, SCALE });

writeFileSync(`${OUT}/glb/${r.id}.glb`, Buffer.from(r.b64, "base64"));
console.log(`  ${r.id}  ${(r.bytes / 1e6).toFixed(2)} MB  size ${r.size.join(" x ")} m (scale ${SCALE}, true height ${r.trueH.toFixed(1)} m)  ${r.dist.toFixed(1)} m from s=${S_AT}`);
writeFileSync(`${OUT}/buildings.json`, JSON.stringify([{
  id: r.id, name: "City-block building", ar: "مبنى", cls: "building", price: 0,
  color: "#8a8f96", finish: "gloss", lengthM: r.size[2],
}], null, 2) + "\n");
await browser.close();
console.log(`1 building -> ${OUT}/glb`);
