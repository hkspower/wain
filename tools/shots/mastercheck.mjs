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
// is what the speakers get) with a ScriptProcessor on the audio thread, not a polled analyser as tests/audio.mjs
// does, and calibrates that tap against a sine of known level first: an
// analyser in a headless browser with no audio device can return small
// plausible numbers while measuring nothing.
//
// Scenes are measured as RMS and peak in dBFS and the limiter's gain
// reduction. The effects are measured as BURSTS on top of an idling car,
// reported by their loudest ~85 ms window and peak over an idling car.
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
  // The tap is a ScriptProcessor on the sound engine's output (after the
  // limiter and the ceiling). It runs on the audio thread, one callback
  // per 4096 samples, so it sees every sample whatever the page's timers
  // are doing: a polled AnalyserNode in a headless browser under load
  // returned a handful of reads per second and left the 100 ms windows
  // empty. Each block is about 85 ms at 48 kHz.
  const blocks = [];
  const sp = ctx.createScriptProcessor(4096, 1, 1);
  sp.onaudioprocess = (ev) => {
    const d = ev.inputBuffer.getChannelData(0);
    let sq = 0, pk = 0;
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i]);
      if (v > pk) pk = v;
      sq += d[i] * d[i];
    }
    blocks.push({ rms: Math.sqrt(sq / d.length), peak: pk, red: s.limiter?.reduction ?? 0 });
  };
  const sink = ctx.createGain();
  sink.gain.value = 0;
  sp.connect(sink).connect(ctx.destination);
  s.outputTap.connect(sp);
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const dbfs = (x) => (x > 1e-9 ? +(20 * Math.log10(x)).toFixed(1) : -120);

  // Calibration: a 0.5 sine into the same tap must read back as 0.5.
  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  og.gain.value = 0.5;
  osc.frequency.value = 220;
  osc.connect(og).connect(sp);
  const calFrom = blocks.length;
  osc.start();
  await wait(900);
  const calPeak = Math.max(0, ...blocks.slice(calFrom + 1).map((b) => b.peak));
  osc.stop();
  og.disconnect();
  await wait(450);

  // Pause the game so it stops writing its own frames, then un-pause the
  // sound: engine.setPaused() mutes the master, and a muted master is
  // the measurement mistake sound.ts documents at MASTER_GAIN.
  eng.setPaused(true);
  s.setPaused(false);

  const L = { x: 0, y: 2, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 };
  const quiet = { speedKmh: 0, throttle: 0, rpmFrac: 0.1, gear: 0, skid: 0, listener: L };
  const cruise = { ...quiet, speedKmh: 110, throttle: 0.5, rpmFrac: 0.5, gear: 4 };
  const flat = { ...quiet, speedKmh: 300, throttle: 1, rpmFrac: 0.97, gear: 6, rumble: 1, coast: 1 };
  const slide = { ...cruise, skid: 1, yaw: 0.6, speedKmh: 140, rpmFrac: 0.7, throttle: 0.8 };

  const res = { calPeak: +calPeak.toFixed(3), scenes: {}, bursts: {}, adds: {} };
  // Which recorded effects are decoded and loaded. A one-shot whose sample
  // is not here plays its synth fallback, and the loudness gains are not
  // exercised at all; the report says so rather than leaving it to be
  // inferred from the numbers.
  res.samples = {
    loaded: [...(s.samples?.keys?.() ?? [])],
    gains: Object.fromEntries([...(s.samples?.entries?.() ?? [])].map(([k, v]) => [k, +v.gain.toFixed(3)])),
    skidBed: s.sampleSkidGain ? +(s.sampleSkidGain.userData ?? 1).toFixed(3) : null,
  };

  // The blocks captured while `onTick` drives the scene for `ms`: each
  // one is a window of about 85 ms. The first is dropped, as it may start
  // before the read did.
  const series = async (ms, onTick) => {
    const from = blocks.length;
    for (let t0 = performance.now(); performance.now() - t0 < ms; await wait(20)) {
      if (onTick) onTick();
    }
    const got = blocks.slice(from + 1);
    return { wins: got.map((b) => b.rms), peak: Math.max(0, ...got.map((b) => b.peak)), red: Math.min(0, ...got.map((b) => b.red)) };
  };
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const mean = (xs) => Math.sqrt(xs.reduce((a, b) => a + b * b, 0) / Math.max(1, xs.length));
  const summary = (m) => ({
    peakDb: dbfs(m.peak),
    loudestDb: dbfs(Math.max(0, ...m.wins)),
    meanDb: dbfs(mean(m.wins)),
    floorDb: dbfs(median(m.wins)),
    limiterDb: +m.red.toFixed(2),
  });

  // The music is mixed by the engine itself; take it out for a baseline.
  const music = eng.music;
  music?.setVolume?.(0);
  await wait(600);

  // Steady scenes, music off. The slide bed is judged against the same
  // car without the slide.
  for (const [name, frame] of [["idle", quiet], ["cruise", cruise], ["flatOut", flat], ["slide", slide]]) {
    res.scenes[name] = summary(await series(1200, () => s.update(frame)));
  }

  // One-shots over an IDLING car, which is quiet enough that a short
  // sound is the loudest thing in the window: the loudest window window
  // and the peak, to be read against the cruise and flat-out figures above.
  const oneShot = async (name, fire) => {
    for (let i = 0; i < 10; i++) s.update(quiet);
    await wait(900);
    let fired = false;
    const m = await series(1400, () => {
      s.update(quiet);
      if (!fired) { fired = true; fire(); }
    });
    res.bursts[name] = summary(m);
  };
  await oneShot("bump", () => s.bump(1));
  await oneShot("scrape", () => s.scrape(1));
  await oneShot("blowoff", () => s.blowOff());
  await oneShot("flash", () => s.flashClick());
  await oneShot("backfire", () => s.backfire(1));
  await oneShot("nosKick", () => s.nosKick());
  await oneShot("shift", () => s.shiftHiss());

  const decode = async (url) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());

  // Music: the cruise bed into the music's own master, as the element
  // would be, at the gain loudness.ts gives it (and the 0.75..1 intensity
  // level the music class rides it at, here 0.9).
  if (music) {
    const buf2 = await decode("/audio/music/cruise.mp3");
    const src = ctx.createBufferSource();
    src.buffer = buf2;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = 0.9 * GAINS.music;
    src.connect(g).connect(music.master);
    music.master.gain.cancelScheduledValues(ctx.currentTime);
    music.master.gain.value = 0.32;
    src.start();
    await wait(1500);
    res.scenes.musicOverIdle = summary(await series(1500, () => s.update(quiet)));
    src.stop();
    g.disconnect();
    await wait(600);
  }

  // Voice lines: each into the mix bus through its trim, over an idling
  // car with the music off, judged by its loudest window window and its
  // mean over the line.
  res.voice = {};
  for (const [id, gain] of Object.entries(GAINS.voices)) {
    const vb = await decode(`/audio/voices/${id}.mp3`);
    const src = ctx.createBufferSource();
    src.buffer = vb;
    const g = ctx.createGain();
    g.gain.value = 0.9 * gain;
    src.connect(g).connect(s.mixBus);
    for (let i = 0; i < 6; i++) s.update(quiet);
    await wait(400);
    src.start();
    const m = await series(Math.max(600, vb.duration * 1000), () => s.update(quiet));
    res.voice[id] = { gainDb: +(20 * Math.log10(gain)).toFixed(1), ...summary(m) };
    src.stop();
    g.disconnect();
    await wait(400);
  }
  return res;
}, GAINS);

