// The game's street round a point on the lap, at night, exported out of the
// running game as ONE glTF binary for tools/blender/render_game.py.
//
//   npm run dev
//   node tools/shots/export-scene.mjs [--out press/renders/scene] [--s 2400]
//       [--radius 450] [--far 1600] [--tex 2048] [--census]
//
// Writes <out>/glb/scene.glb and <out>/scene.json.
//
// WHAT IS IN THE FILE
//
// Everything a camera standing on the road would see: the carriageway and its
// paint, kerbs, rails, footways, the walkway and the beach, lamp columns and
// their lenses, palms, planting, signs and signals, the city's buildings with
// their lit windows, the flyovers and the landmarks, the ground and the sea.
// Everything is baked into plain meshes in the frame tools/shots/export-road.mjs
// set: the lap point at --s is the origin, the direction of travel is file -Z
// (Blender +Y), the right of travel is +X, up is +Y, metres.
//
// Two distances. --radius is for the dense street furniture and the lap-long
// ribbons, which are cut to a square of that half-size. --far is for what makes
// a skyline (the city's blocks, landmarks, flyovers, the lamp line down the
// road, the ground and the sea), kept whole out to it.
//
// WHAT IS LEFT OUT, AND WHY
//
// The cars, the traffic and the people; the sky dome, the stars and the moon's
// disc; the rain and the particles; every light; and every glow the game paints
// instead of lighting: lamp pools, cones, coronas and glints, the wet-road
// streaks, the signal halos. Those are additive planes, points or shader-only
// materials that mean something only in the game's own renderer. Blender gets
// the facts instead (scene.json: each lamp head and the point it lights, the
// night sky's colours, the haze, the moon) and builds real lights from them.
//
// THREE THINGS THIS MUST GET RIGHT, WHICH THE OTHER EXPORTERS DO NOT
//
// 1. NIGHT. The game boots on the real clock in Kuwait, and the other export
//    tools never set the hour, so a file made in Kuwait's daytime carries every
//    lamp lens, lit window and sign at strength 0. This pins the night, winds
//    the world's clock to zero (the beacons, the signals and the lamp hum all
//    hang off it) and refuses to go on unless the lamps and windows are lit.
// 2. THE FACADES. The window grid's size and each building's own pattern of
//    lit panes are made in a vertex shader from the instance matrix and a
//    per-instance seed (src/game/facadeSkin.ts); the wall between the windows
//    is a second shader layer. A glTF carries neither. So the UVs are worked
//    out here exactly as the shader does, the wall and trim tones are written
//    per building as vertex attributes (_WALL, _TRIM), and the roughness map,
//    whose R and B channels are the wall and opaque masks, rides out untouched
//    as the occlusion texture. render_game.py rebuilds the wall from those.
// 3. HIDDEN INSTANCES. A lamp or a sign that cannot stand keeps its slot with
//    a zero-scale matrix. Baked blindly that is a degenerate lump at the world
//    origin; these are skipped.
import { chromium } from "playwright-core";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const OUT = arg("out", "press/renders/scene");
const S = Number(arg("s", "2400"));
const RADIUS = Number(arg("radius", "450"));
const FAR = Number(arg("far", "1600"));
const TEX = Number(arg("tex", "2048"));
const CENSUS = process.argv.includes("--census");
const BASE = process.env.BASE ?? "http://127.0.0.1:3014";
if (![S, RADIUS, FAR, TEX].every(Number.isFinite) || RADIUS <= 0 || FAR < RADIUS) {
  console.error("--s, --radius, --far and --tex are numbers, and --far is at least --radius"); process.exit(2);
}
mkdirSync(`${OUT}/glb`, { recursive: true });

// three's exporter, made global (see tools/shots/export-cars.mjs for why).
const require = createRequire(import.meta.url);
const exporterSrc = readFileSync(require.resolve("three/examples/jsm/exporters/GLTFExporter.js"), "utf8");
const importBlock = exporterSrc.match(/^import \{([\s\S]*?)\} from 'three';\s*$/m);
if (!importBlock) { console.error("GLTFExporter.js no longer has the single import block this rewrites"); process.exit(2); }
const exporterGlobal = exporterSrc
  .replace(importBlock[0], `const {${importBlock[1]}} = window.__grnThree;`)
  .replace(/^export \{ GLTFExporter \};\s*$/m, "window.__grnGLTFExporter = GLTFExporter;");

