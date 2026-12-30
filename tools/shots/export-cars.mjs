// Every car in the catalogue, as the showroom sells it, exported out of
// the running game as a glTF binary — for tools/blender/render_cars.py.
//
//   npm run dev
//   node tools/shots/export-cars.mjs                 # all 17
//   node tools/shots/export-cars.mjs --only black-demon,falcon-720
//
// Writes press/renders/glb/<id>.glb and press/renders/cars.json (the
// catalogue record the render script labels each image from).
//
// WHY OUT OF THE GAME. A car here is not a model file: it is
// createCar() in src/game/cars.ts — nine Blender-lofted shells, the
// hero wheels, the driver, and some thousand lines of procedural trim,
// lamps, kit, paint and decals, with the paint, tint, livery and exhaust
// decided by src/game/mods.ts. The only way to get THE car, rather than
// an approximation of it, is to let the game build it and hand the
// result over. So this boots the game, asks the showroom for each
// record's factory build (window.__grnShowroom.tuneFor — the same call
// the menu's turntable makes, so Black Demon leaves with its titanium
// tips), builds it with the engine's own createCar, waits for the
// authored shells, wheels and driver to land, and serialises the group
// with three's GLTFExporter.
//
// WHAT IS STRIPPED, AND WHY. Everything the car carries for the game's
// renderer and not for a camera: the painted contact-shadow decal, the
// headlamp halo sprites, the additive tail-glow planes, the underglow.
// All of them are marked userData.noShadow — the same flag the length
// fit uses to ignore them — so that one flag is the rule.
//
// THE userData TRAP. The exporter serialises userData as glTF extras,
// and the car's userData holds live THREE objects (the wheel groups,
// the contact mesh, the body material) whose toJSON writes whole
// geometries and canvas textures as data URLs into the file: tens of
// megabytes of extras per car. userData is blanked on every object
// before the export; the car is disposed afterwards, so nothing needs
// putting back.
//
// GLTFExporter is not in the page (the game ships core three only). It
// is one ESM file importing a handful of names from 'three', so it is
// rewritten on the fly to read them off window.__grnThree and injected
// with addScriptTag — no bundler, no import map.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync, readFileSync, renameSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { slim } from "./slim-glb.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const ONLY = arg("only", "").split(",").filter(Boolean);
const OUT = arg("out", "press/renders");
// --set '{"wing":"wing-swan"}' fits aftermarket parts on top of the factory build, by
// overriding fields of the colours createCar is given; --suffix names the file
// (<id>-<suffix>.glb) and leaves cars.json alone, so the stock GLBs are never touched.
const SET = JSON.parse(arg("set", "{}"));
const SUFFIX = arg("suffix", "");
const FILE = (id) => (SUFFIX ? `${id}-${SUFFIX}` : id);
mkdirSync(`${OUT}/glb`, { recursive: true });
// cars.json is merged by id, never replaced: a --only run must not turn
// the 17-record file into a 2-record one and orphan the other GLBs.
const CARS_JSON = `${OUT}/cars.json`;
const records = new Map(
  (existsSync(CARS_JSON) ? JSON.parse(readFileSync(CARS_JSON, "utf8")) : []).map((r) => [r.id, r])
);
const saveRecords = () => writeFileSync(CARS_JSON, JSON.stringify([...records.values()], null, 2) + "\n");

// three's exporter, made global.
const require = createRequire(import.meta.url);
const exporterPath = require.resolve("three/examples/jsm/exporters/GLTFExporter.js");
const exporterSrc = readFileSync(exporterPath, "utf8");
const importBlock = exporterSrc.match(/^import \{([\s\S]*?)\} from 'three';\s*$/m);
if (!importBlock) { console.error("GLTFExporter.js no longer has the single import block this rewrites"); process.exit(2); }
const exporterGlobal = exporterSrc
  .replace(importBlock[0], `const {${importBlock[1]}} = window.__grnThree;`)
  .replace(/^export \{ GLTFExporter \};\s*$/m, "window.__grnGLTFExporter = GLTFExporter;");
