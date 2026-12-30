// The Black Demon, checked the way it is sold and the way it is seen.
//
//   npm run dev
//   npm run test:demon
//
// Its body is Demon Hunter, a finished model on three wheels. The body
// itself — the marks, the clearances, nothing inside out — is measured by
// tests/demonhunter.mjs, which needs no browser and takes seconds. This one
// is the car in the running game:
//
//   rare      Two keys, not one bigger number. The showroom asks for
//             every legend AND for the Kaiju R to already be in the
//             driveway, and the card says which one is missing. Driven
//             through the real UI, because "the rule returns 8" and
//             "the button is dead and says why" are different claims
//             and only the second is the game.
//   itself    A new save starts in it, wearing its own body, black paint,
//             black glass and black wheels, read off the car the engine
//             is driving rather than off the record.
//   moves     Driven in the real engine (a steady run, a 200 km/h stop,
//             full lock, a slide): every tyre lays the road at its own
//             radius, every hub stays on it, no part of the body is ever
//             inside a tyre, and a sliding tyre marks the road and not the
//             air above it or the ground below.
//   menu      The menu's rolling car (the capture tools' one) is the same
//             machine, turning each tyre at its own rate.
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";

const C = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium/chrome-linux/chrome`,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);
const exe = C.find((p) => existsSync(p));
if (!exe) {
  console.error("No Chromium found. Set CHROME_PATH, or run: npx playwright install chromium");
  process.exit(2);
}

const DEMON = "black-demon";
const KEY = { id: "kaiju-r", name: "Kaiju R" };
const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(120000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };

/** The menu, with a save that has this much money, this much career
 *  behind it and these cars in the driveway — then the showroom open. */
const showroom = async (kd, beaten, cars) => {
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate(
    ([money, won, owned]) => {
      localStorage.clear();
      localStorage.setItem("gulf-road-nights-onboarded", "2");
      localStorage.setItem("gulf-road-nights-coach", "3");
      localStorage.setItem("gulf-road-nights-progress", String(won));
      localStorage.setItem(
        "gulf-road-nights-garage",
        JSON.stringify({ kd: money, cars: owned, car: owned[0], builds: {} })
      );
    },
    [kd, beaten, cars]
  );
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=GARAGE");
  // Wait for the CARD, not for the word SHOWROOM. That word is on two
  // elements — a tab and a heading — and the first of them is not the
  // one that becomes visible, so the wait timed out on a garage that had
  // opened correctly. The card is also the thing every check below
  // reads, so waiting for it is waiting for the right event.
  await page.waitForSelector("text=Black Demon", { timeout: 60000 });
  await page.waitForTimeout(500);
};

const card = () =>
  page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((el) =>
      el.textContent?.includes("Black Demon")
    );
    if (!b) return null;
    return { disabled: b.disabled, text: b.textContent.replace(/\s+/g, " ").trim() };
  });

// ---- 1. Rare, and rare in a way the roster cannot already express ----
//
// Every legend beaten, all the money in the world, and it is still not
// for sale. That is the whole point of the second key: the first one
// has run out of room at eight, so a car behind eight is exactly as
// rare as the car already behind eight.
await showroom(9999999, 8, ["wain-special"]);
const done = await card();
console.log(
  `finished  ${check(
    done && done.disabled,
    !done
      ? "the Black Demon is not in the showroom at all — a car you cannot see is not rare, it is absent"
      : "a save that has beaten every legend can buy it, so it is exactly as rare as every car behind them"
  )}  every legend beaten, ${done?.disabled ? "still not for sale" : "FOR SALE"}`
);
console.log(
  `says why  ${check(
    done && new RegExp(`own the ${KEY.name} first`, "i").test(done.text),
    `the card does not say what is missing: "${done?.text?.slice(0, 100)}"`
  )}  "${(done?.text ?? "").match(/Not for sale[^·]*/i)?.[0]?.trim() ?? "—"}"`
);
// And not money, which is the failure mode tests/gtr.mjs found:
// a card that says "need N more" when money is not the missing piece.
console.log(
  `not money ${check(
    done && !/need .* more/i.test(done.text),
    "the card blames money for a lock that has nothing to do with money"
  )}  the card does not blame the wallet`
);

// ---- 2. And with that car in the driveway, it is for sale ------------
await showroom(9999999, 8, ["wain-special", KEY.id]);
const open = await card();
console.log(
  `unlocks   ${check(
    open && !open.disabled && /420,000 KD/.test(open.text),
    open?.disabled
      ? `owning the ${KEY.name} does not open it, so nothing does`
      : `the card does not offer it: "${open?.text?.slice(0, 100)}"`
  )}  with the ${KEY.name} owned: ${open?.disabled ? "STILL SHUT" : "for sale"}`
);

// The other half of the same rule still holds: that car in the driveway
// but the roster unfinished must not open it either.
await showroom(9999999, 3, ["wain-special", KEY.id]);
const half = await card();
console.log(
  `both keys ${check(
    half && half.disabled && /beat 5 more legends/i.test(half.text),
    `the ${KEY.name} alone opened it, or the card said the wrong thing: "${half?.text?.slice(0, 100)}"`
  )}  ${KEY.name} owned but 3 legends beaten: still shut`
);

// ---- 3. A new save starts in it, and it is itself ---------------------
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(
  () => window.__grnThree && window.__grnShowroom && window.__grnEngine?.carBody?.userData.wholeCarVerdict,
  null, { timeout: 600000 });
// The authored tyres land after the body does, and a drive of the
// stand-ins would be a drive of different ones.
await page.waitForFunction(() => {
  let n = 0, a = 0;
  window.__grnEngine.carBody.traverse((o) => {
    if (o.isMesh && o.userData.wheelPart === "tire" && (o.parent?.userData.spokes ?? 0) > 0) { n++; if (o.geometry.userData.authored) a++; }
  });
  return n > 0 && a === n;
}, null, { timeout: 420000 }).catch(() => console.log("(the authored tyres did not all arrive; measuring what is there)"));

const look = await page.evaluate((id) => {
  const e = window.__grnEngine;
  const g = e.carBody, u = g.userData;
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const mats = {};
  const spokes = new Set();
  g.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.wheelPart === "alloy") spokes.add(o.material?.name || "(unnamed)");
    if (o.material?.name) mats[o.material.name.split(".")[0]] = o.material;
  });
  const pane = mats.Screens, plate = mats.plate;
  return {
    record: window.__grnShowroom.car(id).whole, whole: u.wholeCar, verdict: u.wholeCarVerdict, wheels: u.wheels.length, front: u.wheelPlan.front,
    paint: "#" + u.bodyMat.color.getHexString(), paintLum: +lum(u.bodyMat.color).toFixed(4),
    paneLum: pane ? +lum(pane.color).toFixed(4) : null, paneClear: pane ? pane.transparent && pane.opacity < 0.95 : null,
    spokes: [...spokes], plate: plate?.map?.image?.width ?? 0,
    // The ground shadow, read off its own picture: how dark it is under each tyre, at the body's
    // middle, and past the end of the car.
    shade: (() => {
      const c = u.contact, img = c.material.map.image, px = img.getContext("2d").getImageData(0, 0, img.width, img.height).data, { width: w, height: l } = c.geometry.parameters;
      const at = (x, z) => px[(Math.min(img.height - 1, Math.max(0, Math.round((0.5 - z / l) * img.height))) * img.width + Math.min(img.width - 1, Math.max(0, Math.round((0.5 + x / w) * img.width)))) * 4 + 3];
      return { tyres: u.wheels.map((t) => at(t.position.x, t.position.z)), edge: Math.max(at(0, l / 2), at(0, -l / 2), at(w / 2, 0)), size: [+w.toFixed(2), +l.toFixed(2)] };
    })(),
  };
}, DEMON);
console.log(`body      ${look.whole}: ${look.verdict}, ${look.wheels} wheels, ${look.front} steering  ` +
  check(look.whole === look.record && look.verdict === "loaded" && look.wheels === 3 && look.front === 1,
    `a new save is not driving Demon Hunter on its three wheels (${look.whole}: ${look.verdict}, ${look.wheels} wheels)`));
console.log(`paint     ${look.paint}, luminance ${look.paintLum}  ` +
  check(look.paintLum > 0.002 && look.paintLum < 0.03,
    `the paint is ${look.paintLum > 0.03 ? "not black" : "true black, which has no shading left to show the car's shape with"}`));
console.log(`glass     luminance ${look.paneLum}  ` +
  check(look.paneLum !== null && look.paneLum < 0.03 && !look.paneClear, "the windows are not the black glass the car is sold behind"));
console.log(`rims      ${look.spokes.join(", ") || "none"}  ` +
  check(look.spokes.length === 1 && look.spokes[0] === "rim-black",
    `the wheels are ${look.spokes.join("/") || "unreadable"}, not the black forged set the car is sold on`));
console.log(`shadow    ${look.shade.size.join(" x ")} m, ${look.shade.tyres.join(" / ")} of 255 under the three tyres, ${look.shade.edge} at its edge  ` +
  check(Math.min(...look.shade.tyres) > 110 && look.shade.edge < 14, `the ground shadow is ${look.shade.tyres.join("/")} under the tyres and ${look.shade.edge} where it is cut off`));
console.log(`plate     a ${look.plate} px picture  ` + check(look.plate > 100, "the number plate's picture did not load"));

// ---- 4. It moves -----------------------------------------------------
//
// Everything above was measured with the car standing still. This drives
// it, in the real engine, as the player's car, and measures the tyres in
// the BODY's own frame (the shell rolls and pitches on its springs, the
// hubs stay with the road), because that is where a tyre meets a panel:
//
//   rolling    each tyre lays the road at its own radius: 1.000 of the
//              distance, the rears turning 1.23x as fast as the giant nose
//   contact    every hub at its own tyre's radius above the road, in a
//              steady run, a 200 km/h stop, full lock either way, a slide
//   lock       the nose tyre steers its lock
//   clear      nothing of the body is inside a tyre in any of it
//   marks      a sliding tyre's mark lies on the road under THAT tyre. One
//              radius for all of them laid the small rears' 10 cm under it
//   braking    the horned wing tilts up as an airbrake and the tail lamps
//              burn brighter, and both go back
const moving = await page.evaluate(async () => {
  const e = window.__grnEngine;
  const THREE = window.__grnThree;
  e.skipCinematic?.();
  e.setPaused(true);
  const body = e.carBody;
  const wheels = body.userData.wheels;
  const R = body.userData.wheelR;
  const ks = wheels.map((w) => w.userData.rMul ?? 1);
  const V = new THREE.Vector3();
  const isWheel = (o) => { for (let p = o; p; p = p.parent) if (wheels.includes(p)) return true; return false; };
  body.rotation.set(0, 0, 0);
  body.updateMatrixWorld(true);
  const toBody = body.matrixWorld.clone().invert();
  // Half a tyre's width along its own axle: the car is turned with the road, so a box in the world would not do.
  const half = wheels.map((w) => {
    const own = w.matrixWorld.clone().invert();
    let h = 0;
    w.traverse((o) => {
      if (!o.isMesh || o.userData.wheelPart !== "tire") return;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(own, o.matrixWorld));
      h = Math.max(h, (b.max.x - b.min.x) / 2);
    });
    return h;
  });
  // The body's points that could ever meet a tyre, in the body's own frame.
  const near = wheels.map(() => []);
  body.traverse((o) => {
    if (!o.isMesh || isWheel(o) || o.userData.noShadow) return;
    const m = new THREE.Matrix4().multiplyMatrices(toBody, o.matrixWorld), p = o.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i).applyMatrix4(m);
      wheels.forEach((w, k) => { if (V.distanceTo(w.position) < R * ks[k] + 0.3) near[k].push(V.clone()); });
    }
  });
  const park = () => {
    const away = e.track.wrap(2400 + e.track.length / 2);
    for (const t of e.traffic) t.s = away;
    if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
  };
  const probe = (acc) => {
    body.updateMatrixWorld(true);
    wheels.forEach((w, i) => {
      w.getWorldPosition(V);
      acc.hub = Math.max(acc.hub, Math.abs(V.y - body.position.y - R * ks[i]));
      w.updateMatrix();
      const back = w.matrix.clone().invert();
      for (const p of near[i]) {
        V.copy(p).applyMatrix4(back);
        const r = Math.hypot(V.y, V.z);
        if (r < 0.13) continue; // the hub, where the axle goes in
        acc.gap = Math.min(acc.gap, Math.max(Math.abs(V.x) - half[i], r - R * ks[i]));
      }
    });
    acc.wing = Math.max(acc.wing, body.userData.wing?.rotation.x ?? -9);
    acc.lamp = Math.max(acc.lamp, body.userData.tailMat.emissiveIntensity);
    acc.steer = Math.max(acc.steer, Math.abs(wheels[0].rotation.y));
    acc.pitch = Math.max(acc.pitch, Math.abs(e.pitch));
    acc.roll = Math.max(acc.roll, Math.abs(e.roll));
  };
  const newAcc = () => ({ hub: 0, gap: 1e9, steer: 0, pitch: 0, roll: 0, wing: -9, lamp: 0 });
  const step = (input) => { park(); e.setTouchInput(input); e.update(1 / 60); if (window.__vclock) window.__vclock.t += 1000 / 60; };
  const drive = (n, input, hold, acc, every = 6) => {
    for (let i = 0; i < n; i++) {
      if (hold !== undefined) { e.player.speed = hold; e.prevSpeed = hold; }
      step(input);
      if (acc && i % every === 0) probe(acc);
    }
  };
  const level = () => { e.roll = 0; e.pitch = 0; e.rollVel = 0; e.pitchVel = 0; e.heading = 0; e.driftYaw = 0; e.player.s = 2400; e.player.lat = 0; };
  const runs = {};
  level(); e.player.speed = 0;
  drive(30, { throttle: 0, brake: 0, steer: 0 });
  runs.rest = newAcc(); probe(runs.rest);
  // a steady run: arc against road
  level();
  drive(600, { throttle: 1, brake: 0, steer: 0 });
  const s0 = e.player.s;
  const a0 = wheels.map((w) => w.rotation.x);
  runs.run = newAcc();
  drive(180, { throttle: 0.35, brake: 0, steer: 0 }, undefined, runs.run);
  const dS = e.track.deltaAhead(s0, e.player.s);
  const turns = wheels.map((w, i) => w.rotation.x - a0[i]);
  const arcs = turns.map((t, i) => (t * R * ks[i]) / dS);
  // a stop from 200 km/h
  level(); e.player.speed = 200 / 3.6; e.prevSpeed = e.player.speed;
  drive(6, { throttle: 0, brake: 0, steer: 0 }, 200 / 3.6);
  runs.brake = newAcc();
  drive(150, { throttle: 0, brake: 1, steer: 0 }, undefined, runs.brake, 3);
  // full lock each way at 60 km/h
  for (const [name, dir] of [["lockL", 1], ["lockR", -1]]) {
    level();
    drive(30, { throttle: 0.4, brake: 0, steer: 0 }, 60 / 3.6);
    runs[name] = newAcc();
    drive(200, { throttle: 0.4, brake: 0, steer: dir }, 60 / 3.6, runs[name]);
  }
  // a slide, and the marks it leaves
  level(); e.player.speed = 240 / 3.6; e.steerSmooth = 0; e.slipVel = 0;
  if (window.__grnDriftModel) Object.assign(e.ds, window.__grnDriftModel.newDriftState());
  e.touch.drift = true;
  runs.slide = newAcc();
  const lay = e.laySkid, marks = [];
  e.laySkid = function (i, x, y, z) {
    wheels[i].getWorldPosition(V);
    marks.push([i, y - (V.y - R * ks[i])]);
    return lay.call(this, i, x, y, z);
  };
  for (let f = 0; f < 360 && Math.abs(e.driftYaw) < 0.55; f++) {
    e.player.speed = Math.max(20, e.player.speed);
    step({ steer: 1, throttle: 1, brake: 0 });
    if (f % 3 === 0) probe(runs.slide);
  }
  e.laySkid = lay;
  e.touch.drift = false;
  return { count: wheels.length, ks, arcs, turns, runs, marks };
});
{
  const m = moving;
  const names = Object.keys(m.runs);
  console.log(`moving    ${m.count} wheels driven through ${names.join(", ")}`);
  const ratio = m.turns[1] / m.turns[0];
  console.log(`rolling   each tyre lays ${m.arcs.map((a) => a.toFixed(4)).join(" / ")} of the road; rears turn ${ratio.toFixed(3)}x the nose tyre  ` +
    check(m.arcs.every((a) => Math.abs(a - 1) < 0.005) && Math.abs(ratio - m.ks[0] / m.ks[1]) < 0.01,
      `the tyres lay ${m.arcs.map((a) => a.toFixed(4))} of the road (want 1.000), rears ${ratio.toFixed(3)}x the nose tyre's turns (want ${(m.ks[0] / m.ks[1]).toFixed(3)})`));
  const hub = Math.max(...names.map((n) => m.runs[n].hub));
  console.log(`contact   worst hub ${(hub * 1000).toFixed(1)} mm off its tyre's radius in every pose  ` +
    check(hub < 0.005, `a hub is ${(hub * 1000).toFixed(1)} mm off the road: the suspension is not keeping a tyre on it`));
  const steer = Math.min(m.runs.lockL.steer, m.runs.lockR.steer);
  console.log(`lock      the nose tyre steers ${(steer * 57.3).toFixed(0)} deg each way  ` + check(steer > 0.4, `the nose tyre steers only ${(steer * 57.3).toFixed(0)} deg`));
  const [worst, gap] = names.map((n) => [n, m.runs[n].gap]).sort((a, b) => a[1] - b[1])[0];
  console.log(`clear     the body comes no closer than ${(gap * 1000).toFixed(0)} mm to a tyre (${worst}: roll ${(m.runs[worst].roll * 57.3).toFixed(1)}, pitch ${(m.runs[worst].pitch * 57.3).toFixed(1)} deg)  ` +
    check(gap > 0, `the body is ${(-gap * 1000).toFixed(0)} mm inside a tyre in the ${worst} run`));
  const deg = (n) => m.runs[n].wing * 57.3;
  console.log(`braking   the wing tilts ${deg("brake").toFixed(0)} deg (${deg("run").toFixed(0)} running), the tail lamps ${(m.runs.brake.lamp / m.runs.run.lamp).toFixed(1)}x as bright  ` +
    check(deg("brake") > 15 && deg("run") < 3, `the wing stands at ${deg("brake").toFixed(0)} deg under full braking and ${deg("run").toFixed(0)} running: it is not an airbrake`) + " " +
    check(m.runs.brake.lamp > m.runs.run.lamp * 1.5, "the tail lamps do not answer the brake"));
  const off = m.marks.map(([, y]) => y);
  console.log(`marks     ${m.marks.length} laid by tyres ${[...new Set(m.marks.map(([i]) => i))].join(", ")}, ${(Math.min(...off) * 1000).toFixed(0)} to ${(Math.max(...off) * 1000).toFixed(0)} mm over the road  ` +
    check(off.length > 20 && Math.min(...off) > 0 && Math.max(...off) < 0.04, `a sliding tyre's mark is laid ${(Math.min(...off) * 1000).toFixed(0)} to ${(Math.max(...off) * 1000).toFixed(0)} mm from the road under it`));
}

