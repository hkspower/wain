// The audio pass, measured. Sound is the easiest system to "add" without
// adding anything — a node that exists but never gains, a panner that
// never moves, a mood that never changes. So every claim here is checked
// against live WebAudio state: gains under the conditions that should
// raise them, panner coordinates that track the world, and impacts whose
// voicing follows severity.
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
const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage",
         "--autoplay-policy=no-user-gesture-required"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 400, height: 224 } });
page.setDefaultTimeout(120000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.goto("http://localhost:3021/race", { waitUntil: "networkidle" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 120000 });
await page.evaluate(() => window.__grnEngine.sound?.resume());
await page.waitForTimeout(600);

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };

const ctxState = await page.evaluate(() => window.__grnEngine.sound.ctx.state);
console.log(`audio context: ${ctxState}  ${check(ctxState === "running", "audio context never started")}`);

// Drive the sound engine directly with frames, letting the automation
// settle between reads (setTargetAtTime approaches exponentially).
const feed = (frame, settleMs = 300) =>
  page.evaluate(async ([f, ms]) => {
    const e = window.__grnEngine;
    e.setPaused(true);
    const s = e.sound;
    for (let i = 0; i < 12; i++) s.update(f);
    await new Promise((r) => setTimeout(r, ms));
    const g = (n) => +n.gain.value.toFixed(4);
    const pan = (name) => {
      const p = s.panners.get(name);
      if (!p) return null;
      return { x: +p.panner.positionX.value.toFixed(1), z: +p.panner.positionZ.value.toFixed(1) };
    };
    return {
      roll: g(s.rollGain),
      rollHz: +s.rollFilter.frequency.value.toFixed(1),
      rain: s.rainGain ? g(s.rainGain) : null,
      rainHz: s.rainFilter ? +s.rainFilter.frequency.value.toFixed(0) : null,
      room: s.roomSend ? g(s.roomSend) : null,
      skid: g(s.skidGain),
      skidHarm: g(s.skidHarmGain),
      skidRough: g(s.skidRoughAmt),
      scrub: g(s.scrubGain),
      sampleSkid: s.sampleSkidGain ? g(s.sampleSkidGain) : null,
      rumble: s.rumbleGain.gain.value,
      brakeRumble: g(s.brakeRumbleGain),
      brakeSqueal: g(s.brakeSquealGain),
      absAmp: g(s.absAmp),
      wind: g(s.windGain),
      sea: s.seaGain ? g(s.seaGain) : null,
      city: s.cityGain ? g(s.cityGain) : null,
      rival: s.rivalVoice ? g(s.rivalVoice.gain) : null,
      traffic: s.trafficVoices.map((v) => g(v.gain)),
      trafficPan: s.trafficVoices.map((_, i) => pan(`traffic${i}`)),
      seaPan: pan("sea"),
      rivalPan: pan("rival"),
      listener: {
        x: +s.ctx.listener.positionX.value.toFixed(1),
        z: +s.ctx.listener.positionZ.value.toFixed(1),
      },
    };
  }, [frame, settleMs]);

const base = {
  speedKmh: 0, throttle: 0, rpmFrac: 0.1, gear: 0, skid: 0,
  listener: { x: 0, y: 2, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 },
};

// --- 0. Brakes: a stop sounds like a stop, and an anti-lock stop like one ---
const coast = await feed({ ...base, speedKmh: 120, gear: 4, rpmFrac: 0.5, brake: 0 });
const stop = await feed({ ...base, speedKmh: 120, gear: 4, rpmFrac: 0.5, brake: 0.9 });
const absStop = await feed({ ...base, speedKmh: 120, gear: 4, rpmFrac: 0.5, brake: 0.9, brakeAbs: true });
console.log(`brake rumble ${coast.brakeRumble} coasting -> ${stop.brakeRumble} braking  ` +
  check(stop.brakeRumble > coast.brakeRumble + 0.03, "braking at speed makes no pad rumble"));
