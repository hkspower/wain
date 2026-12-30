// Where every sticker sits on every car, as a table.
//
//   npm run dev
//   node tools/shots/sticker-slots.mjs [--out press/sticker-slots] [--only id,id]
//
// Builds each car in the page with the Rally Sticker Pack on (and, as a
// second pass, with the Full-Length Side Graphic), walks the shell, and
// records every decal mesh the car code placed: its slot (the label cars.ts
// gives it in userData.decal), the side, where it is in metres from the
// car's own origin, how it is turned, how big it is, and the body zone
// that position falls in. Nothing is hand-kept: the numbers are the
// ones the game's own code computed for that car's body.
//
// Axes are the shell's: +x is the car's left, +y up, +z forward (the nose),
// so a negative z is the rear. Writes <out>/sticker-slots.json and
// <out>/sticker-slots.md (a table per car).
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const OUT = arg("out", "press/sticker-slots");
const ONLY = arg("only", "").split(",").filter(Boolean);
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
await page.waitForTimeout(2000);

const ids = await page.evaluate(() => window.__grnCars.map((c) => c.id));
const todo = ONLY.length ? ids.filter((id) => ONLY.includes(id)) : ids;

const cars = [];
for (const id of todo) {
  const rec = await page.evaluate((id) => {
    const car = window.__grnCars.find((c) => c.id === id);
    const t = window.__grnShowroom.tuneFor(id);
    const stickerNumber = window.__grnShowroom.doorNumber(id);
    const colorsFor = (extra) => ({
      body: t.paint, accent: t.accent ?? 0x007a3d, stripes: t.stripes, style: t.bodyStyle,
      underglow: t.glow ?? undefined, wing: t.wing, wingForged: t.wingForged, goldRims: t.goldRims, rims: t.rims,
      livery: t.livery, trike: t.trike, face: t.face, tyreSticker: t.tyreSticker,
      engineCover: t.engineCover ?? undefined, carbon: t.carbon, raceKit: t.raceKit, kit: t.kit,
      headlamps: t.headlamps, tint: t.tint, tintFilm: t.tintFilm, finish: t.finish,
      name: t.carName, nameAr: t.carNameAr,
      lengthM: t.lengthM, widthMul: t.widthMul, crew: t.crew ?? undefined, exhaust: t.exhaust, stickerNumber,
      stickers: false, fullStripe: false, ...extra,
    });
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const zone = (z) => (z > 0.9 ? "front fender" : z > -0.9 ? "door" : "rear quarter");
    const read = (extra) => {
      const group = window.__grnBuildCar(colorsFor(extra));
      group.updateMatrixWorld(true);
      const slots = [];
      group.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const isDecal = o.userData.decal !== undefined || mats.some((m) => m && m.name === "decal");
        if (!isDecal) return;
        const THREE = window.__grnThree;
        const g = o.geometry?.parameters ?? {};
        const plane = g.width !== undefined && g.height !== undefined;
        let p, size;
        if (plane) {
          p = group.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
          size = { w: r3(g.width * o.scale.x), h: r3(g.height * o.scale.y) };
        } else {
          // A custom shape (the full-length stripe, the Demon's flank art):
          // its place is in its vertices, so take its box in the car's frame.
          const box = new THREE.Box3().setFromObject(o);
          p = box.getCenter(new THREE.Vector3());
          size = { w: r3(box.max.x - box.min.x), h: r3(box.max.y - box.min.y), d: r3(box.max.z - box.min.z), box: true };
        }
        const e = o.rotation;
        slots.push({
          slot: o.userData.decal ?? "unlabelled",
          side: Math.abs(p.x) < 0.05 ? "centre" : p.x > 0 ? "left" : "right",
          position_m: { x: r3(p.x), y: r3(p.y), z: r3(p.z) },
          rotation_deg: { x: r3((e.x * 180) / Math.PI), y: r3((e.y * 180) / Math.PI), z: r3((e.z * 180) / Math.PI) },
          size_m: size,
          zone: Math.abs(p.x) < 0.05 ? (p.y > 1.0 ? "roof" : p.z < -1.2 ? "tail" : "bonnet") : zone(p.z),
        });
      });
      slots.sort((a, b) => a.slot.localeCompare(b.slot) || a.side.localeCompare(b.side));
      return slots;
    };
    const rally = read({ stickers: true });
    const full = read({ stickers: true, fullStripe: true });
    return { id, name: car.name ?? id, style: t.bodyStyle, tyreSticker: t.tyreSticker ?? null, rally, fullLength: full };
  }, id);
  cars.push(rec);
  console.log(`${id.padEnd(18)} rally ${String(rec.rally.length).padStart(2)} slots, full-length ${String(rec.fullLength.length).padStart(2)}${rec.tyreSticker ? `, tyre sticker ${rec.tyreSticker}` : ""}`);
}
await browser.close();

const doc = {
  note: "Sticker slots as the game's code places them. +x is the car's left, +y up, +z toward the nose. Positions are metres from the car's origin; rotation is the mesh's Euler angle in degrees.",
  count: cars.length,
  cars,
};
writeFileSync(`${OUT}/sticker-slots.json`, JSON.stringify(doc, null, 2) + "\n");
let md = "# Sticker slots\n\n" + doc.note + "\n";
for (const c of cars) {
  md += `\n## ${c.name} (\`${c.id}\`, ${c.style})\n`;
  if (c.tyreSticker) md += `\nTyre sticker: ${c.tyreSticker}\n`;
  for (const [title, list] of [["Rally pack", c.rally], ["Full-length graphic", c.fullLength]]) {
    md += `\n**${title}**\n\n| slot | side | zone | x | y | z | size (m) |\n|---|---|---|---|---|---|---|\n`;
    for (const s of list) md += `| ${s.slot} | ${s.side} | ${s.zone} | ${s.position_m.x} | ${s.position_m.y} | ${s.position_m.z} | ${s.size_m ? (s.size_m.box ? `${s.size_m.w} x ${s.size_m.h} x ${s.size_m.d} (box)` : `${s.size_m.w} x ${s.size_m.h}`) : "-"} |\n`;
  }
}
writeFileSync(`${OUT}/sticker-slots.md`, md);
console.log(`\nwrote ${OUT}/sticker-slots.json and .md (${cars.length} cars)`);
