// The game's date palms, exported out of the running game as glTF binaries —
// one per crown kind — for tools/blender/render_cars.py.
//
//   npm run dev
//   node tools/shots/export-palm.mjs [--out press/renders/palms]
//
// Writes <out>/glb/palm-<kind>.glb and <out>/palms.json (the records file
// render_cars.py reads with --cars). A palm in the game is two instanced
// meshes — palm-trunks and palm-crowns-<kind> — placed by palm.ts with the
// crown at the trunk's top; this builds ONE palm from the very same
// geometry and materials, at scale 1, with the crown translated to the
// trunk's top exactly as placePalms does for a tree of reference height.
//
// What the exporter cannot carry: the leaf shader patch (patchPalmLeafFragment)
// and the wind bend. The crown leaves as the opaque-with-alpha-test card
// geometry and its atlas texture; the bend attribute is dropped.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const OUT = arg("out", "press/renders/palms");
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
  () => !!window.__grnEngine && !!window.__grnThree && !!window.__grnEngine.scene?.getObjectByName("palm-trunks"),
  null,
  { timeout: 600000 }
);
await page.evaluate(() => { window.__grnEngine.skipCinematic?.(); window.__grnEngine.setPaused(true); });
await page.setViewportSize({ width: 80, height: 60 });
await page.addScriptTag({ content: exporterGlobal });
if (!(await page.evaluate(() => typeof window.__grnGLTFExporter === "function"))) {
  console.error("the exporter did not load in the page"); await browser.close(); process.exit(2);
}

const kinds = await page.evaluate(() =>
  window.__grnEngine.scene.children.filter((o) => o.name.startsWith("palm-crowns-")).map((o) => o.name.slice("palm-crowns-".length))
);
console.log(`palm kinds in the world: ${kinds.join(", ") || "none"}`);
const records = [];
for (const kind of kinds) {
  const r = await page.evaluate(async (kind) => {
    const THREE = window.__grnThree;
    const scene = window.__grnEngine.scene;
    const trunks = scene.getObjectByName("palm-trunks");
    const crowns = scene.getObjectByName(`palm-crowns-${kind}`);
    const trunkGeo = trunks.geometry.clone();
    trunkGeo.computeBoundingBox();
    const top = trunkGeo.boundingBox.max.y;
    const crownGeo = crowns.geometry.clone();
    if (crownGeo.getAttribute("grnBend")) crownGeo.deleteAttribute("grnBend");
    const group = new THREE.Group();
    group.name = `palm-${kind}`;
    const trunk = new THREE.Mesh(trunkGeo, trunks.material);
    trunk.name = "trunk";
    const crown = new THREE.Mesh(crownGeo, crowns.material);
    crown.name = "crown";
    crown.position.set(0, top, 0);
    group.add(trunk, crown);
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
    return { b64: btoa(s), bytes: bytes.length, tris: Math.round(tris), top };
  }, kind);
  const id = `palm-${kind}`;
  writeFileSync(`${OUT}/glb/${id}.glb`, Buffer.from(r.b64, "base64"));
  records.push({ id, name: `Date palm (${kind})`, ar: "نخلة", cls: "tree", price: 0, color: "#4a7a3a", finish: "gloss", style: "tree", kit: "street", lengthM: 1, stickerNumber: 0 });
  console.log(`  ${id.padEnd(12)} ${(r.bytes / 1e6).toFixed(2)} MB  ${r.tris} tris  trunk top ${r.top.toFixed(2)} m`);
}
writeFileSync(`${OUT}/palms.json`, JSON.stringify(records, null, 2) + "\n");
await browser.close();
console.log(`${records.length} palms -> ${OUT}/glb`);