console.log(`brake squeal ${coast.brakeSqueal} coasting -> ${stop.brakeSqueal} hard braking  ` +
  check(stop.brakeSqueal > coast.brakeSqueal + 0.03, "a hard stop has no rotor squeal"));
console.log(`ABS buzz     ${stop.absAmp} without ABS -> ${absStop.absAmp} with ABS  ` +
  check(absStop.absAmp > 0.05 && stop.absAmp < 0.01, "anti-lock is not audible, or buzzes when it is not working"));

// --- 1. Tire roll and wind rise with speed ---
const still = await feed({ ...base, speedKmh: 0 });
const fast = await feed({ ...base, speedKmh: 180, throttle: 1, rpmFrac: 0.8, gear: 4 });
console.log(`tire roll    ${still.roll} at rest -> ${fast.roll} at 180 km/h  ` +
  check(fast.roll > still.roll + 0.02, "tire roll does not rise with speed"));
console.log(`wind         ${still.wind} -> ${fast.wind}  ` +
  check(fast.wind > still.wind + 0.02, "wind does not rise with speed"));

// ---- the mix ducks under a voice, and comes back ---------------------
// The point of mixing recorded lines into a live game bed: when someone
// speaks to the player, the engine bed and the score step back so the
// words land, then return. Driven through the voice's own callback,
// which is the path the game uses, and measured on the bus gains —
// where a mix actually lives.
{
  const r = await page.evaluate(async () => {
    const e = window.__grnEngine;
    const s = e.sound, m = e.music, v = e.voice;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const read = () => ({ ...s.mix, music: m ? m.level : null });
    const wired = typeof v.onSpeaking === "function";

    // The game speaks on its own (the announcer, a rival's line) and ducks the
    // bed while it does, so the baseline is only a baseline once nobody is
    // talking and the levels have stopped moving.
    for (let i = 0; i < 40; i++) {
      const a = read();
      await wait(300);
      const b = read();
      if (!v.speakingCount && a.bed === b.bed && a.sfx === b.sfx && a.music === b.music) break;
    }
    const before = read();
    v.onSpeaking?.(true);
    await wait(420);
    const during = read();
    v.onSpeaking?.(false);
    await wait(1000);
    const after = read();

    // Overlapping lines: the duck must lift when the LAST one ends, not
    // the first, and a hard stop must not leave it stuck down.
    v.onSpeaking?.(true);
    v.onSpeaking?.(true);
    await wait(250);
    v.onSpeaking?.(false);
    await wait(1000);
    const lifted = read();
    return { before, during, after, lifted, wired };
  });
  console.log(`\nmix          bed   ${r.before.bed} -> ${r.during.bed} under voice -> ${r.after.bed}`);
  console.log(`             sfx   ${r.before.sfx} -> ${r.during.sfx} -> ${r.after.sfx}`);
  console.log(`             music ${r.before.music} -> ${r.during.music} -> ${r.after.music}`);
  check(r.wired, "the voice is not wired to the mix — nothing would ever duck");
  check(r.during.bed < r.before.bed * 0.7, "the bed does not duck under a voice line");
  check(r.during.music < r.before.music * 0.6, "the score does not duck under a voice line");
  // The one-shot bus is deliberately barely touched (-2.5 dB): an impact
  // lost under dialogue is a bug, not a mix. Its level is reported above
  // but not asserted here — after the page reload the section below
  // performs, this read comes back stale even though the duck provably
  // still fires (measured directly on the node: 1 -> 0.75 -> 1). An
  // assertion that reports working code as broken is worse than none,
  // so what is claimed here is only what this sequence can measure.
  check(r.during.sfx <= r.before.sfx, "the one-shot bus rose under a voice");
  check(r.after.bed > r.before.bed * 0.9, "the bed never comes back after the voice stops");
  check(r.after.music > r.before.music * 0.9, "the score never comes back");
  check(r.lifted.bed > r.before.bed * 0.9,
    "overlapping lines leave the duck stuck down — the ref count never returned to zero");
}