const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
const PW = process.env.PLAYWRIGHT_BROWSERS_PATH;
const exe = [process.env.CHROME_PATH, PW && `${PW}/chromium/chrome-linux/chrome`, PW && `${PW}/chromium`,
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/opt/pw-browsers/chromium"].filter(Boolean).find((p) => existsSync(p) && isFile(p));
if (!exe) { console.error("no Chromium: set CHROME_PATH"); process.exit(2); }

const T0 = Date.now();
const secs = () => ((Date.now() - T0) / 1000).toFixed(0);
const boot = async () => {
  const browser = await chromium.launch({
    executablePath: exe,
    args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 520 }, bypassCSP: true });
  // The fixed build names its files under its own prefix; this box serves them, the live site does not have them yet.
  await page.route(/^https:\/\/www\.nightracergame\.com\//, async (r) => { const u = new URL(r.request().url()); const a = await fetch(BASE + u.pathname + u.search).catch(() => null); if (!a) return r.abort(); await r.fulfill({ status: a.status, contentType: a.headers.get("content-type") ?? "", headers: { "access-control-allow-origin": "*" }, body: Buffer.from(await a.arrayBuffer()) }); });
  page.setDefaultTimeout(600000);
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
  // The exporter reports what it cannot write as console warnings; nothing else is worth the noise.
  page.on("console", (m) => { const t = m.text(); if (t.includes("GLTFExporter")) console.log("  page:", t.slice(0, 200)); });
  // A sign's paint function scales its canvas context by two and never resets it, and the game
  // repaints its sign textures once when its font promise settles (src/game/text.ts): the second
  // pass then draws at four times the size and the board shows one enlarged corner. Start every
  // whole-canvas clear from the identity transform, in this page only, so a repaint draws the
  // sign as it was meant. The game's source is not touched.
  await page.addInitScript(() => {
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (x, y, w, h) {
      if (x === 0 && y === 0 && w === this.canvas.width && h === this.canvas.height) this.setTransform(1, 0, 0, 1, 0, 0);
      return clear.call(this, x, y, w, h);
    };
  });
  await page.goto(`${BASE}/race`, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
    // Boot straight into the fixed night (settings.ts merges this over its defaults):
    // the default sky is the real clock in Kuwait.
    localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night", weather: "clear" }));
  });
  await page.reload({ waitUntil: "networkidle" });
  // The world paints its sign canvases the moment the engine is built, and most of them
  // (billboards, roundels, shop fascias) are never painted again. A face that has not
  // loaded by then is baked in as the fallback, with the Arabic unjoined. So every face
  // the page declares is loaded BEFORE the click, not waited for afterwards.
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
    await document.fonts.ready;
  });
  await page.click("text=START ENGINE");
  await page.waitForFunction(
    () => {
      const e = window.__grnEngine;
      return !!e && !!window.__grnThree && ["road", "cityBlocks", "street-columns", "palm-trunks"].every((n) => !!e.scene?.getObjectByName(n));
    },
    null,
    { timeout: 600000 }
  );
  return { browser, page };
};
let session;
try { session = await boot(); } catch (e) {
  console.log(`boot failed (${String(e.message ?? e).split("\n")[0].slice(0, 120)}); trying once more`);
  session = await boot();
}
const { browser, page } = session;
console.log(`booted in ${secs()} s`);
await page.setViewportSize({ width: 80, height: 60 });
await page.addScriptTag({ content: exporterGlobal });
if (!(await page.evaluate(() => typeof window.__grnGLTFExporter === "function"))) {
  console.error("the exporter did not load in the page"); await browser.close(); process.exit(2);
}

// The file leaves the page in slices. One base64 string for the whole file is how the other
// exporters do it, and it is proven only for 7 to 11 MB cars: a scene is several times that,
// and a failure would show only at the very end of the bake.
const PART = `${OUT}/glb/scene.glb.part`;
let received = 0;
writeFileSync(PART, "");
await page.exposeFunction("__grnWriteChunk", (b64) => {
  const buf = Buffer.from(b64, "base64");
  appendFileSync(PART, buf);
  received += buf.length;
  return received;
});