if (!exporterGlobal.includes("window.__grnGLTFExporter")) { console.error("GLTFExporter.js export statement not found"); process.exit(2); }

// ---- the browser ----------------------------------------------------
//
// playwright-core brings no browser, so this has to find one; any
// Chromium-family browser drives it. It used to look in four places, all
// Linux-shaped, so on a stock Mac (Chrome in /Applications, or
// Playwright's build in ~/Library/Caches) it found none of them and
// exited "no chromium". Those four come first and in their old order, so
// nothing changes on a machine where one of them is there.
const HOME = homedir();
const PW = process.env.PLAYWRIGHT_BROWSERS_PATH;
const OS = process.platform;
/** A .app bundle is a directory; the binary is Contents/MacOS/<name>.
 *  Lets CHROME_PATH="/Applications/Google Chrome.app" work as typed. */
const appExe = (p) => (p && p.endsWith(".app") ? join(p, "Contents", "MacOS", basename(p, ".app")) : p);
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
/** Playwright's versioned installs under one cache root (chromium-1194,
 *  chromium-1200...), newest build first, each tried in every layout
 *  Playwright has used on this OS: Chromium.app in chrome-mac/ from the
 *  older releases, Chrome for Testing in chrome-mac-arm64/ and
 *  chrome-mac-x64/ in the one installed here (1.62). The host's own
 *  architecture first: an x64 build does run on Apple silicon, under
 *  Rosetta. */
function playwrightBuilds(root) {
  const prefix = { darwin: "chrome-mac", linux: "chrome-linux", win32: "chrome-win" }[OS];
  const exes = {
    darwin: ["Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "Chromium.app/Contents/MacOS/Chromium"],
    linux: ["chrome"],
    win32: ["chrome.exe"],
  }[OS];
  const ls = (d) => { try { return readdirSync(d); } catch { return []; } };
  if (!root || !prefix) return [];
  const out = [];
  const builds = ls(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => b.slice(9) - a.slice(9));
  for (const b of builds) {
    const dirs = ls(join(root, b)).filter((d) => d.startsWith(prefix))
      .sort((x, y) => y.includes(process.arch) - x.includes(process.arch));
    for (const d of dirs) for (const e of exes) out.push(join(root, b, d, e));
  }
  return out;
}
// Where `npx playwright-core install chromium` puts it when
// PLAYWRIGHT_BROWSERS_PATH is not set (and, for =0, inside the package).
const PW_CACHE = {
  darwin: join(HOME, "Library", "Caches", "ms-playwright"),
  linux: join(process.env.XDG_CACHE_HOME || join(HOME, ".cache"), "ms-playwright"),
  win32: process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "ms-playwright"),
}[OS];
const INSTALLED = {
  darwin: ["/Applications", join(HOME, "Applications")].flatMap((dir) => [
    `${dir}/Google Chrome.app/Contents/MacOS/Google Chrome`,
    `${dir}/Chromium.app/Contents/MacOS/Chromium`,
    `${dir}/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`,
  ]),
  linux: ["/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/snap/bin/chromium", "/usr/bin/microsoft-edge"],
  win32: [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean).flatMap((dir) => [
    join(dir, "Google", "Chrome", "Application", "chrome.exe"),
    join(dir, "Microsoft", "Edge", "Application", "msedge.exe"),
  ]),
}[OS] ?? [];
const C = [
  appExe(process.env.CHROME_PATH),
  PW && `${PW}/chromium/chrome-linux/chrome`,
  PW && `${PW}/chromium`,
  "/usr/bin/chromium",
  // Playwright's own builds, the browser playwright-core is made against,
  // before the installed ones.
  ...playwrightBuilds(PW),
  ...playwrightBuilds(PW_CACHE),
  ...playwrightBuilds(join("node_modules", "playwright-core", ".local-browsers")),
  ...INSTALLED,
].filter(Boolean);
if (process.env.CHROME_PATH && !isFile(C[0])) console.warn(`CHROME_PATH=${process.env.CHROME_PATH} is not a file; looking elsewhere`);
const exe = C.find(isFile);
if (!exe) {
  const fix = {
    darwin: [
      "On a Mac, any one of these, then run it again:",
      "  - install Google Chrome from https://www.google.com/chrome/ (into /Applications, where this looks)",
      "  - or fetch Playwright's build:  npx playwright-core install chromium",
      "    (it lands in ~/Library/Caches/ms-playwright, which this also searches)",
      '  - or name any Chromium-family browser:  CHROME_PATH="/Applications/Brave Browser.app" npm run cars:export',
    ],
    linux: [
      "Install one (apt install chromium, or  npx playwright-core install chromium),",
      "or name it:  CHROME_PATH=/path/to/chrome npm run cars:export",
    ],
    win32: [
      "Install Google Chrome or Edge, or run  npx playwright-core install chromium,",
      "or name it:  set CHROME_PATH=C:\\path\\to\\chrome.exe  and run it again",
    ],
  }[OS] ?? ["Set CHROME_PATH to a Chromium-family browser's executable."];
  console.error(`no chromium: no Chromium-family browser in any of the ${C.length} places this looks:`);
  for (const p of C) console.error(`  ${p}`);
  const roots = [PW, PW_CACHE].filter(Boolean);
  console.error(`and no Playwright build (chromium-<n>/) under ${roots.join(" or ") || "a Playwright cache"}.`);
  console.error(`\n${fix.join("\n")}`);
  process.exit(2);
}
console.log(`browser: ${exe}`);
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
await page.waitForFunction(() => !!window.__grnDebug && !!window.__grnBuildCar && !!window.__grnShowroom, null, { timeout: 600000 });
// The engine is only needed for its handles: stop its frame loop and
// shrink the window, so the export has the machine.
await page.evaluate(() => { window.__grnEngine.skipCinematic?.(); window.__grnEngine.setPaused(true); });
await page.setViewportSize({ width: 80, height: 60 });
await page.addScriptTag({ content: exporterGlobal });
const ok = await page.evaluate(() => typeof window.__grnGLTFExporter === "function");
if (!ok) { console.error("the exporter did not load in the page"); await browser.close(); process.exit(2); }