// ---- 5. The menu's car -----------------------------------------------
//
// Players see a plain menu; the rolling scene behind it is what the
// capture tools picture the car with. Seeded as the player's car so this
// runs the real RaceClient path, which has twice built a different car
// from the race's: once without the third wheel, once without the body.
{
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate((id) => {
    localStorage.clear();
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
    localStorage.setItem("gulf-road-nights-attract", "rolling");
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ kd: 0, cars: [id], car: id, builds: {} }));
  }, DEMON);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__grnAttract?.cars.length > 0 && window.__grnAttract.cars[0].userData.wholeCarVerdict, null, { timeout: 240000 })
    .catch(() => {});
  const menu = await page.evaluate(async () => {
    const c = window.__grnAttract?.cars[0];
    if (!c) return null;
    const w = c.userData.wheels;
    const a = w.map((x) => x.rotation.x);
    await new Promise((r) => setTimeout(r, 2000));
    return { whole: c.userData.wholeCar, count: w.length, turned: w.map((x, i) => x.rotation.x - a[i]) };
  });
  const [t0, t1, t2] = menu?.turned ?? [];
  const k = t2 / t0;
  console.log(`menu      ${menu?.whole ?? "no model"}, ${menu?.count} wheels, rears turn ${k.toFixed(2)}x the front's rate  ` +
    check(menu?.whole === look.record && menu.count === 3, `the menu's Black Demon is ${menu?.whole ?? "the old body"} on ${menu?.count} wheels`) + " " +
    check(Math.abs(k - 1.72 / 1.4) < 0.04 && Math.abs(t1 / t2 - 1) < 0.02,
      `the rear tyres turn ${k.toFixed(2)}x as fast as the front one (want ${(1.72 / 1.4).toFixed(2)})`));
}

await browser.close();
if (fail.length) {
  console.log(`\nFAILURES:\n${fail.map((f) => ` - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("\nthe Black Demon is Demon Hunter: black, on three wheels that stay on the road and clear of the body, and behind two locks");