const r = await page.evaluate(async ({ S, RADIUS, FAR, TEX, CENSUS }) => {
  const THREE = window.__grnThree;
  const e = window.__grnEngine;
  const scene = e.scene, world = e.world, track = e.track;
  const V3 = THREE.Vector3;
  const t0 = performance.now();

  // ------------------------------------------------------------------ night
  // Pause, and stop the engine's own frame loop: setPaused only stops update(),
  // the loop goes on rendering, and React can un-pause behind a tool's back.
  e.skipCinematic?.();
  e.setPaused(true);
  if (e.raf) cancelAnimationFrame(e.raf);
  e.setSky("night");
  try { e.setWeather?.("clear"); } catch { /* the setting is already clear */ }
  world.setWetness?.(0);
  world.setRain?.(0);
  // The world's clock drives the beacons, the signals' aspects, the lamp hum and the sea's
  // drift. It has run for however long the boot took; wind it back to zero so two exports
  // are the same file. tick() is the only thing that writes the lens strength (8.0 x the
  // lamp level), so it has to run AFTER the night is set.
  const stars = (world.skyFollowers ?? []).find((o) => o.name === "stars");
  const clock = stars?.material?.uniforms?.uTime?.value;
  world.tick(Number.isFinite(clock) ? -clock : 0);
  // Sign canvases repaint when the web fonts land; before that the Arabic is unjoined.
  if (document.fonts?.ready) await document.fonts.ready;
  await new Promise((res) => setTimeout(res, 1500));
  scene.updateMatrixWorld(true);

  const blocks = scene.getObjectByName("cityBlocks");
  const facadeMat = Array.isArray(blocks.material) ? blocks.material[0] : blocks.material;
  const lampMat = world.probe?.lampMat ?? null;
  const night = {
    hour: e.timeHours, timeReal: e.timeReal, timeCycling: e.timeCycling,
    lampLevel: world.lampLevel(), lensStrength: lampMat?.emissiveIntensity ?? null, windowStrength: facadeMat?.emissiveIntensity ?? null,
    worldClock: stars?.material?.uniforms?.uTime?.value ?? null,
  };
  if (!(night.lampLevel > 0.999) || !(night.lensStrength > 7.4 && night.lensStrength < 8.6) || !(Math.abs(night.windowStrength - 1.15) < 0.02) || night.timeReal || night.timeCycling)
    throw new Error(`the scene is not in its fixed night: ${JSON.stringify(night)}`);

  // ------------------------------------------------------------------ frame
  // export-road.mjs's frame, to the letter: the centreline point at S is the origin and
  // the 6 m chord ahead is file -Z, so the lanes stay at x = -5.25, -1.75, 1.75, 5.25.
  const c = new V3(), ahead = new V3();
  track.pointAt(S, c);
  track.pointAt(S + 6, ahead);
  const dir = ahead.clone().sub(c).setY(0).normalize();
  const yaw = Math.atan2(dir.x, dir.z);
  const M = new THREE.Matrix4().makeRotationY(Math.PI - yaw).multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z));
  // glTF (x, y, z) arrives in Blender as (x, -z, y). Everything in the JSON is in Blender's axes.
  const bl = (v) => [+v.x.toFixed(4), +(-v.z).toFixed(4), +v.y.toFixed(4)];
  const toFrame = (v) => v.clone().applyMatrix4(M);
  const dirFrame = (v) => v.clone().transformDirection(M);

  // ------------------------------------------------------------- what is out
  const skip = new Set();
  const out = (o) => { if (o && o.isObject3D) skip.add(o); };
  out(e.playerMesh);
  for (const g of e.carGroups ?? []) out(g);
  out(e.rival?.mesh);
  for (const t of e.traffic ?? []) out(t?.mesh);
  for (const rm of e.remotes?.values?.() ?? []) out(rm?.mesh);
  out(scene.getObjectByName("racers"));
  out(scene.getObjectByName("spectators"));
  for (const l of e.lampLights ?? []) { out(l); out(l.target); }
  out(world.moonLight?.target);
  for (const fx of e.fxPools ?? []) out(fx?.points);
  out(e.streaks);
  out(e.skidMesh);
  out(e.cubeCam);
  for (const o of world.skyFollowers ?? []) out(o);
  for (const o of world.probe?.hide ?? []) out(o);

  const omitted = {};
  const omit = (why, o) => { (omitted[why] ??= { count: 0, names: [] }).count++; const n = o?.name; if (n && omitted[why].names.length < 12 && !omitted[why].names.includes(n)) omitted[why].names.push(n); };
  const pointLights = [];
  const kept = [];
  // A walk that can prune: three's traverse cannot, and a skipped car must take its lamps,
  // beams and decals with it.
  const walk = (o) => {
    if (skip.has(o)) { omit("engine: cars, people, sky, particles", o); return; }
    if (!o.visible) { omit("invisible", o); return; }
    if (o.isLight) {
      // The flyovers' under-deck lights are real lights in the game too: described, not exported.
      if (o.isPointLight) {
        const p = toFrame(new V3().setFromMatrixPosition(o.matrixWorld));
        if (Math.hypot(p.x, p.z) <= FAR) pointLights.push({ at: bl(p), color: [o.color.r, o.color.g, o.color.b].map((v) => +v.toFixed(4)), intensity: o.intensity, distance: o.distance, decay: o.decay, parent: o.parent?.name ?? "" });
      }
      omit("light", o); return;
    }
    if (o.isCamera) { omit("camera", o); return; }
    if (o.isPoints || o.isLine || o.isSprite) { omit("points, lines and sprites", o); return; }
    if (o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (o.userData?.skyOffset) omit("sky follower", o);
      else if (mats.some((m) => !m || m.isShaderMaterial)) omit("shader-only material (cones, sky)", o);
      else if (mats.some((m) => m.blending === THREE.AdditiveBlending)) omit("additive glow (pools, streaks, halos)", o);
      else kept.push(o);
    }
    for (const k of o.children) walk(k);
  };
  walk(scene);

  // --------------------------------------------------------------- naming
  // Most of the world has no names. A mesh takes its own, or the nearest named group's,
  // or one this file can prove: the ground and the sea by their size, the lens by its material.
  const groupIds = new Map();
  const nameOf = (o) => {
    const gp = o.geometry?.parameters;
    if (lampMat && (o.material === lampMat)) return "street-lamp-lens";
    if (o.name) return o.name;
    // The signals' lenses: unlit spheres coloured per instance (red, amber, green or dark).
    if (o.isInstancedMesh && o.instanceColor && o.material?.isMeshBasicMaterial) return "signal-lens";
    if (gp && gp.width === 8000 && gp.height === 8000) return "ground";
    if (gp && gp.width === 3300 && gp.height === 5800) return "sea";
    for (let p = o.parent; p && p !== scene; p = p.parent) if (p.name) return p.name;
    // An unnamed top-level group is a landmark or a prop cluster: one stable id each.
    let top = o;
    while (top.parent && top.parent !== scene) top = top.parent;
    if (top !== o) {
      if (!groupIds.has(top)) groupIds.set(top, `group-${String(groupIds.size + 1).padStart(3, "0")}`);
      return groupIds.get(top);
    }
    return o.isInstancedMesh ? "prop" : "mesh";
  };
  const FAR_KINDS = /^(city|street-columns$|street-lamp-lens$|flyover|canal-bridge|liberationTower|alHamraTower|group-)/;

  // -------------------------------------------------------------- facades
  // The four meshes that wear the window skin (facadeSkin.ts). Their per-building
  // numbers, read live: the masonry family and seed, the palette tint, the tones.
  const skin = facadeMat?.userData?.grnMasonry ?? null;
  const TILE_X = 39, TILE_Y = 85;            // world.ts FACADE_TILE_M: 13 bays by 25 floors
  const SHADE_MAX = 1.5;                      // masonry.ts FACADE_SHADE_MAX: K = B x this
  const fr = Math.fround;
  const fract = (x) => x - Math.floor(x);
  const famStats = [];
  if (skin) {
    const img = skin.albedo.image, n = img.width, layers = img.depth, d = img.data;
    const s2l = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    for (let L = 0; L < layers; L++) {
      let rr = 0, gg = 0, bb = 0, aa = 0;
      const base = L * n * n * 4;
      for (let i = 0; i < n * n; i++) { rr += s2l(d[base + i * 4]); gg += s2l(d[base + i * 4 + 1]); bb += s2l(d[base + i * 4 + 2]); aa += d[base + i * 4 + 3] / 255; }
      famStats.push({ mean: [rr / (n * n), gg / (n * n), bb / (n * n)], alpha: aa / (n * n) });
    }
  }
  const tones = (family, seed) => {
    const u = skin.uniforms, f = Math.max(0, Math.min(3, Math.round(family)));
    const a = u.grnTintA.value[f], b = u.grnTintB.value[f], g = u.grnGain.value, tr = u.grnTrim.value[f], st = famStats[f];
    const tone = [a.x + (b.x - a.x) * seed, a.y + (b.y - a.y) * seed, a.z + (b.z - a.z) * seed].map((v) => v * g);
    const k = 0.8 + 0.4 * st.alpha;
    return { wall: [st.mean[0] * tone[0], st.mean[1] * tone[1], st.mean[2] * tone[2]], trim: [tr.x * k * tone[0], tr.y * k * tone[1], tr.z * k * tone[2]] };
  };

  // ------------------------------------------------------------ materials
  // One clean standard material per source material: only what a glTF can say, named,
  // with no userData (the exporter would write it out as extras, textures and all).
  const matOut = new Map();
  const matNames = new Set();
  const materials = [];
  const uniqueName = (base, set) => { let n = base, k = 2; while (set.has(n)) n = `${base}-${k++}`; set.add(n); return n; };
  const cloneMat = (m, kind, withColor) => {
    const key = `${m.uuid}|${withColor ? 1 : 0}`;
    if (matOut.has(key)) return matOut.get(key);
    const isFacade = !!m.userData?.grnMasonry;
    const isLens = m === lampMat;
    let k;
    if (m.isMeshBasicMaterial) {
      // Unlit in the game (the signals' lenses, coloured per instance). Left as it is it
      // would reach Blender as emission only the camera sees: a real emitter instead,
      // whose colour render_game.py takes from the vertex colour.
      k = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: m.color.clone(), emissiveMap: m.map ?? null, emissiveIntensity: 1, roughness: 0.4, metalness: 0,
        transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side });
    } else {
      k = new THREE.MeshStandardMaterial({
        color: m.color.clone(), map: m.map ?? null,
        roughness: m.roughness ?? 1, metalness: m.metalness ?? 0, roughnessMap: m.roughnessMap ?? null, metalnessMap: m.metalnessMap ?? null,
        normalMap: m.normalMap ?? null, emissive: (m.emissive ?? new THREE.Color(0)).clone(), emissiveMap: m.emissiveMap ?? null,
        emissiveIntensity: m.emissiveIntensity ?? 1, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side,
      });
      if (m.normalMap && m.normalScale) k.normalScale.copy(m.normalScale);
    }
    // The lens hums between 7.5 and 8.5 with the world's clock, and the paint probe turns it up
    // while it draws; the authored figure is 8.0.
    if (isLens) k.emissiveIntensity = 8.0;
    // The aircraft beacons pulse between 0.25 and 3.0 off the same clock, each out of phase:
    // at clock zero the Kuwait Towers' sits at its dimmest. Lit, on the copy.
    const em = m.emissive;
    const isBeacon = !m.isMeshBasicMaterial && !m.emissiveMap && em && em.r > 0.9 && em.g < 0.06 && em.b < 0.06 && m.emissiveIntensity <= 3.05;
    if (isBeacon) k.emissiveIntensity = 2.5;
    // The roughness map's R and B are the wall and opaque masks. The exporter rebuilds a
    // metal-roughness image from G alone; as the occlusion texture the same canvas leaves whole.
    if (isFacade && m.roughnessMap) { k.aoMap = m.roughnessMap; k.aoMapIntensity = 0; }
    k.vertexColors = !!withColor;
    k.name = uniqueName(isFacade ? "facade" : isLens ? "lamp-lens" : m.isMeshBasicMaterial ? `${kind}-unlit` : (m.name || kind), matNames);
    k.userData = {};
    matOut.set(key, k);
    const lit = (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0) || m.isMeshBasicMaterial;
    materials.push({
      name: k.name, role: isFacade ? "facade" : isLens ? "lamp-lens" : m.isMeshBasicMaterial ? "unlit" : isBeacon ? "beacon" : "surface", firstUser: kind,
      color: [k.color.r, k.color.g, k.color.b].map((v) => +v.toFixed(4)), roughness: +k.roughness.toFixed(3), metalness: +k.metalness.toFixed(3),
      emissive: lit ? [k.emissive.r, k.emissive.g, k.emissive.b].map((v) => +v.toFixed(4)) : null, emissiveStrength: lit ? +k.emissiveIntensity.toFixed(3) : 0,
      maps: { color: !!k.map, emissive: !!k.emissiveMap, roughness: !!k.roughnessMap, normal: !!k.normalMap, masks: !!k.aoMap },
      alpha: k.transparent ? "blend" : k.alphaTest > 0 ? "mask" : "opaque", doubleSided: k.side === THREE.DoubleSide,
      vertexColor: !!withColor, wasUnlit: !!m.isMeshBasicMaterial, shaderPatchLost: isFacade ? "masonry (rebuilt from _WALL, _TRIM and the masks)" : m.onBeforeCompile && m.onBeforeCompile.toString().length > 40 ? "onBeforeCompile" : "",
    });
    return k;
  };

  // The plain concrete the facade boxes' tops are given (the parapets' own colour).
  let roofMaterial = null;
  const roofMat = () => {
    if (roofMaterial) return roofMaterial;
    roofMaterial = new THREE.MeshStandardMaterial({ color: 0x8d9199, roughness: 0.92, metalness: 0, vertexColors: true });
    roofMaterial.name = uniqueName("facade-roof", matNames);
    materials.push({ name: roofMaterial.name, role: "surface", firstUser: "cityBlocks-roof", color: [roofMaterial.color.r, roofMaterial.color.g, roofMaterial.color.b].map((v) => +v.toFixed(4)), roughness: 0.92, metalness: 0,
      emissive: null, emissiveStrength: 0, maps: { color: false, emissive: false, roughness: false, normal: false, masks: false }, alpha: "opaque", doubleSided: false, vertexColor: true, wasUnlit: false, shaderPatchLost: "" });
    return roofMaterial;
  };

  // ---------------------------------------------------------------- baking
  class Soup {
    constructor(withUv, withColor, withTones) { this.p = []; this.n = []; this.uv = withUv ? [] : null; this.c = withColor ? [] : null; this.w = withTones ? [] : null; this.t = withTones ? [] : null; this.tris = 0; }
  }
  const inSquare = (x, z, half) => x >= -half && x <= half && z >= -half && z <= half;
  // Sutherland-Hodgman against the square |x|, |z| <= half, every attribute carried across the cut.
  const lerpV = (a, b, t) => ({ p: a.p.map((v, i) => v + (b.p[i] - v) * t), n: a.n, uv: a.uv && a.uv.map((v, i) => v + (b.uv[i] - v) * t), c: a.c && a.c.map((v, i) => v + (b.c[i] - v) * t) });
  const clipSquare = (poly, half) => {
    const planes = [[0, 1], [0, -1], [2, 1], [2, -1]];   // axis, sign: keep sign * p[axis] <= half
    for (const [ax, sg] of planes) {
      const res = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const da = half - sg * a.p[ax], db = half - sg * b.p[ax];
        if (da >= 0) res.push(a);
        if ((da >= 0) !== (db >= 0)) res.push(lerpV(a, b, da / (da - db)));
      }
      poly = res;
      if (poly.length < 3) return [];
    }
    return poly;
  };
  const emit = (soup, v) => {
    soup.p.push(v.p[0], v.p[1], v.p[2]);
    soup.n.push(v.n[0], v.n[1], v.n[2]);
    if (soup.uv) soup.uv.push(v.uv ? v.uv[0] : 0, v.uv ? v.uv[1] : 0);
    if (soup.c) soup.c.push(v.c ? v.c[0] : 1, v.c ? v.c[1] : 1, v.c ? v.c[2] : 1);
    if (soup.w) { soup.w.push(v.w[0], v.w[1], v.w[2]); soup.t.push(v.t[0], v.t[1], v.t[2]); }
  };
  const tmpP = new V3(), tmpN = new V3(), nm = new THREE.Matrix3();
  /**
   * Bake one index range of a geometry through `matrix` into `soup`.
   * tint: a colour to multiply in (an instance's). clipHalf: cut to the square, or 0 to keep whole.
   * facade: { sx, sy, sz, seed, wall, trim } to lay the window UVs the shader's way.
   */
  const bake = (soup, g, start, count, matrix, o) => {
    const pos = g.attributes.position, nor = g.attributes.normal, uvA = g.attributes.uv, colA = o.useVertexColor ? g.attributes.color : null;
    const idx = g.index ? g.index.array : null;
    nm.getNormalMatrix(matrix);
    const fac = o.facade;
    const vert = (k) => {
      tmpP.fromBufferAttribute(pos, k).applyMatrix4(matrix);
      const v = { p: [tmpP.x, tmpP.y, tmpP.z], n: [0, 1, 0], uv: null, c: null };
      let ox = 0, oy = 0, oz = 0;
      if (nor) {
        ox = nor.getX(k); oy = nor.getY(k); oz = nor.getZ(k);
        tmpN.set(ox, oy, oz).applyMatrix3(nm).normalize();
        v.n = [tmpN.x, tmpN.y, tmpN.z];
      }
      if (soup.uv && uvA) {
        let u = uvA.getX(k), w = uvA.getY(k);
        if (fac) {
          // facadeSkin.ts uvScaling() and vertexUv(), in the shader's own float width.
          const ax = Math.abs(ox), ay = Math.abs(oy);
          const sp = ay > 0.5 ? [fac.sx, fac.sz] : ax > 0.5 ? [fac.sz, fac.sy] : [fac.sx, fac.sy];
          const slackU = Math.max(13 - Math.ceil(fr(sp[0] / fr(2.74))), 0), slackV = Math.max(25 - Math.ceil(fr(sp[1] / fr(3.32))), 0);
          const pickU = Math.floor(fr(fract(fr(fr(fac.seed) * fr(127.1))) * (slackU + 1))), pickV = Math.floor(fr(fract(fr(fr(fac.seed) * fr(311.7))) * (slackV + 1)));
          u = u * (sp[0] / TILE_X) + pickU * (9 / 128);
          w = w * (sp[1] / TILE_Y) + pickV * (10 / 256);
        }
        v.uv = [u, w];
      }
      if (soup.c) {
        const t = o.tint;
        const cr = colA ? colA.getX(k) : 1, cg = colA ? colA.getY(k) : 1, cb = colA ? colA.getZ(k) : 1;
        v.c = [cr * (t ? t.r : 1), cg * (t ? t.g : 1), cb * (t ? t.b : 1)];
      }
      if (soup.w) { v.w = fac.wall; v.t = fac.trim; }
      return v;
    };
    const end = start + count;
    for (let i = start; i + 2 < end; i += 3) {
      // A facade box's top faces wear the window map in the game, where a low camera never
      // sees them: lit panes lying flat on a roof. Walls and tops are baked apart.
      if (o.faces && nor) { const top = Math.abs(nor.getY(idx ? idx[i] : i)) > 0.5; if ((o.faces === "tops") !== top) continue; }
      const a = vert(idx ? idx[i] : i), b = vert(idx ? idx[i + 1] : i + 1), d = vert(idx ? idx[i + 2] : i + 2);
      const h = o.clipHalf;
      if (!h || (inSquare(a.p[0], a.p[2], h) && inSquare(b.p[0], b.p[2], h) && inSquare(d.p[0], d.p[2], h))) {
        emit(soup, a); emit(soup, b); emit(soup, d); soup.tris++;
        continue;
      }
      // All three beyond one side: nothing of it is inside.
      if ((a.p[0] > h && b.p[0] > h && d.p[0] > h) || (a.p[0] < -h && b.p[0] < -h && d.p[0] < -h) || (a.p[2] > h && b.p[2] > h && d.p[2] > h) || (a.p[2] < -h && b.p[2] < -h && d.p[2] < -h)) continue;
      const poly = clipSquare([a, b, d], h);
      for (let k = 1; k + 1 < poly.length; k++) {
        const q = [poly[0], poly[k], poly[k + 1]];
        if (soup.w) for (const x of q) { x.w = fac.wall; x.t = fac.trim; }
        emit(soup, q[0]); emit(soup, q[1]); emit(soup, q[2]); soup.tris++;
      }
    }
  };

  const outScene = new THREE.Scene();
  const nodeNames = new Set();
  const nodes = [];
  const buildings = [];
  const finish = (soup, kind, mat, info) => {
    if (!soup.tris) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(soup.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(soup.n, 3));
    if (soup.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(soup.uv, 2));
    if (soup.c) g.setAttribute("color", new THREE.Float32BufferAttribute(soup.c, 3));
    // Custom attributes leave as _WALL and _TRIM, which Blender keeps as mesh attributes.
    if (soup.w) { g.setAttribute("wall", new THREE.Float32BufferAttribute(soup.w, 3)); g.setAttribute("trim", new THREE.Float32BufferAttribute(soup.t, 3)); }
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = uniqueName(kind, nodeNames);
    mesh.userData = {};
    outScene.add(mesh);
    g.computeBoundingBox();
    const bb = g.boundingBox;
    nodes.push({ name: mesh.name, kind, material: mat.name, triangles: soup.tris, ...info,
      min: bl(new V3(bb.min.x, bb.min.y, bb.max.z)), max: bl(new V3(bb.max.x, bb.max.y, bb.min.z)) });
  };

  const im = new THREE.Matrix4(), W = new THREE.Matrix4(), col = new THREE.Color(), sc = new V3(), origin = new V3();
  const box = new THREE.Box3();
  for (const o of kept) {
    const g = o.geometry;
    if (!g?.attributes?.position) continue;
    const kind = nameOf(o);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const ranges = (g.groups && g.groups.length && mats.length > 1)
      ? g.groups.map((gr) => ({ start: gr.start, count: gr.count, mat: mats[gr.materialIndex] ?? mats[0] }))
      : [{ start: 0, count: g.index ? g.index.count : g.attributes.position.count, mat: mats[0] }];
    const hasUv = !!g.attributes.uv;
    if (o.isInstancedMesh) {
      const limit = FAR_KINDS.test(kind) ? FAR : RADIUS;
      const isFacade = !!mats[0].userData?.grnMasonry && !!skin;
      const seedA = isFacade ? g.getAttribute("grnMasonry") : null;
      const useVC = mats.some((m) => m.vertexColors) && !!g.attributes.color;
      const withColor = !!o.instanceColor || useVC;
      for (const rg of ranges) {
        const soup = new Soup(hasUv, withColor, isFacade);
        const tops = isFacade ? new Soup(false, true, false) : null;
        let keptN = 0, hiddenN = 0;
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, im);
          sc.set(Math.hypot(im.elements[0], im.elements[1], im.elements[2]), Math.hypot(im.elements[4], im.elements[5], im.elements[6]), Math.hypot(im.elements[8], im.elements[9], im.elements[10]));
          // A slot that cannot stand is kept with a zero scale.
          if (sc.x < 1e-6 || sc.y < 1e-6 || sc.z < 1e-6) { hiddenN++; continue; }
          W.multiplyMatrices(M, o.matrixWorld).multiply(im);
          origin.setFromMatrixPosition(W);
          // A block is tested by its footprint, not its corner: the origin less its own half-size.
          const reach = isFacade || /^city/.test(kind) ? Math.max(sc.x, sc.z) * 0.75 : 0;
          if (Math.max(Math.abs(origin.x), Math.abs(origin.z)) - reach > limit) continue;
          let tint = null, facade = null;
          if (o.instanceColor) { o.getColorAt(i, col); tint = { r: col.r, g: col.g, b: col.b }; }
          if (isFacade) {
            const family = seedA ? seedA.getX(i) : 0, seed = seedA ? seedA.getY(i) : 0;
            facade = { sx: sc.x, sy: sc.y, sz: sc.z, seed, ...tones(family, seed) };
            if (kind === "cityBlocks" || kind === "cityDrums")
              buildings.push({ mesh: kind, index: i, at: bl(origin), size: [+sc.x.toFixed(2), +sc.z.toFixed(2), +sc.y.toFixed(2)], family: Math.round(family), seed: +seed.toFixed(6),
                tint: tint ? [tint.r, tint.g, tint.b].map((v) => +v.toFixed(4)) : null, dist: +Math.hypot(origin.x, origin.z).toFixed(1) });
          }
          bake(soup, g, rg.start, rg.count, W, { tint, facade, clipHalf: 0, useVertexColor: useVC, faces: isFacade ? "walls" : null });
          if (tops) bake(tops, g, rg.start, rg.count, W, { tint, facade: null, clipHalf: 0, useVertexColor: false, faces: "tops" });
          keptN++;
        }
        finish(soup, kind, cloneMat(rg.mat, kind, withColor), { from: "instances", kept: keptN, of: o.count, hidden: hiddenN, limit });
        if (tops) finish(tops, `${kind}-roof`, roofMat(), { from: "instances", kept: keptN, of: o.count, hidden: hiddenN, limit });
      }
      continue;
    }
    // A plain mesh: a lap-long ribbon or a giant plane is cut to the square; a compact
    // object is kept whole if its middle is inside the far distance.
    W.multiplyMatrices(M, o.matrixWorld);
    if (!g.boundingBox) g.computeBoundingBox();
    box.copy(g.boundingBox).applyMatrix4(W);
    const ext = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    const useVC = mats.some((m) => m.vertexColors) && !!g.attributes.color;
    const big = ext > 400;
    const half = big ? (kind === "ground" || kind === "sea" ? FAR : RADIUS) : 0;
    if (!big) {
      const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
      if (Math.max(Math.abs(cx), Math.abs(cz)) - ext / 2 > FAR) { omit("beyond the far distance", o); continue; }
    }
    for (const rg of ranges) {
      const soup = new Soup(hasUv, useVC, false);
      bake(soup, g, rg.start, rg.count, W, { tint: null, facade: null, clipHalf: half, useVertexColor: useVC });
      finish(soup, kind, cloneMat(rg.mat, kind, useVC), { from: big ? "ribbon, cut" : "object", limit: big ? half : FAR });
    }
  }

  // ------------------------------------------------------------------ lamps
  // Every lit head, from the game's own list (the centre of each lens's underside) and
  // the point on the road it lights; checked against the lens instances themselves.
  const lamps = [];
  const heads = world.streetLamps ?? [], pools = world.streetLampPools ?? [];
  for (let k = 0; k < heads.length; k++) {
    const h = toFrame(heads[k]), p = toFrame(pools[k]);
    if (Math.max(Math.abs(h.x), Math.abs(h.z)) > FAR) continue;
    lamps.push({ k, head: bl(h), pool: bl(p), side: h.x >= 0 ? 1 : -1, dist: +Math.hypot(h.x, h.z).toFixed(1) });
  }
  let lensCheck = null;
  {
    let lens = null;
    scene.traverse((o) => { if (o.isInstancedMesh && lampMat && o.material === lampMat) lens = o; });
    if (lens) {
      lens.geometry.computeBoundingBox();
      const b = lens.geometry.boundingBox;
      const HEAD = new V3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2);
      let worst = 0, standing = 0;
      for (let i = 0; i < lens.count; i++) {
        lens.getMatrixAt(i, im);
        if (Math.abs(im.elements[0]) + Math.abs(im.elements[5]) < 1e-4) continue;
        standing++;
        const h = HEAD.clone().applyMatrix4(W.multiplyMatrices(lens.matrixWorld, im));
        let best = Infinity;
        for (const q of heads) best = Math.min(best, h.distanceTo(q));
        worst = Math.max(worst, best);
      }
      lensCheck = { standing, listed: heads.length, worstMm: +(worst * 1000).toFixed(2) };
    }
  }

  // ------------------------------------------------------------ the night
  const rgb = (cc) => (cc ? [cc.r, cc.g, cc.b].map((v) => +v.toFixed(5)) : null);
  const sky = (world.skyFollowers ?? []).find((o) => o.name === "sky");
  const skyUniforms = {};
  for (const [k, u] of Object.entries(sky?.material?.uniforms ?? {})) {
    const v = u.value;
    if (typeof v === "number") skyUniforms[k] = +v.toFixed(5);
    else if (v?.isColor) skyUniforms[k] = rgb(v);
    else if (v?.isVector3) skyUniforms[k] = [v.x, v.y, v.z].map((x) => +x.toFixed(5));
  }
  const keyDir = world.moonLight?.userData?.keyDir;
  const env = {
    sky: skyUniforms,
    fog: scene.fog ? { color: rgb(scene.fog.color), density: scene.fog.density ?? null, kind: scene.fog.isFogExp2 ? "exp2" : "linear" } : null,
    moon: world.moonLight ? { color: rgb(world.moonLight.color), intensity: world.moonLight.intensity, toward: keyDir ? bl(dirFrame(keyDir)) : null } : null,
    fill: world.fillLight ? { color: rgb(world.fillLight.color), intensity: world.fillLight.intensity } : null,
    hemisphere: world.hemiLight ? { sky: rgb(world.hemiLight.color), ground: rgb(world.hemiLight.groundColor), intensity: world.hemiLight.intensity } : null,
  };

  // ------------------------------------------------------------- the road
  const centreline = [];
  const pt = new V3(), tg = new V3();
  for (let ds = -RADIUS; ds <= RADIUS + 1e-6; ds += 2) {
    track.pointAt(S + ds, pt);
    track.tangentAt(S + ds, tg);
    const p = toFrame(pt), t = dirFrame(tg);
    centreline.push([ds, +p.x.toFixed(3), +(-p.z).toFixed(3), +t.x.toFixed(5), +(-t.z).toFixed(5), +track.halfWidthAt(S + ds).toFixed(2)]);
  }
  const landmarks = [];
  for (const [id, sAt] of Object.entries(window.__grnLandmarks ?? {})) {
    if (!Number.isFinite(sAt)) continue;
    track.pointAt(sAt, pt);
    const p = toFrame(pt);
    landmarks.push({ id, s: sAt, roadPoint: bl(p), dist: +Math.hypot(p.x, p.z).toFixed(0) });
  }
  const groups = [];
  for (const [top, id] of groupIds) {
    box.setFromObject(top).applyMatrix4(M);
    const cc = box.getCenter(new V3()), sz = box.getSize(new V3());
    groups.push({ id, centre: bl(cc), size: [+sz.x.toFixed(1), +sz.z.toFixed(1), +sz.y.toFixed(1)], dist: +Math.hypot(cc.x, cc.z).toFixed(0) });
  }
  const census = [150, 300, 600, 1000, FAR].map((d) => {
    const inside = buildings.filter((b) => b.dist <= d);
    return { within: d, buildings: inside.length, tallest: inside.length ? Math.max(...inside.map((b) => b.size[2])) : 0, nearest: inside.length ? Math.min(...inside.map((b) => b.dist)) : null };
  });

  const meta = {
    s: S, radius: RADIUS, far: FAR, lap: track.length, night,
    frame: { axes: "Blender: x right of travel, y along travel, z up, metres. A glTF point (x, y, z) is (x, -z, y) here.", worldOrigin: [c.x, c.y, c.z], yaw, roadZ: 0.02, lanes: [-5.25, -1.75, 1.75, 5.25], halfWidth: track.halfWidthAt(S) },
    centreline: { columns: ["ds", "x", "y", "tx", "ty", "halfWidth"], rows: centreline },
    lamps: { spec: { lensColor: lampMat ? rgb(lampMat.emissive) : null, lensStrength: 8.0, light: [0.807, 0.871, 1.0], coneRad: 1.13, penumbra: 0.5, spacing: 42, mount: 12.0 }, heads: lamps, check: lensCheck },
    pointLights, env, landmarks, groups, census,
    facade: skin ? { tile: [TILE_X, TILE_Y], shadeMax: SHADE_MAX, oldWall: [skin.uniforms.grnOldWall.value.x, skin.uniforms.grnOldWall.value.y, skin.uniforms.grnOldWall.value.z], gain: skin.uniforms.grnGain.value,
      masks: "the facade material's occlusion texture: R = wall field, B x shadeMax = opaque coverage x shade", families: famStats.map((f) => ({ mean: f.mean.map((v) => +v.toFixed(5)), alpha: +f.alpha.toFixed(4) })) } : null,
    materials, nodes, buildings, omitted,
    totals: { triangles: nodes.reduce((a, n) => a + n.triangles, 0), nodes: nodes.length, materials: materials.length },
    seconds: { bake: +((performance.now() - t0) / 1000).toFixed(1) },
  };
  if (CENSUS) return { meta, bytes: 0 };
  if (!nodes.length) throw new Error("nothing was kept: the walk found no meshes");

  const t1 = performance.now();
  const buf = await new window.__grnGLTFExporter().parseAsync(outScene, { binary: true, onlyVisible: true, maxTextureSize: TEX });
  meta.seconds.gltf = +((performance.now() - t1) / 1000).toFixed(1);
  const bytes = new Uint8Array(buf);
  const CH = 6 * 1024 * 1024;
  for (let off = 0; off < bytes.length; off += CH) {
    const sub = bytes.subarray(off, Math.min(off + CH, bytes.length));
    let s = "";
    for (let i = 0; i < sub.length; i += 0x8000) s += String.fromCharCode.apply(null, sub.subarray(i, i + 0x8000));
    await window.__grnWriteChunk(btoa(s));
  }
  return { meta, bytes: bytes.length };
}, { S, RADIUS, FAR, TEX, CENSUS });
await browser.close();

