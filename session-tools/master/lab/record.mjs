// Records what the real game tells its sound engine, scene by scene, on simulated time.
//   node record.mjs <base> <out dir> [scenes]
// The engine is paused (so its own loop writes nothing) and stepped at 1/60 s; every call on the sound,
// music and voice objects is written down with the time it was made. replay.mjs plays the score back offline.
import { createRequire } from "node:module";
import { writeFileSync, existsSync } from "node:fs";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const [, , base, out, only] = process.argv;
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required"] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
p.setDefaultTimeout(300000);
p.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 160)));
await p.route(/^https:\/\/www\.nightracergame\.com\//, async (r) => {
  const u = new URL(r.request().url()), a = await fetch(base + u.pathname + u.search).catch(() => null);
  if (!a) return r.abort();
  await r.fulfill({ status: a.status, contentType: a.headers.get("content-type") ?? "", headers: { "access-control-allow-origin": "*" }, body: Buffer.from(await a.arrayBuffer()) });
});
await p.goto(base + "/race", { waitUntil: "load" });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night", weather: "clear" })); });
await p.reload({ waitUntil: "load" });
for (let i = 0; i < 15; i++) {
  await p.locator("text=START ENGINE").first().click({ timeout: 15000 }).catch(() => {});
  if (await p.waitForFunction(() => !!window.__grnEngine?.sound, null, { timeout: 20000 }).then(() => 1, () => 0)) break;
}
await p.waitForTimeout(3000);
console.log("game up");
await p.evaluate(() => {
  const e = window.__grnEngine;
  e.setPaused(true);
  window.requestAnimationFrame = () => 0; // nothing to see: one frame of software rendering costs more than a second of game
  e.applyQualityTier?.("low");
  const rec = (window.__rec = { t: 0, on: false, calls: [] });
  const wrap = (name, obj, skip) => {
    if (!obj) return;
    for (let q = Object.getPrototypeOf(obj); q && q !== Object.prototype; q = Object.getPrototypeOf(q)) {
      for (const k of Object.getOwnPropertyNames(q)) {
        const d = Object.getOwnPropertyDescriptor(q, k);
        if (k === "constructor" || typeof d.value !== "function" || skip.includes(k)) continue;
        const f = d.value;
        let depth = 0;
        obj[k] = function (...a) {
          if (rec.on && depth === 0 && !window.__inside) rec.calls.push([+rec.t.toFixed(4), name, k, JSON.parse(JSON.stringify(a))]);
          const was = window.__inside;
          window.__inside = true; depth++;
          try { return f.apply(this, a); } finally { depth--; window.__inside = was; }
        };
      }
    }
  };
  // Only what the game calls from outside: a method calling another of its own is not a second event.
  wrap("sound", e.sound, ["resume", "dispose", "debugState", "setPaused"]);
  wrap("music", e.music, ["dispose", "nowPlaying"]);
  wrap("voice", e.voice, ["dispose", "attachMix"]);
  window.__scene = async (def) => {
    const step = new Function("e", "i", "T", "S", def.step);
    const S = {};
    e.setWeather(def.wx ?? "clear"); e.weather.wetness = def.wx ? 1 : 0;
    const far = () => { const f = e.track.wrap(e.player.s + e.track.length / 2); for (const c of e.traffic) c.s = f; };
    if (def.setup) new Function("e", "S", def.setup)(e, S);
    const N = Math.round(def.sec * 60), pre = def.pre ?? 40;
    rec.calls = [];
    for (let i = -pre; i < N; i++) {
      rec.on = i >= 0; rec.t = i / 60;
      step(e, i, i / 60, S);
      if (!def.traffic) far();
      e.update(1 / 60);
      if (S.after) S.after(e, i);
      if (i % 30 === 0) await new Promise((f) => setTimeout(f, 0));
    }
    rec.on = false;
    const eng = e.tune.engine, x = e.tune.exhaust;
    const setup = [["sound", "setEngine", [JSON.parse(JSON.stringify(eng))]], ["sound", "configureAspiration", [e.tune.aspiration === "super" ? "super" : e.tune.boostMult > 0 ? "turbo" : "none"]],
      ["sound", "setHorn", [e.tune.lengthM]], ["sound", "setExhaust", [x.pitch, x.rasp, x.loud, x.tone]]];
    return { sec: def.sec, calls: rec.calls, setup, engine: eng.id, end: { kmh: Math.round(e.player.speed * 3.6), gear: e.gearHeld } };
  };
});
const hold = (kmh) => `const v = e.player.speed * 3.6, k = Math.max(0, Math.min(1, 0.32 + (${kmh} - v) * 0.05)); e.setTouchInput({ steer: 0, throttle: k, brake: 0 });`;
const at = (s, kmh) => `e.keys?.clear?.(); e.nosCharge = 1; e.tune.hasNos = true; e.player.s = ${s}; e.player.lat = -1.75; e.player.speed = ${kmh} / 3.6; e.prevSpeed = e.player.speed; e.heading = 0; e.driftYaw = 0; if (e.rival) { e.rival.s = e.track.wrap(e.player.s + e.track.length / 2); }`;
const SCENES = {
  idle: { sec: 5, setup: at(2203, 0), step: "e.setTouchInput({ steer: 0, throttle: 0, brake: 0 });" },
  cruise: { sec: 14, setup: at(2203, 100), step: hold(100), traffic: true },
  gears: { sec: 15, setup: at(4200, 0), step: "e.setTouchInput({ steer: 0, throttle: i < 0 ? 0 : 1, brake: 0 });" },
  brake: { sec: 6, setup: at(4200, 210), step: "e.setTouchInput({ steer: 0, throttle: i < 30 ? 1 : 0, brake: i < 30 ? 0 : 1 });" },
  nos: { sec: 7, setup: at(4200, 120), step: "e.setTouchInput({ steer: 0, throttle: 1, brake: 0 }); if (i === 60) e.keys.add('n'); if (i === 290) e.keys.delete('n');" },
  drift: { sec: 7, setup: at(2400, 130), step: "e.touch.drift = i > 20 && i < 300; e.setTouchInput({ steer: i > 20 && i < 300 ? 0.9 : 0, throttle: 0.9, brake: 0 });" },
  crash: { sec: 6, setup: at(4200, 150), step: "e.setTouchInput({ steer: i > 40 && i < 110 ? 1 : 0, throttle: 0.8, brake: 0 });" },
  rain: { sec: 10, wx: "downpour", setup: at(1300, 100), step: hold(100) },
  voice: { sec: 11, setup: at(2203, 120), step: hold(130) + "if (i === 150) e.voice.speak(e.rival.def.lines.intro, e.rival.def.voice, e.rival.def.id + '-intro');" },
  start: { sec: 13, pre: 5, setup: at(2203, 60), step: "if (i === 0) e.beginBattleCinematic(e.rival); if (!e.cine) e.setTouchInput({ steer: 0, throttle: e.inBattle ? 1 : 0.2, brake: 0 });" },
  battle: { sec: 14, setup: at(4200, 200) + "; e.startBattle(e.rival, true);", step: "e.setTouchInput({ steer: 0, throttle: 1, brake: 0 }); if (e.rival) { e.rival.s = e.track.wrap(e.player.s + 9); e.rival.speed = e.player.speed; } if (i === 180) e.keys.add('n'); if (i === 420) e.keys.delete('n'); if (i === 540) { e.sound.bump(1.4); e.sound.scrape(0.9); }" },
};
for (const [n, d] of Object.entries(SCENES)) {
  if (only && !only.split(",").includes(n)) continue;
  const t = Date.now();
  const r = await p.evaluate((d) => window.__scene(d), d).catch((e) => ({ err: e.message.slice(0, 200) }));
  if (r.err) { console.log(n, "FAILED", r.err); continue; }
  writeFileSync(`${out}/${n}.json`, JSON.stringify(r));
  const kinds = {};
  for (const c of r.calls) if (c[2] !== "update" && c[2] !== "setIntensity" && c[2] !== "setNos") kinds[`${c[1]}.${c[2]}`] = (kinds[`${c[1]}.${c[2]}`] ?? 0) + 1;
  console.log(n, r.calls.length, "calls", JSON.stringify(r.end), JSON.stringify(kinds), ((Date.now() - t) / 1000).toFixed(0) + " s");
}
console.log("recorded");
await b.close();