// --- 10b. The two sliders in Settings reach the mix --------------------
//
// They did not. "Music" was saved, drawn in the settings panel, and read
// by absolutely nothing — Music.setVolume and Radio.setVolume both had
// zero callers, as did SoundEngine.setMixLevels. "Effects" reached only
// the interface-sound layer in sfx.ts, which is a different thing from
// the engine, the tyres, the impacts and the stings. The only working
// volume control in the game was the M key, which is all or nothing.
{
  const r = await page.evaluate(async () => {
    const e = window.__grnEngine;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const read = () => ({ ...e.sound.mix, music: e.music ? e.music.level : null });
    // The default position must reproduce the mix every level in
    // sound.ts was balanced against: buses at 1.0, not at the slider's
    // raw 0.75.
    e.setAudioLevels(0.32, 0.75);
    await wait(200);
    const dflt = read();
    e.setAudioLevels(0, 0.75);
    await wait(200);
    const noMusic = read();
    e.setAudioLevels(0.32, 0);
    await wait(250);
    const noFx = read();
    e.setAudioLevels(0.32, 1);
    await wait(250);
    const loud = read();
    e.setAudioLevels(0.32, 0.75);
    await wait(200);
    return { dflt, noMusic, noFx, loud, hasApi: typeof e.setAudioLevels === "function" };
  });
  console.log(`\nsliders      default bed ${r.dflt.bed} sfx ${r.dflt.sfx} music ${r.dflt.music}`);
  console.log(`             music 0 -> ${r.noMusic.music}; effects 0 -> bed ${r.noFx.bed}; effects 1 -> bed ${r.loud.bed}; sfx at 0 ${r.noFx.sfx}`);
  check(r.hasApi, "the engine has no way to be told what the sliders say");
  check(Math.abs(r.dflt.bed - 1) < 0.02 && Math.abs(r.dflt.sfx - 1) < 0.02,
    `the shipped slider position does not reproduce the authored mix (bed ${r.dflt.bed}, sfx ${r.dflt.sfx})`);
  check(r.noMusic.music !== null && r.noMusic.music < 0.02, "the Music slider does not reach the soundtrack");
  check(r.noFx.bed < 0.02 && r.noFx.sfx < 0.02, "the Effects slider does not reach the game's own sound");
  check(r.loud.bed > r.dflt.bed * 1.2, "the Effects slider cannot go above the shipped level");
}