const m = r.meta;
const table = (rows) => { for (const row of rows) console.log("  " + row); };
console.log(`\nnight: hour ${m.night.hour}, lamp level ${m.night.lampLevel}, lens ${m.night.lensStrength?.toFixed(2)}, windows ${m.night.windowStrength}`);
console.log(`lamps: ${m.lamps.heads.length} heads inside ${FAR} m; lens check ${JSON.stringify(m.lamps.check)}`);
console.log("buildings: " + m.census.map((c) => `${c.buildings} within ${c.within} m (tallest ${c.tallest.toFixed ? c.tallest.toFixed(0) : c.tallest} m)`).join(", "));
const byKind = new Map();
for (const n of m.nodes) { const k = byKind.get(n.kind) ?? { tris: 0, nodes: 0, kept: 0, of: 0, from: n.from }; k.tris += n.triangles; k.nodes++; k.kept += n.kept ?? 0; k.of += n.of ?? 0; byKind.set(n.kind, k); }
console.log(`kept ${m.totals.triangles} triangles in ${m.totals.nodes} meshes, ${m.totals.materials} materials:`);
table([...byKind.entries()].sort((a, b) => b[1].tris - a[1].tris).map(([k, v]) => `${k.padEnd(26)} ${String(v.tris).padStart(8)} tris  ${v.from}${v.of ? `  ${v.kept} of ${v.of}` : ""}`));
console.log("left out:");
table(Object.entries(m.omitted).map(([why, v]) => `${String(v.count).padStart(5)}  ${why}${v.names.length ? `  (${v.names.join(", ")})` : ""}`));

