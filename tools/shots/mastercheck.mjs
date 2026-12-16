#!/usr/bin/env node
// What leaves the machine, scene by scene — with and without the loudness
// gains from src/game/loudness.ts.
//
//   npm run dev
//   npm run check:master                 # levelled, as shipped
//   npm run check:master -- --before     # loudness.json blocked: every gain 1
//   npm run check:master -- --json out.json   # also write the numbers
//
// (npm runs it under node --experimental-strip-types, so it can import
// src/game/loudness.ts and use the very law the game uses.)
//
// Taps the SoundEngine's output (after the limiter and the ceiling, which
// is what the speakers get) with an AnalyserNode, the way tests/audio.mjs
// does, and calibrates that tap against a sine of known level first: an
// analyser in a headless browser with no audio device can return small
// plausible numbers while measuring nothing.
//
// Scenes are measured as RMS and peak in dBFS and the limiter's gain
// reduction. The effects are measured as BURSTS on top of an idling car,
// reported as the peak over the next 700 ms and the power they ADD to the
// same cruise measured the same way a moment before.
//
// The music and the voice lines are NOT played through their <audio>
// elements: a headless Chromium never starts media elements (readyState
// stays 0), so they read silence. They are decoded and played into the
// same buses the game routes them to — the music's own master gain node,
// and the sound engine's mix bus — with the gain src/game/loudness.ts
// gives that file. That checks the levels and the sum, not the element
// wiring, which the page confirms separately (music.norm holds the gain).
import { chromium } from "playwright-core";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gainFor, setLoudnessTable } from "../../src/game/loudness.ts";