const mode = BEFORE ? "BEFORE (every gain 1)" : "AFTER (levelled)";
console.log(`\nmaster output, ${mode}    tap calibration: a 0.5 sine reads ${r.calPeak}\n`);
const row = (n, m) =>
  console.log(`  ${n.padEnd(24)} peak ${String(m.peakDb).padStart(6)}   loudest window ${String(m.loudestDb).padStart(6)}   mean ${String(m.meanDb).padStart(6)}   limiter ${String(m.limiterDb).padStart(5)} dB`);
console.log(`recorded effects loaded: ${r.samples.loaded.join(", ") || "none"}`);
console.log(`  sample gains (manifest trim x loudness gain): ${JSON.stringify(r.samples.gains)}   skid bed ${r.samples.skidBed}\n`);
console.log("dBFS at the output.  steady scenes, music off");
for (const [k, m] of Object.entries(r.scenes)) row(k, m);
console.log("\none-shots over an idling car (loudest window and peak)");
for (const [k, m] of Object.entries(r.bursts)) row(k, m);
console.log("\nvoice lines over an idling car, music off");
for (const [k, m] of Object.entries(r.voice)) row(`${k} (${m.gainDb >= 0 ? "+" : ""}${m.gainDb} dB)`, m);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ mode, ...r }, null, 1) + "\n");
await browser.close();