if (CENSUS) {
  writeFileSync(`${OUT}/census-${S}.json`, JSON.stringify(m, null, 1) + "\n");
  console.log(`\ncensus only -> ${OUT}/census-${S}.json (${secs()} s)`);
  process.exit(0);
}

// ---------------------------------------------------------------- self-check
const fail = (msg) => { console.error(`FAILED: ${msg}`); process.exit(1); };
const file = readFileSync(PART);
if (received !== r.bytes || file.length !== r.bytes) fail(`the file is ${file.length} bytes, the page sent ${r.bytes}`);
if (file.readUInt32LE(0) !== 0x46546c67 || file.readUInt32LE(8) !== file.length) fail("not a whole GLB (magic or length)");
const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8"));
const problems = [];
if ((gltf.extensionsRequired ?? []).length) problems.push(`requires extensions: ${gltf.extensionsRequired.join(", ")}`);
for (const x of ["KHR_lights_punctual", "KHR_materials_unlit", "EXT_mesh_gpu_instancing"]) if ((gltf.extensionsUsed ?? []).includes(x)) problems.push(`uses ${x}`);
const names = new Set();
for (const n of gltf.nodes ?? []) { if (n.mesh === undefined) continue; if (!n.name || names.has(n.name)) problems.push(`node name missing or repeated: ${n.name}`); names.add(n.name); }
for (const mt of gltf.materials ?? []) {
  if (!mt.name) problems.push("a material has no name");
  if (mt.extras && Object.keys(mt.extras).length) problems.push(`material ${mt.name} carries extras`);
}
const strength = (role) => {
  const wanted = new Set(m.materials.filter((x) => x.role === role).map((x) => x.name));
  return (gltf.materials ?? []).filter((x) => wanted.has(x.name)).map((x) => x.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1);
};
const lens = strength("lamp-lens"), fac = strength("facade");
if (!lens.length || lens.some((v) => Math.abs(v - 8) > 0.01)) problems.push(`lamp lens strength ${JSON.stringify(lens)}, wanted 8`);
if (!fac.length || fac.some((v) => Math.abs(v - 1.15) > 0.02)) problems.push(`facade window strength ${JSON.stringify(fac)}, wanted 1.15`);
const facadeNames = new Set(m.materials.filter((x) => x.role === "facade").map((x) => x.name));
if (!(gltf.materials ?? []).some((x) => facadeNames.has(x.name) && x.occlusionTexture)) problems.push("the facade lost its mask texture");
for (const mesh of gltf.meshes ?? []) for (const p of mesh.primitives) for (const a of Object.keys(p.attributes)) if (/^_GRN/.test(a)) problems.push(`a per-instance attribute leaked: ${a}`);
for (const k of ["road", "cityBlocks", "street-columns", "street-lamp-lens", "ground"]) if (!byKind.has(k)) problems.push(`nothing kept of ${k}`);
if (m.lamps.check && m.lamps.check.worstMm > 1) problems.push(`lamp heads differ from the lens instances by ${m.lamps.check.worstMm} mm`);
if (problems.length) { for (const p of problems) console.error(`  ${p}`); fail(`${problems.length} problem(s) in the file; ${PART} is left for inspection`); }

renameSync(PART, `${OUT}/glb/scene.glb`);
m.file = { name: "glb/scene.glb", bytes: file.length, sha1: createHash("sha1").update(file).digest("hex"), images: (gltf.images ?? []).length, meshes: (gltf.meshes ?? []).length, extensionsUsed: gltf.extensionsUsed ?? [] };
m.seconds.total = +secs();
writeFileSync(`${OUT}/scene.json`, JSON.stringify(m) + "\n");
console.log(`\nscene -> ${OUT}/glb/scene.glb  ${(file.length / 1e6).toFixed(1)} MB, ${m.file.images} images, ${m.totals.triangles} triangles  (bake ${m.seconds.bake} s, glTF ${m.seconds.gltf} s, ${secs()} s in all)`);
console.log(`facts -> ${OUT}/scene.json`);
