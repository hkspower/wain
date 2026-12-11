// The game's street signs, exported out of the running game as a glTF binary
// for tools/blender/render_signs.py.
//
//   npm run dev
//   node tools/shots/export-signs.mjs [--out press/renders/signs]
//
// Writes <out>/glb/signs.glb with two groups, each standing at its own origin
// facing +Z: "speed-sign" (the 100 km/h post and face, one instance of the 33
// the road has) and "love-street-sign" (the overhead board: post, board and
// its Arabic and English texture). A third, "bus-shelter-sign", is the lit panel
// of a stop.
//
// Writes <out>/glb/street-lamp.glb and <out>/lamps.json (the records file
// render_cars.py reads with --cars). A lamp in the game is two instanced
// meshes built in world.ts: street-columns (the galvanised column, its arm
// and the housing, in one merged geometry) and an unnamed lens, a flat
// emissive panel under the housing. Both are authored at the column's own
// origin, so one instance at the identity matrix is one lamp.
//
// The lamp's pool, cone and halo (additive planes that only mean anything
// in the game's renderer) are left out.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const OUT = arg("out", "press/renders/signs");
mkdirSync(`${OUT}/glb`, { recursive: true });

// three's exporter, made global (see tools/shots/export-cars.mjs for why).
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
  () => !!window.__grnEngine && !!window.__grnThree && !!window.__grnEngine.scene?.getObjectByName("love-street-sign") && !!window.__grnEngine.scene?.getObjectByName("speed-sign"),
  null,
  { timeout: 600000 }
);
await page.evaluate(() => { window.__grnEngine.skipCinematic?.(); window.__grnEngine.setPaused(true); });
await page.setViewportSize({ width: 80, height: 60 });
await page.addScriptTag({ content: exporterGlobal });
if (!(await page.evaluate(() => typeof window.__grnGLTFExporter === "function"))) {
  console.error("the exporter did not load in the page"); await browser.close(); process.exit(2);
}

const r = await page.evaluate(async () => {
  const THREE = window.__grnThree;
  const scene = window.__grnEngine.scene;
  scene.updateMatrixWorld(true);
  const out = new THREE.Scene();
  let tris = 0;
  const count = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

  // The speed sign: post and face are two instanced meshes sharing positions.
  const post = scene.getObjectByName("speed-sign"), face = scene.getObjectByName("speed-sign-face");
  const g1 = new THREE.Group(); g1.name = "speed-sign";
  const m0 = new THREE.Matrix4(), mf = new THREE.Matrix4(), inv = new THREE.Matrix4();
  post.getMatrixAt(0, m0); m0.premultiply(post.matrixWorld);
  inv.copy(m0).invert();
  const pg = post.geometry.clone();
  const a = new THREE.Mesh(pg, post.material); a.name = "post";
  g1.add(a);
  face.getMatrixAt(0, mf); mf.premultiply(face.matrixWorld);
  const fg = face.geometry.clone().applyMatrix4(mf.clone().premultiply(inv));
  const b = new THREE.Mesh(fg, face.material); b.name = "face";
  g1.add(b);
  tris += count(pg) + count(fg);
  g1.position.x = 0;
  out.add(g1);

  // The overhead street-name board.
  const love = scene.getObjectByName("love-street-sign");
  const g2 = new THREE.Group(); g2.name = "love-street-sign";
  for (const ch of love.children) {
    if (!ch.isMesh) continue;
    const m = new THREE.Mesh(ch.geometry.clone(), ch.material);
    m.position.copy(ch.position); m.quaternion.copy(ch.quaternion); m.scale.copy(ch.scale);
    g2.add(m);
    tris += count(ch.geometry);
  }
  g2.position.x = -9;
  out.add(g2);

  // A bus stop's lit panel, with its housing left out: just the face, for the glow.
  const shelter = scene.getObjectByName("bus-shelter-sign");
  if (shelter) {
    const mm = new THREE.Matrix4(); shelter.getMatrixAt(0, mm);
    const sg = shelter.geometry.clone();
    const s3 = new THREE.Mesh(sg, shelter.material); s3.name = "bus-shelter-sign";
    s3.position.set(6, 1.2, 0);
    out.add(s3);
    tris += count(sg);
  }
  out.traverse((o) => { o.userData = {}; });
  const buf = await new window.__grnGLTFExporter().parseAsync(out, { binary: true, onlyVisible: true, embedImages: true, maxTextureSize: 2048 });
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { b64: btoa(s), bytes: bytes.length, tris: Math.round(tris) };
});
writeFileSync(`${OUT}/glb/signs.glb`, Buffer.from(r.b64, "base64"));
console.log(`  signs  ${(r.bytes / 1e6).toFixed(2)} MB  ${r.tris} tris`);
await browser.close();
console.log(`street signs -> ${OUT}/glb/signs.glb`);