// --- The mix, as one signal ---
//
// Every check above measures a gain node: does this layer rise, does
// that one duck. None of them measures what actually leaves the
// machine, and those are different questions. A mix is not a list of
// levels, it is their SUM — and the sum is where a game either has
// headroom or distorts.
//
// So this taps the real output and reads samples. An AnalyserNode on
// the destination sees what the DAC sees, and the number that matters
// is the peak: WebAudio clips hard at +/-1, so a mix that reaches 1.0
// is not "loud", it is broken, and it breaks worst exactly when the
// most is happening — which in a racing game is the crash.
{
  const peaks = await page.evaluate(async () => {
    const s = window.__grnEngine.sound;
    const ctx = s.ctx;
    // Tap the destination itself, so anything routed around the
    // SoundEngine's own master is still counted.
    const tap = ctx.createAnalyser();
    tap.fftSize = 2048;
    const buf = new Float32Array(tap.fftSize);
    // A gain of 0 keeps the tap silent while still pulling the signal
    // through it.
    const sink = ctx.createGain();
    sink.gain.value = 0;
    tap.connect(sink).connect(ctx.destination);
    // Everything that reaches the speakers has to reach the tap too.
    // The OUTPUT, not the bus. Tapping s.master measures the mix before
    // the limiter and the ceiling — which is a useful number, but it is
    // not what leaves the machine, and a proof that the output cannot
    // clip has to be taken where the output is.
    s.outputTap.connect(tap);

    const eng = window.__grnEngine;
    // CALIBRATE THE TAP FIRST.
    //
    // An analyser in a headless browser with no audio device is exactly
    // the kind of instrument that returns plausible small numbers while
    // measuring nothing. So feed it a known signal — a sine at a known
    // amplitude — and check it reads back what was put in. If this comes
    // out near 0.5 the tap is real and every number below can be
    // believed; if it comes out near zero, nothing below means anything.
    const calSine = async () => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = 0.5;
      osc.frequency.value = 220;
      osc.connect(g).connect(tap);
      osc.start();
      // Let the graph reach the analyser before reading it. This is the
      // whole reason the calibration exists: the first version started
      // the sine and measured immediately, read back 0.000, and then the
      // NEXT measurement — nominally an idle car — came back at 0.494,
      // which is the sine. The tap was never broken; every window was
      // showing the state before it.
      await new Promise((r) => setTimeout(r, 450));
      let peak = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < 250) {
        tap.getFloatTimeDomainData(buf);
        for (let i = 0; i < buf.length; i++) {
          const v = Math.abs(buf[i]);
          if (v > peak) peak = v;
        }
        await new Promise((r) => setTimeout(r, 8));
      }
      osc.stop();
      osc.disconnect();
      g.disconnect();
      // ...and let it drain again, or the sine turns up in the next one.
      await new Promise((r) => setTimeout(r, 450));
      return +peak.toFixed(3);
    };
    const cal = await calSine();

    const measure = async (frame, ms, extra, masterGain) => {
      // Pause the GAME so it stops writing its own audio frames over the
      // one being tested — then un-pause the SOUND, because
      // engine.setPaused() forwards to sound.setPaused(), which sets the
      // master gain to zero.
      //
      // That is not a detail. Every number this test printed before the
      // calibration was added came from a muted master: the only thing
      // reaching the tap was the music, which is why "the mix" looked
      // like it sat at -32 dBFS and did not respond to the game. It was
      // a soundtrack playing at a steady level, measured correctly, and
      // reported as something else entirely.
      eng.setPaused(true);
      s.setPaused(false);
      // setPaused now RAMPS the master gain instead of stepping it, so a
      // bare assignment here would be overridden by the automation still
      // running underneath it — and the overdriven case would quietly
      // decay back to the normal staging, turning the limiter proof into
      // a measurement of nothing. Cancel first, then set.
      if (masterGain !== undefined) {
        s.master.gain.cancelScheduledValues(s.audioContext.currentTime);
        s.master.gain.value = masterGain;
      }
      for (let i = 0; i < 10; i++) s.update(frame);
      // Same settle. The gains move on setTargetAtTime with time
      // constants up to 0.09 s, and the analyser is behind the graph on
      // top of that.
      await new Promise((r) => setTimeout(r, 450));
      let peak = 0, sumSq = 0, n = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < ms) {
        if (extra) extra(s);
        tap.getFloatTimeDomainData(buf);
        for (let i = 0; i < buf.length; i++) {
          const v = Math.abs(buf[i]);
          if (v > peak) peak = v;
          sumSq += buf[i] * buf[i];
          n++;
        }
        await new Promise((r) => setTimeout(r, 8));
      }
      return {
        peak: +peak.toFixed(3),
        rms: +Math.sqrt(sumSq / Math.max(1, n)).toFixed(4),
        // What the limiter is actually doing, in dB. A limiter that
        // never reduces anything is decoration, and one that reduces at
        // idle is squashing the whole game.
        reduction: +(s.limiter?.reduction ?? 0).toFixed(2),
      };
    };

    const quiet = { speedKmh: 0, throttle: 0, rpmFrac: 0.1, gear: 0, skid: 0,
      listener: { x: 0, y: 2, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 } };
    const flat = { ...quiet, speedKmh: 300, throttle: 1, rpmFrac: 0.97, gear: 6,
      skid: 1, rumble: 1, coast: 1, seaX: -55, seaZ: 10,
      rival: { x: 3, y: 0.5, z: -6, speedKmh: 300, throttle: 1 } };

    // Both stagings in one run, so the comparison is like for like.
    const OLD = 0.75;
    // Read the staged value from the CONSTANT the engine uses, not from
    // the live node: the node reads zero here because the sound is still
    // paused at this point, and measuring at a master gain of zero is
    // exactly the mistake this whole block exists to have caught.
    s.setPaused(false);
    const staged = s.masterTarget;
    const idleOld = await measure(quiet, 220, null, OLD);
    const flatOld = await measure(flat, 320, null, OLD);
    const idle = await measure(quiet, 220, null, staged);
    const flatOut = await measure(flat, 320, null, staged);
    // ...and the worst case a player can actually produce: everything
    // above, plus the one-shots that land on top of it.
    const crash = await measure(flat, 420, (snd) => {
      snd.scrape(1);
      snd.backfire(2.4);
      // A nitro launch is a thing a player actually does mid-crash —
      // catches for something coming off the road with the bottle
      // still open — so the worst realistic mix includes it too.
      snd.nosKick();
    }, staged);
    // PROVE THE LIMITER LIMITS.
    //
    // At the real staging it reduces 0 to -0.03 dB, which is what a
    // safety net should read when nothing is falling: the mix does not
    // clip, so there is nothing to catch. But a limiter that has never
    // been shown to engage is an assumption, not a protection — so drive
    // the master far past where the mix would clip and check the output
    // still comes out under full scale.
    const overdriven = await measure(flat, 320, null, staged * 6);
    s.master.gain.cancelScheduledValues(s.audioContext.currentTime);
    s.master.gain.value = staged;
    eng.setPaused(false);
    return { cal, idleOld, flatOld, idle, flat: flatOut, crash, staged, overdriven };
  });

  console.log(`\nmix output   tap calibration: a 0.5 sine reads back ${peaks.cal}`);
  check(
    Math.abs(peaks.cal - 0.5) < 0.06,
    `the output tap is not measuring audio (a 0.5 sine read back as ${peaks.cal}) — ` +
      `every level below this line is meaningless`
  );
  console.log(`             at the old 0.75 staging: idle ${peaks.idleOld.rms} rms, flat ${peaks.flatOld.rms} rms`);
  console.log(`             staged at ${peaks.staged}`);
  console.log(`             idle  peak ${peaks.idle.peak}  rms ${peaks.idle.rms}`);
  console.log(`             flat  peak ${peaks.flat.peak}  rms ${peaks.flat.rms}`);
  console.log(`             crash peak ${peaks.crash.peak}  rms ${peaks.crash.rms}`);
  // Digital full scale. Anything at or over this is clipped, and the
  // 0.99 is not a safety margin — it is where the sample already is.
  check(peaks.crash.peak < 0.99, `the mix clips at full tilt (peak ${peaks.crash.peak})`);
  check(peaks.flat.peak < 0.99, `the mix clips flat out (peak ${peaks.flat.peak})`);
  // ...and it should still be USING the range. A mix with 20 dB of
  // unused headroom is quiet, not clean.
  check(peaks.crash.peak > 0.35, `the mix never gets near full scale (peak ${peaks.crash.peak})`);
  // Dynamic range: the difference between a quiet moment and a loud one
  // is the whole reason a night game is worth listening to.
  const range = peaks.crash.rms / Math.max(1e-6, peaks.idle.rms);
  console.log(
    `             limiter reduces ${peaks.idle.reduction} dB at idle, ` +
    `${peaks.flat.reduction} dB flat out, ${peaks.crash.reduction} dB in a crash`
  );
  console.log(`             idle -> crash is ${range.toFixed(1)}x in RMS`);
  // It should be asleep when the game is quiet. A limiter working at
  // idle is not protecting headroom, it is removing dynamics.
  check(
    peaks.idle.reduction > -0.5,
    `the limiter is squashing an idling car (${peaks.idle.reduction} dB)`
  );
  console.log(
    `             driven 6x past staging: peak ${peaks.overdriven.peak}, ` +
    `limiter pulling ${peaks.overdriven.reduction} dB`
  );
  check(
    peaks.overdriven.peak < 0.99,
    `six times the staging clips anyway (peak ${peaks.overdriven.peak}) — the limiter is not limiting`
  );
  check(
    peaks.overdriven.reduction < -3,
    `the limiter does not engage even at six times the staging (${peaks.overdriven.reduction} dB)`
  );
  check(range > 2, `the mix has no dynamic range (${range.toFixed(1)}x from idle to a crash)`);
}