const BEFORE = process.argv.includes("--before");
const jsonAt = process.argv.indexOf("--json");
const JSON_OUT = jsonAt >= 0 ? process.argv[jsonAt + 1] : null;
const C = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium/chrome-linux/chrome`,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
  "/opt/pw-browsers/chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);
setLoudnessTable(JSON.parse(readFileSync("public/audio/loudness.json", "utf8")).files);
const G = (key) => (BEFORE ? 1 : gainFor(key));
const VOICE_IDS = ["announcer-start", "abu-shanab-intro", "abu-shanab-lose", "bint-aldeera-win", "shabah-alkhaleej-lose"];
const GAINS = {
  music: G("music/cruise.mp3"),
  voices: Object.fromEntries(VOICE_IDS.map((id) => [id, G(`voices/${id}.mp3`)])),
};
const exe = C.find((p) => existsSync(p));
if (!exe) { console.error("no Chromium: set CHROME_PATH"); process.exit(2); }

const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage",
         "--autoplay-policy=no-user-gesture-required"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
if (BEFORE) await page.route("**/audio/loudness.json", (r) => r.abort());

await page.addInitScript(() => {
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" });
await page.getByText(/START ENGINE|CONTINUE/).first().click();
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 300000 });
await page.evaluate(() => window.__grnEngine?.skipCinematic?.());
await page.evaluate(() => window.__grnEngine.sound?.resume());
await page.waitForTimeout(4000); // samples and the loudness table decode

const r = await page.evaluate(async (GAINS) => {
  const eng = window.__grnEngine;
  const s = eng.sound;
  const ctx = s.ctx;
  const tap = ctx.createAnalyser();
  tap.fftSize = 2048;
  const buf = new Float32Array(tap.fftSize);
  const sink = ctx.createGain();
  sink.gain.value = 0;
  tap.connect(sink).connect(ctx.destination);
  s.outputTap.connect(tap);
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const dbfs = (x) => (x > 1e-9 ? +(20 * Math.log10(x)).toFixed(1) : -120);

  // Calibration: a 0.5 sine must read back as 0.5.
  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  og.gain.value = 0.5;
  osc.frequency.value = 220;
  osc.connect(og).connect(tap);
  osc.start();
  await wait(450);
  let calPeak = 0;
  for (let t0 = performance.now(); performance.now() - t0 < 250; await wait(8)) {
    tap.getFloatTimeDomainData(buf);
    for (let i = 0; i < buf.length; i++) calPeak = Math.max(calPeak, Math.abs(buf[i]));
  }
  osc.stop();
  og.disconnect();
  await wait(450);

  // Pause the game so it stops writing its own frames, then un-pause the
  // sound: engine.setPaused() mutes the master, and a muted master is
  // the measurement mistake sound.ts documents at MASTER_GAIN.
  eng.setPaused(true);
  s.setPaused(false);

  const read = async (ms, onTick) => {
    let peak = 0, sumSq = 0, n = 0, red = 0;
    for (let t0 = performance.now(); performance.now() - t0 < ms; await wait(8)) {
      if (onTick) onTick();
      tap.getFloatTimeDomainData(buf);
      for (let i = 0; i < buf.length; i++) {
        const v = Math.abs(buf[i]);
        if (v > peak) peak = v;
        sumSq += buf[i] * buf[i];
        n++;
      }
      red = Math.min(red, s.limiter?.reduction ?? 0);
    }
    return { peak, rms: Math.sqrt(sumSq / Math.max(1, n)), red };
  };
  const scene = async (frame, ms = 700) => {
    for (let i = 0; i < 10; i++) s.update(frame);
    await wait(500);
    return read(ms, () => s.update(frame));
  };
  const out = (m) => ({ peakDb: dbfs(m.peak), rmsDb: dbfs(m.rms), limiterDb: +m.red.toFixed(2), rms: m.rms, peak: m.peak });

  const L = { x: 0, y: 2, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 };
  const quiet = { speedKmh: 0, throttle: 0, rpmFrac: 0.1, gear: 0, skid: 0, listener: L };
  const cruise = { ...quiet, speedKmh: 110, throttle: 0.5, rpmFrac: 0.5, gear: 4 };
  const flat = { ...quiet, speedKmh: 300, throttle: 1, rpmFrac: 0.97, gear: 6, rumble: 1, coast: 1 };
  const slide = { ...cruise, skid: 1, yaw: 0.6, speedKmh: 140, rpmFrac: 0.7, throttle: 0.8 };

  const res = { calPeak: +calPeak.toFixed(3), scenes: {}, bursts: {}, adds: {} };

  // The music is mixed by the engine itself; take it out for a baseline.
  const music = eng.music;
  music?.setVolume?.(0);
  await wait(600);
  res.scenes.idle = out(await scene(quiet));
  res.scenes.cruise = out(await scene(cruise));
  res.scenes.flatOut = out(await scene(flat));
  const slideM = await scene(slide);
  res.scenes.slide = out(slideM);
  const cruiseM = await scene(cruise);

  // The slide bed on its own: the power the skid adds to a cruise.
  const addDb = (withM, withoutM) =>
    +(10 * Math.log10(Math.max(1e-12, withM.rms ** 2 - withoutM.rms ** 2) )).toFixed(1);
  res.adds.slideBed = addDb(slideM, cruiseM);

  // One-shots, as bursts over a cruise, each against a baseline taken the
  // same way a moment before it.
  const burst = async (name, fire) => {
    for (let i = 0; i < 10; i++) s.update(cruise);
    await wait(900);
    const base = await read(700, () => s.update(cruise));
    await wait(900);
    let fired = false;
    const m = await read(700, () => {
      s.update(cruise);
      if (!fired) { fired = true; fire(); }
    });
    res.bursts[name] = { ...out(m), addedDb: addDb(m, base) };
  };
  await burst("bump", () => s.bump(1));
  await burst("scrape", () => s.scrape(1));
  await burst("blowoff", () => s.blowOff());
  await burst("flash", () => s.flashClick());
  await burst("backfire", () => s.backfire(1));
  await burst("nosKick", () => s.nosKick());
  await burst("shift", () => s.shiftHiss());

  const decode = async (url) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());

  // Music: the cruise bed into the music's own master, as the element
  // would be, at the gain loudness.ts gives it (and the 0.75..1 intensity
  // level the music class rides it at, here its middle, 0.9).
  if (music) {
    const base = await scene(quiet, 1200);
    const buf = await decode("/music/cruise.mp3");
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = 0.9 * GAINS.music;
    src.connect(g).connect(music.master);
    music.master.gain.cancelScheduledValues(ctx.currentTime);
    music.master.gain.value = 0.32;
    src.start();
    await wait(1500);
    const withMusic = await scene(quiet, 1500);
    res.adds.music = addDb(withMusic, base);
    res.scenes.idleWithMusic = out(withMusic);
    src.stop();
    g.disconnect();
  }

  // Voice lines: each into the mix bus through its trim, over a quiet scene.
  res.adds.voice = {};
  const base = await scene(quiet, 1000);
  for (const [id, gain] of Object.entries(GAINS.voices)) {
    const buf = await decode(`/voices/${id}.mp3`);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.9 * gain;
    src.connect(g).connect(s.mixBus);
    src.start();
    await wait(300);
    const m = await read(Math.min(2500, buf.duration * 1000 - 400), () => s.update(quiet));
    res.adds.voice[id] = addDb(m, base);
    src.stop();
    g.disconnect();
    await wait(400);
  }
  return res;
}, GAINS);

const mode = BEFORE ? "BEFORE (every gain 1)" : "AFTER (levelled)";
console.log(`\nmaster output, ${mode}    tap calibration: a 0.5 sine reads ${r.calPeak}\n`);
const row = (n, m) => console.log(`  ${n.padEnd(16)} peak ${String(m.peakDb).padStart(6)} dBFS   rms ${String(m.rmsDb).padStart(6)} dBFS   limiter ${String(m.limiterDb).padStart(6)} dB`);
console.log("scenes (music off)");
for (const [k, m] of Object.entries(r.scenes)) row(k, m);
console.log("\none-shot bursts over a 110 km/h cruise (peak over 700 ms)");
for (const [k, m] of Object.entries(r.bursts)) { row(k, m); console.log(`${"".padEnd(18)}adds ${String(m.addedDb).padStart(6)} dBFS over the cruise`); }
console.log("\npower each layer adds, dBFS (rms of the difference)");
console.log(`  slide bed        ${r.adds.slideBed}`);
console.log(`  music            ${r.adds.music ?? "n/a"}`);
if (r.adds.voice) for (const [k, v] of Object.entries(r.adds.voice)) console.log(`  voice ${k.padEnd(22)} ${v}`);
if (r.adds.voiceError) console.log(`  voice: ${r.adds.voiceError}`);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ mode, ...r }, null, 1) + "\n");
await browser.close();