const ids = await page.evaluate(() => window.__grnCars.map((c) => c.id));
const todo = ONLY.length ? ids.filter((id) => ONLY.includes(id)) : ids;
const missing = ONLY.filter((id) => !ids.includes(id));
if (missing.length) { console.error(`not in the catalogue: ${missing.join(", ")}`); await browser.close(); process.exit(2); }
console.log(`exporting ${todo.length} car${todo.length === 1 ? "" : "s"}`);

const failed = [];
for (const id of todo) {
  const t0 = Date.now();
  let r;
  try {
  r = await page.evaluate(async ({ id, set }) => {
    const THREE = window.__grnThree;
    const car = window.__grnCars.find((c) => c.id === id);
    const t = window.__grnShowroom.tuneFor(id);
    // The racing number on the door, as the engine numbers the player's
    // car (engine.ts stickerNumber): a hash of the car id, so the Kaiju
    // is always the same car on the door whatever the paint. Left out,
    // createCar derives one from the paint instead — a different number
    // from the one the player sees.
    const stickerNumber = window.__grnShowroom.doorNumber(id);
    // The engine's own record-to-createCar mapping (engine.ts, the
    // player car).
    const colors = {
      body: t.paint, accent: t.accent ?? 0x007a3d, stripes: t.stripes, style: t.bodyStyle,
      underglow: t.glow ?? undefined, wing: t.wing, wingForged: t.wingForged, goldRims: t.goldRims, rims: t.rims,
      livery: t.livery, trike: t.trike, whole: t.whole, wholePackWheels: t.wholePackWheels, face: t.face, tyreSticker: t.tyreSticker,
      engineCover: t.engineCover ?? undefined, carbon: t.carbon, raceKit: t.raceKit, kit: t.kit,
      headlamps: t.headlamps, tint: t.tint, tintFilm: t.tintFilm, finish: t.finish,
      stickers: t.stickers, fullStripe: t.fullStripe, name: t.carName, nameAr: t.carNameAr,
      lengthM: t.lengthM, widthMul: t.widthMul, crew: t.crew ?? undefined, exhaust: t.exhaust, stickerNumber,
    };
    Object.assign(colors, set);
    const group = window.__grnBuildCar(colors);
    // The authored parts arrive asynchronously. Wait for every shell
    // slot to have a verdict, and every authored wheel and driver part
    // to be authored — models.ts caches the files, so after the first
    // car this is a tick.
    const authoredWheel = new Set(["tire", "barrel", "alloy", "rotor", "lugs"]);
    const authoredDriver = new Set(["helmet", "visor", "glove", "wheel", "pedal"]);
    // A steel wheel (spokes 0 — the street-kit cars' hubcaps) has no
    // authored kit by design and stays procedural for ever; only a wheel
    // whose spoke count ships a GLB is waited for, the same test
    // models.ts makes.
    const pending = () => {
      const v = group.userData.shellSwap ?? {};
      const out = [];
      // A whole-model car (src/game/wholecar.ts) has no lofted shells to swap: it is one
      // imported file, and it is complete when that file has arrived. Waiting for shell
      // verdicts it never writes timed every such car out.
      if (group.userData.wholeCar) { if (group.userData.wholeCarVerdict === undefined) out.push("whole model"); }
      else if (!(v.all !== undefined || ["body", "canopy", "roof"].every((k) => v[k] !== undefined))) out.push("shells");
      group.traverse((o) => {
        if (!o.isMesh) return;
        if (authoredWheel.has(o.userData.wheelPart) && (o.parent?.userData.spokes ?? 0) > 0 && !o.geometry.userData.authored)
          out.push(`wheel:${o.userData.wheelPart}`);
        if (authoredDriver.has(o.userData.driverPart) && !o.geometry.userData.authored) out.push(`driver:${o.userData.driverPart}`);
      });
      return out;
    };
    const t1 = performance.now();
    while (pending().length && performance.now() - t1 < 30000) await new Promise((r) => setTimeout(r, 50));
    const waited = Math.round(performance.now() - t1);
    const still = pending();
    // A timeout is a failure, not a car: a 404'd wheel file or a hung
    // driver load would otherwise export silently with procedural parts.
    if (still.length) throw new Error(`${id}: still pending after ${waited} ms: ${[...new Set(still)].join(", ")}`);
    if (group.userData.wholeCar && group.userData.wholeCarVerdict !== "loaded") throw new Error(`${id}: ${group.userData.wholeCar}: ${group.userData.wholeCarVerdict}`);
    const verdict = group.userData.wholeCar ? { whole: group.userData.wholeCarVerdict } : { ...(group.userData.shellSwap ?? {}) };
    // The game's own materials on a whole-model car carry no names (wholecar.ts swaps them in
    // by the names in the file). Named here as every other car's are, so a renderer can find
    // the paint, the glass, the tyres and the lamps.
    if (group.userData.wholeCar) {
      const named = new Map([[group.userData.bodyMat, "paint"], [group.userData.headMat, "headlamp-lens"], [group.userData.tailMat, "taillamp-lens"]]);
      group.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (!m || m.name) continue;
          if (named.has(m)) m.name = named.get(m);
          else if (m.isMeshPhysicalMaterial && m.transparent) m.name = "glass";
          else if (m.isMeshStandardMaterial && m.color.getHex() === 0x2a2a2c) m.name = "tire";
        }
      });
    }
    const lengthM = group.userData.lengthM;
    // Strip what is for the game's renderer, not a camera.
    const drop = [];
    group.traverse((o) => { if (o !== group && (o.userData.noShadow || o.isSprite)) drop.push(o); });
    for (const o of drop) o.parent?.remove(o);
    // Unlit materials become KHR_materials_unlit, which Blender imports
    // as camera-ray-only emission: the arch wells would then vanish from
    // the floor's reflection and cast no shadow. They are dark matte
    // surfaces in the game's picture, so they leave as dark matte
    // surfaces — the same colour and map on a standard material.
    const relit = new Map();
    group.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const swapped = mats.map((m) => {
        if (!m || !m.isMeshBasicMaterial) return m;
        if (!relit.has(m)) {
          const s = new THREE.MeshStandardMaterial({ name: m.name, color: m.color, map: m.map ?? null, roughness: 1, metalness: 0,
            transparent: m.transparent, opacity: m.opacity, side: m.side });
          relit.set(m, s);
        }
        return relit.get(m);
      });
      o.material = Array.isArray(o.material) ? swapped : swapped[0];
    });
    // And the userData, everywhere — see the note at the top of the file.
    group.updateMatrixWorld(true);
    let meshes = 0, tris = 0;
    group.traverse((o) => {
      o.userData = {};
      if (o.isMesh) { meshes++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }
    });
    const scene = new THREE.Scene();
    scene.add(group);
    const exporter = new window.__grnGLTFExporter();
    const buf = await exporter.parseAsync(scene, { binary: true, onlyVisible: true, embedImages: true, maxTextureSize: 4096 });
    scene.remove(group);
    // Base64 in chunks: String.fromCharCode over a 10 MB buffer at once
    // blows the argument limit.
    const bytes = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return {
      b64: btoa(s), bytes: bytes.length, meshes, tris: Math.round(tris), dropped: drop.length, relit: relit.size, waited, verdict, lengthM,
      record: {
        id: car.id, name: car.name, ar: car.ar ?? car.arabicName ?? "", cls: car.cls, price: car.price,
        color: `#${(t.paint >>> 0).toString(16).padStart(6, "0")}`, finish: t.finish, style: t.bodyStyle,
        kit: t.kit, exhaust: t.exhaust ?? null, lengthM, stickerNumber,
      },
    };
  }, { id, set: SET });
  } catch (e) {
    failed.push(id);
    console.log(`  ${id.padEnd(16)} FAILED: ${String(e.message ?? e).split("\n")[0].slice(0, 200)}`);
    continue;
  }
  // Written whole, to a temp name, then renamed: a kill mid-write must
  // not leave a short file that passes an exists() check downstream.
  writeFileSync(`${OUT}/glb/${FILE(id)}.glb.part`, Buffer.from(r.b64, "base64"));
  // Slimmed on the temp name (UVs nothing samples, blank images —
  // slim-glb.mjs says why), so the rename still publishes a whole file.
  await slim(`${OUT}/glb/${FILE(id)}.glb.part`);
  renameSync(`${OUT}/glb/${FILE(id)}.glb.part`, `${OUT}/glb/${FILE(id)}.glb`);
  if (!SUFFIX) {
    records.set(id, r.record);
    saveRecords();
  }
  const shells = Object.entries(r.verdict).map(([k, v]) => `${k}:${v}`).join(" ");
  console.log(
    `  ${id.padEnd(16)} ${(r.bytes / 1e6).toFixed(1).padStart(5)} MB  ${String(r.meshes).padStart(3)} meshes  ${String(r.tris).padStart(7)} tris  ` +
    `dropped ${r.dropped}  relit ${r.relit}  #${r.record.stickerNumber}  waited ${r.waited} ms  ${shells}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`
  );
}
await browser.close();
console.log(`\n${todo.length - failed.length} of ${todo.length} cars exported to ${OUT}/glb; ${records.size} records in ${CARS_JSON}`);
if (failed.length) { console.error(`failed: ${failed.join(", ")}`); process.exit(1); }