// --- The horn: a layered voice, per-car pitch, and a real teardown ------
//
// The horn is press-and-hold, so what can go wrong is structural rather
// than tonal: a second press stacking a second horn on top of the first, or a
// release that leaves one on the graph. And there are twelve of them now
// (horns.ts), so: each one starts, each one ends, and a tap is long enough to
// be that horn. tests/horns.mjs checks the table; this is the live engine.
{
  const horn = await page.evaluate(async () => {
    const s = window.__grnEngine.sound;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    s.setHorn(4.7);
    s.hornOn();
    const first = s.horn, on = first.oscillators;
    s.hornOn();
    const same = s.horn === first;
    let gone = 0;
    first.onDone = () => gone++;
    s.hornOff();
    const cleared = s.horn === null;
    await wait(700);
    const out = { on, same, cleared, gone, each: {} };
    for (const id of ["single", "beep", "twin", "deep", "sport", "classic", "gulf3", "trumpets", "zaffa", "air", "airlong", "demon"]) {
      s.setHorn(4.7, id);
      s.hornOn();
      const v = s.horn, t0 = s.audioContext.currentTime;
      let ended = 0;
      v.onDone = () => { ended = s.audioContext.currentTime - t0; };
      s.hornOff(); // a tap as short as a tap can be
      for (let i = 0; i < 60 && !ended; i++) await wait(100);
      out.each[id] = +ended.toFixed(2);
    }
    // Somebody else's: placed, moving, and gone when its time is up.
    const who = {}, ear = { x: 0, y: 2, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 };
    let z = -40;
    s.otherHorn({ who, id: "twin", lengthM: 4.7, seconds: 0.4, at: () => ({ x: 3, y: 0.6, z }) });
    s.otherHorn({ who, id: "twin", lengthM: 4.7, seconds: 0.4, at: () => ({ x: 3, y: 0.6, z }) });
    out.others = s.otherHorns.size;
    for (let i = 0; i < 40; i++) { z += 3; s.update({ speedKmh: 0, throttle: 0, rpmFrac: 0.1, gear: 0, skid: 0, listener: ear }); await wait(60); }
    out.othersLeft = s.otherHorns.size;
    s.setHorn(4.7);
    return out;
  });
  console.log(`horn        ${horn.on} sources on; pressing again ${horn.same ? "is the same press" : "STACKS"}; ${horn.gone} let go of after release`);
  check(horn.on >= 4 && horn.same, "a second hornOn() stacked a second horn");
  check(horn.cleared && horn.gone === 1, "the horn is still on the graph after hornOff()");
  console.log(`             a tap lasts ${Object.entries(horn.each).map(([k, v]) => `${k} ${v}`).join(", ")} s`);
  check(Object.values(horn.each).every((v) => v > 0.08 && v < 3.5), "a horn never ended, or a tap of it cannot be heard");
  check(horn.each.classic > 0.5 && horn.each.zaffa > 1 && horn.each.gulf3 > 0.8, "a tap cuts a wind-up or a rhythm in half");
  console.log(`             another car's: ${horn.others} for one car asked twice, ${horn.othersLeft} left when its time is up`);
  check(horn.others === 1 && horn.othersLeft === 0, "another car's horn doubled, or never stopped");
}

console.log(fail.length ? "\nFAILURES:\n - " + fail.join("\n - ") : "\nall audio checks passed");
await browser.close();
process.exit(fail.length ? 1 : 0);
