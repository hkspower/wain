// A stretch of the game's road with its painted lines, exported out of the
// running game as a glTF binary for tools/blender/render_road.py.
//
//   npm run dev
//   node tools/shots/export-road.mjs [--out press/renders/road] [--s 2400] [--radius 45]
//
// Writes <out>/glb/road.glb: the triangles of the road surface and of every
// painted mark (lane lines, edge lines, stop bars, arrows) with a corner
// within --radius metres of the road at distance --s along the lap, moved so
// the stretch is centred on the origin and the road runs along -Y.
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
const OUT = arg("out", "press/renders/road");
const S = Number(arg("s", "2400"));
const RADIUS = Number(arg("radius", "45"));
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
  () => !!window.__grnEngine && !!window.__grnThree && !!window.__grnEngine.scene?.getObjectByName("road"),
  null,
  { timeout: 600000 }
);
await page.evaluate(() => { window.__grnEngine.skipCinematic?.(); window.__grnEngine.setPaused(true); });
await page.setViewportSize({ width: 80, height: 60 });
await page.addScriptTag({ content: exporterGlobal });
if (!(await page.evaluate(() => typeof window.__grnGLTFExporter === "function"))) {
  console.error("the exporter did not load in the page"); await browser.close(); process.exit(2);
}

const r = await page.evaluate(async ([S, RADIUS]) => {
  const THREE = window.__grnThree;
  const e = window.__grnEngine;
  const scene = e.scene;
  const c = new THREE.Vector3(), ahead = new THREE.Vector3();
  e.track.pointAt(S, c);
  e.track.pointAt(S + 6, ahead);
  const dir = ahead.clone().sub(c).setY(0).normalize();
  // Rotate so the road runs along -Y in the file (glTF is Y-up; Blender's
  // importer turns that into Z-up with the road along +Y): heading -> -Z.
  const yaw = Math.atan2(dir.x, dir.z);
  const M = new THREE.Matrix4().makeRotationY(Math.PI - yaw).multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z));
  // Merged strips, and the instanced marks (dashes, stop bars, arrows,
  // zebras, studs), each instance baked in where it stands.
  const strips = new Set(["road", "road-line", "road-approach", "road-legend"]);
  const inst = new Set(["road-dash", "road-stop", "road-zebra", "road-stud", "road-arrow-ahead", "road-arrow-left", "road-arrow-right"]);
  const group = new THREE.Group();
  group.name = "road-section";
  let tris = 0;
  const parts = {};
  scene.updateMatrixWorld(true);
  const ATTRS = ["position", "normal", "uv", "color"];
  const push = (arrays, g, matrix, attrs) => {
    // Append geometry g (non-indexed expansion) transformed by matrix.
    const pos = g.attributes.position, idx = g.index ? g.index.array : null;
    const count = idx ? idx.length : pos.count;
    const v = new THREE.Vector3(), nrm = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < count; i++) {
      const k = idx ? idx[i] : i;
      for (const a of attrs) {
        const at = g.attributes[a];
        if (a === "position") { v.fromBufferAttribute(at, k).applyMatrix4(matrix); arrays[a].push(v.x, v.y, v.z); }
        else if (a === "normal") { v.fromBufferAttribute(at, k).applyMatrix3(nrm).normalize(); arrays[a].push(v.x, v.y, v.z); }
        else for (let j = 0; j < at.itemSize; j++) arrays[a].push(at.array[k * at.itemSize + j]);
      }
    }
    return count / 3;
  };
  const finish = (o, arrays, attrs, n) => {
    const out = new THREE.BufferGeometry();
    for (const a of attrs) out.setAttribute(a, new THREE.Float32BufferAttribute(arrays[a], a === "uv" ? 2 : 3 + (a === "color" && o.geometry.attributes.color.itemSize === 4 ? 1 : 0)));
    const mesh = new THREE.Mesh(out, o.material);
    mesh.name = o.name;
    group.add(mesh);
    tris += n;
    parts[o.name] = (parts[o.name] ?? 0) + n;
  };
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const attrs = ATTRS.filter((a) => g.attributes[a]);
    const arrays = Object.fromEntries(attrs.map((a) => [a, []]));
    let n = 0;
    if (o.isInstancedMesh && inst.has(o.name)) {
      const im = new THREE.Matrix4(), w = new THREE.Matrix4(), pt = new THREE.Vector3();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, im);
        w.multiplyMatrices(M, o.matrixWorld).multiply(im);
        pt.setFromMatrixPosition(w);
        if (Math.hypot(pt.x, pt.z) <= RADIUS + 6) n += push(arrays, g, w, attrs);
      }
    } else if (!o.isInstancedMesh && strips.has(o.name)) {
      const world = new THREE.Matrix4().multiplyMatrices(M, o.matrixWorld);
      const pos = g.attributes.position, idx = g.index ? g.index.array : null;
      const count = idx ? idx.length : pos.count;
      const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 0; i < count; i += 3) {
        for (let k = 0; k < 3; k++) P[k].fromBufferAttribute(pos, idx ? idx[i + k] : i + k).applyMatrix4(world);
        // Any corner inside the radius keeps the triangle: the road is built
        // from long strips, and cutting by centre would drop most of them.
        if (!P.some((q) => Math.hypot(q.x, q.z) <= RADIUS)) continue;
        const tri = { position: g.attributes.position };
        for (let k = 0; k < 3; k++) {
          const v = idx ? idx[i + k] : i + k;
          for (const a of attrs) {
            const at = g.attributes[a];
            if (a === "position") arrays[a].push(P[k].x, P[k].y, P[k].z);
            else if (a === "normal") { const nv = new THREE.Vector3().fromBufferAttribute(at, v).transformDirection(world); arrays[a].push(nv.x, nv.y, nv.z); }
            else for (let j = 0; j < at.itemSize; j++) arrays[a].push(at.array[v * at.itemSize + j]);
          }
        }
        n++;
      }
    } else return;
    if (n) finish(o, arrays, attrs, n);
  });
  if (!group.children.length) throw new Error("no road meshes found near that point");
  group.traverse((o) => { o.userData = {}; });
  const out = new THREE.Scene();
  out.add(group);
  const buf = await new window.__grnGLTFExporter().parseAsync(out, { binary: true, onlyVisible: true, embedImages: true, maxTextureSize: 2048 });
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { b64: btoa(s), bytes: bytes.length, tris: Math.round(tris), parts };
}, [S, RADIUS]);
writeFileSync(`${OUT}/glb/road.glb`, Buffer.from(r.b64, "base64"));
console.log(`  road  ${(r.bytes / 1e6).toFixed(2)} MB  ${r.tris} tris  ${JSON.stringify(r.parts)}`);
await browser.close();
console.log(`road section -> ${OUT}/glb/road.glb`);
