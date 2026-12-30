// Shop thumbnails for the parts that change what the car looks like.
//
//   npm run dev
//   npm run shot:parts            # -> public/images/parts/<id>.webp
//   OUT=/tmp/p node tools/shots/parts.mjs exhaust lamps-round
//
// One 320x200 webp per part, framed close on the part, all on one car
// (BASE, a street-kit front-engined coupe: no factory wing, so the GT
// wing shows). Paints, finishes are swatches; underglow and engine
// covers are swatches too; parts with no model of their own (engines,
// brakes, tyres, bulbs...) get the category icon in the shop. Only the
// ids in SHOTS are rendered. The stage is the one car-views.mjs uses.

import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const C = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium/chrome-linux/chrome`,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
  "/usr/bin/chromium",
].filter(Boolean);
const exe = C.find((p) => existsSync(p));
if (!exe) { console.error("no chromium"); process.exit(2); }

const OUT = process.env.OUT || "public/images/parts";
const BASE = process.env.BASE || "hawally-2t";

// [dx, dy, dz, zoom] and what to aim at.
const V = {
  wing: { dir: [0.6, 0.35, -1, 0.42], aim: "boot" },
  wheel: { dir: [1, 0.06, 0.5, 0.2], aim: "wheel" },
  sidewall: { dir: [1, 0.04, 0.3, 0.15], aim: "wheel" },
  door: { dir: [1, 0.1, 0.16, 0.42], aim: "door" },
  side: { dir: [1, 0.12, 0, 0.62], aim: "centre" },
  nose: { dir: [0.35, 0.1, 1, 0.25], aim: "nose" },
  cabin: { dir: [1, 0.12, 0.25, 0.36], aim: "glass" },
  carbon: { dir: [0.7, 0.6, -0.8, 0.62], aim: "centre" },
  tail: { dir: [0.35, 0.06, -1, 0.24], aim: "tail" },
  shoulder: { dir: [1, 0.35, 0.4, 0.45], aim: "cabin" },
};
// id -> [slot, view, extra equipped]
const SHOTS = {
  "wing-ducktail": ["wing", "wing"],
  "wing-street": ["wing", "wing"],
  spoiler: ["wing", "wing"],
  "wing-swan": ["wing", "wing"],
  "wing-double": ["wing", "wing"],
  "wing-attack": ["wing", "wing"],
  "wing-active": ["wing", "wing"],
  "wing-demon": ["wing", "wing"],
  "gold-rims": ["extras", "wheel"],
  stickers: ["extras", "door"],
  "sticker-full": ["extras", "side"],
  "sidewall-rwl": ["sidewall", "sidewall"],
  "sidewall-retro": ["sidewall", "sidewall"],
  "sidewall-moulded": ["sidewall", "sidewall"],
  "lamps-smoked": ["lamps", "nose"],
  "lamps-single": ["lamps", "nose"],
  "lamps-round": ["lamps", "nose"],
  "lamps-laser": ["lamps", "nose"],
  "film-dyed": ["film", "cabin"],
  "film-carbon": ["film", "cabin"],
  "film-mirror": ["film", "cabin"],
  "carbon-panels": ["carbon", "carbon"],
  "carbon-full": ["carbon", "carbon"],
  exhaust: ["exhaust", "tail"],
  "exhaust-square": ["exhaust", "tail"],
  "exhaust-race": ["exhaust", "tail"],
  "exhaust-twin": ["exhaust", "tail"],
  "exhaust-ti": ["exhaust", "tail"],
};
const want = process.argv.slice(2);
const ids = Object.keys(SHOTS).filter((id) => !want.length || want.includes(id));

await fetch("http://localhost:3000/api/grn/v1/cars")
  .catch(() => { console.error("start the dev server: npm run dev"); process.exit(2); });

const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
page.setDefaultTimeout(180000);
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 180000 });
await page.waitForTimeout(3000);
await page.evaluate(() => { window.__grnEngine.setPaused(true); });

mkdirSync(OUT, { recursive: true });

for (const id of ids) {
  const [slot, view] = SHOTS[id];
  const { dir, aim } = V[view];
  const b64 = await page.evaluate(
    async ([carId, id, slot, dir, aimAt]) => {
      const THREE = window.__grnThree;
      const e = window.__grnEngine;
      const equipped = { paint: "paint-gulf", glow: "glow-none", [slot]: id };
      // Film is judged at one fixed darkness, so the three compare.
      localStorage.setItem("gulf-road-nights-garage", JSON.stringify({
        car: carId, cars: [carId], kd: 99999,
        builds: { [carId]: {
          owned: [id, "paint-gulf"], equipped,
          ...(slot === "film" ? { tint: 50 } : {}),
        } },
      }));
      e.applyGarage();
      await new Promise((r) => setTimeout(r, 200));
      const car = e.carBody;
      const W = 640, H = 400;
      const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
      const cam = new THREE.PerspectiveCamera(26, W / H, 0.05, 200);
      const prevParent = car.parent;
      const prevMatrix = car.matrix.clone();
      const stage = new THREE.Scene();
      stage.background = new THREE.Color(0x15171b);
      stage.environment = e.scene.environment;
      stage.environmentIntensity = 1.6;
      stage.add(new THREE.AmbientLight(0xffffff, 1.6));
      const key = new THREE.DirectionalLight(0xfff4e2, 4.5);
      key.position.set(4, 6, 5);
      stage.add(key);
      const fill = new THREE.DirectionalLight(0xcfe0ff, 1.8);
      fill.position.set(-5, 3, -2);
      stage.add(fill);
      const rim = new THREE.DirectionalLight(0xffffff, 2.6);
      rim.position.set(-2, 2, -6);
      stage.add(rim);
      // The tail and nose sit in the key light's shadow side.
      const back = new THREE.DirectionalLight(0xffffff, 2.4);
      back.position.set(2, 2, -6);
      stage.add(back);
      stage.add(car);
      car.position.set(0, 0, 0);
      car.rotation.set(0, 0, 0);
      car.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(car);
      const size = bb.getSize(new THREE.Vector3());
      const centre = bb.getCenter(new THREE.Vector3());
      const R = Math.max(size.x, size.y, size.z) * 2.2 * dir[3];
      const v = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize().multiplyScalar(R);
      const aim = centre.clone();
      const fw = (car.userData.wheels ?? []).reduce(
        (a, b) => (!a || b.position.z > a.position.z ? b : a), null);
      if (aimAt === "nose") aim.set(centre.x + size.x * 0.25, bb.min.y + size.y * 0.42, bb.max.z - 0.2);
      else if (aimAt === "tail") aim.set(centre.x, bb.min.y + size.y * 0.18, bb.min.z + 0.1);
      else if (aimAt === "boot") aim.set(centre.x, bb.min.y + size.y * 0.75, bb.min.z + size.z * 0.12);
      else if (aimAt === "cabin") aim.y += size.y * 0.22;
      else if (aimAt === "glass") aim.y += size.y * 0.12;
      else if (aimAt === "door") aim.y -= size.y * 0.05;
      else if (aimAt === "wheel" && fw) {
        const p = new THREE.Vector3();
        fw.getWorldPosition(p);
        aim.copy(p);
        aim.x = bb.max.x - size.x * 0.1;
      }
      cam.position.copy(aim).add(v);
      cam.lookAt(aim);
      const prevExposure = e.renderer.toneMappingExposure;
      e.renderer.toneMappingExposure = 1.35;
      e.renderer.setRenderTarget(rt);
      e.renderer.setClearColor(0x15171b, 1);
      e.renderer.clear();
      e.renderer.render(stage, cam);
      e.renderer.toneMappingExposure = prevExposure;
      const buf = new Uint8Array(W * H * 4);
      e.renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
      e.renderer.setRenderTarget(null);
      stage.remove(car);
      if (prevParent) prevParent.add(car);
      car.matrix.copy(prevMatrix);
      car.matrix.decompose(car.position, car.quaternion, car.scale);
      car.updateMatrixWorld(true);
      rt.dispose();
      const cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      const ctx = cv.getContext("2d");
      const img = ctx.createImageData(W, H);
      for (let y = 0; y < H; y++) {
        const src = (H - 1 - y) * W * 4;
        img.data.set(buf.subarray(src, src + W * 4), y * W * 4);
      }
      ctx.putImageData(img, 0, 0);
      return cv.toDataURL("image/png").split(",")[1];
    },
    [BASE, id, slot, dir, aim]
  );
  const out = `${OUT}/${id}.webp`;
  const webp = await sharp(Buffer.from(b64, "base64"))
    .resize(320, 200)
    .webp({ quality: 80, effort: 5 })
    .toBuffer();
  writeFileSync(out, webp);
  console.log(`  ${id.padEnd(18)} ${view.padEnd(9)} ${out} ${(webp.length / 1024).toFixed(1)} KB`);
}
await browser.close();
