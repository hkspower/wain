// The game's street lamp, exported out of the running game as a glTF binary
// for tools/blender/render_cars.py.
//
//   npm run dev
//   node tools/shots/export-lamp.mjs [--out press/renders/lamps]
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
const OUT = arg("out", "press/renders/lamps");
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
  () => !!window.__grnEngine && !!window.__grnThree && !!window.__grnEngine.scene?.getObjectByName("street-columns"),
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
  const columns = scene.getObjectByName("street-columns");
  // The lens has no name: it is the instanced 0.76 x 0.06 x 0.30 m
  // emissive box the street-light block fills (world.ts lampGeo). The
  // emissive colour alone is not enough: other instanced meshes share it.
  let lens = null;
  scene.traverse((o) => {
    const p = o.isInstancedMesh ? o.geometry.parameters : null;
    if (p && Math.abs(p.width - 0.76) < 1e-6 && Math.abs(p.height - 0.06) < 1e-6 && Math.abs(p.depth - 0.3) < 1e-6) lens = o;
  });
  if (!columns || !lens) throw new Error(`street lamp meshes not found: columns ${!!columns}, lens ${!!lens}`);
  const group = new THREE.Group();
  group.name = "street-lamp";
  const column = new THREE.Mesh(columns.geometry.clone(), columns.material);
  column.name = "column";
  const lensMesh = new THREE.Mesh(lens.geometry.clone(), lens.material);
  lensMesh.name = "lens";
  group.add(column, lensMesh);
  group.updateMatrixWorld(true);
  let tris = 0;
  group.traverse((o) => {
    o.userData = {};
    if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  });
  const out = new THREE.Scene();
  out.add(group);
  const buf = await new window.__grnGLTFExporter().parseAsync(out, { binary: true, onlyVisible: true, embedImages: true, maxTextureSize: 2048 });
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { b64: btoa(s), bytes: bytes.length, tris: Math.round(tris) };
});
writeFileSync(`${OUT}/glb/street-lamp.glb`, Buffer.from(r.b64, "base64"));
const records = [{ id: "street-lamp", name: "Gulf Road street lamp", ar: "عمود إنارة", cls: "street", price: 0, color: "#7d838a", finish: "gloss", style: "lamp", kit: "street", lengthM: 12, stickerNumber: 0 }];
console.log(`  street-lamp  ${(r.bytes / 1e6).toFixed(2)} MB  ${r.tris} tris`);
writeFileSync(`${OUT}/lamps.json`, JSON.stringify(records, null, 2) + "\n");
await browser.close();
console.log(`1 lamp -> ${OUT}/glb`);
