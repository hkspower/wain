// Horns: twelve of them, what each car leaves the factory with, and how each
// one is made.
//
// Drawn, not recorded, and none of them is a real maker's horn. What makes a
// horn sound like the thing it is on is the machine that blows it, so there
// are four machines here and not one tone at twelve pitches:
//
//   disc      an electric diaphragm into a small trumpet: buzzy, instant, a
//             click as the contacts close. Every road car's.
//   air       a compressor into long trumpets: breath first, the note scoops
//             up to pitch, and it sags when the valve shuts. Trucks.
//   klaxon    a motor spinning a toothed wheel against a plate: the note is
//             the motor's speed, so it winds up and runs down.
//   growl     Demon Hunter's: two low notes that do not agree, chewed.
//
// PRESS AND HOLD. A tap and a hold are the same horn: `least` is how long the
// shortest press sounds (a klaxon that is let go before it winds up is only a
// cough, and half a rhythm is a mistake), and a rhythm goes round for as long
// as the button is down and always finishes the beep it is in.
//
// A bigger car has a longer trumpet: the pitch goes by the car's length, off a
// 4.7 m saloon, as it always has.
//
// No browser code runs when this is imported: mods.ts and its tests read the
// table without a page.

export type HornId =
  | "single" | "twin" | "beep" | "deep" | "sport" | "trumpets"
  | "air" | "airlong" | "classic" | "gulf3" | "zaffa" | "demon";

export interface HornItem {
  id: HornId;
  name: string;
  /** Kuwaiti: a horn is a هرن. */
  ar: string;
  /** KD. */
  price: number;
  desc: string;
}

/** The shop's list, cheapest kind first. mods.ts holds the same texts, and a test compares them. */
export const HORNS: readonly HornItem[] = [
  { id: "single", name: "Single Tone", ar: "هرن نغمة وحدة", price: 40, desc: "One note, no opinion. The horn every old saloon on the ring road still has." },
  { id: "beep", name: "Little Beep", ar: "هرن صغير", price: 40, desc: "Small, high and polite. Clears a pigeon." },
  { id: "twin", name: "Twin Tone", ar: "هرن نغمتين", price: 80, desc: "Two trumpets a third apart. The sound of a green light somebody has not noticed." },
  { id: "deep", name: "Deep Pickup", ar: "هرن وانيت", price: 90, desc: "Low and wide, for something with a tray on the back." },
  { id: "sport", name: "Sport Dual", ar: "هرن سبورت", price: 150, desc: "Sharp, bright and quick off the button. Two notes with an edge on them." },
  { id: "classic", name: "Old Classic", ar: "هرن قديم", price: 180, desc: "A motor winding up against a steel plate and running down again. Older than the road." },
  { id: "gulf3", name: "Gulf Three-Note", ar: "ثلاث نغمات خليجي", price: 240, desc: "Three notes in a Gulf rhythm. Hold it and it goes round." },
  { id: "trumpets", name: "Trumpet Pair", ar: "بوق مزدوج", price: 280, desc: "Two long chrome trumpets, tuned. Loud the way expensive things are loud." },
  { id: "zaffa", name: "Zaffa Convoy", ar: "هرن الزفّة", price: 300, desc: "The wedding convoy, on one button. Hold it and the whole street knows." },
  { id: "air", name: "Truck Air Horn", ar: "هرن تريلة", price: 320, desc: "Three trumpets and a tank of air. People move first and look second." },
  { id: "airlong", name: "Long Air Horn", ar: "هرن تريلة طويل", price: 380, desc: "Five trumpets that take a moment to fill and a moment to let go." },
  { id: "demon", name: "Demon Growl", ar: "زمجرة الشيطان", price: 600, desc: "Two low notes that do not agree with each other, and something behind them. Comes on Demon Hunter." },
];

const FACTORY: Record<string, HornId> = {
  "black-demon": "demon", "sahara-v12": "trumpets", "zeta-300-gtr": "sport", "zeta-300": "sport", "kaiju-r": "sport", "falcon-720": "sport",
  "anniversary-30": "sport", "gulf-coupe-rs": "sport", "efreet-rx-kai": "sport", "jahra-pickup": "deep", "storm-s8": "deep", "sharq-hatch": "beep", "wain-special": "single",
};

/** What a car leaves the factory with. A car nobody listed gets one for its size. */
export function defaultHorn(car: { id: string; lengthM: number }): HornId {
  return FACTORY[car.id] ?? (car.lengthM < 4.1 ? "beep" : car.lengthM > 4.95 ? "deep" : "twin");
}

/** How much a car's length moves its horn: 1 at 4.7 m, higher on a shorter one. */
export function hornPitch(lengthM: number): number {
  return 4.7 / Math.min(5.35, Math.max(3.95, lengthM || 4.7));
}

interface Recipe {
  make: "disc" | "air" | "klaxon" | "growl";
  /** Hz, on a 4.7 m car. */
  notes: number[];
  /** [Hz, Q, dB] of the trumpet's own resonances. */
  body: Array<[number, number, number]>;
  /** Peak level, linear, before the mix. Set so they are equally loud but for the ones meant not to be. */
  level: number;
  attack: number;
  release: number;
  /** Seconds the shortest press sounds. */
  least: number;
  /** One time round: [which note, or -1 for silence; seconds]. */
  beat?: Array<[number, number]>;
}

const E = 0.125; // an eighth of the convoy's beat, seconds
const RECIPES: Record<HornId, Recipe> = {
  single: { make: "disc", notes: [415], body: [[3300, 2.6, 4], [1850, 2.2, 9], [860, 1.1, 5]], level: 0.135, attack: 0.02, release: 0.03, least: 0.1 },
  twin: { make: "disc", notes: [420, 504], body: [[3600, 3, 5], [2000, 2.4, 9], [900, 1.2, 6]], level: 0.13, attack: 0.022, release: 0.03, least: 0.1 },
  beep: { make: "disc", notes: [560], body: [[4100, 2.2, 5], [2650, 2.6, 10]], level: 0.11, attack: 0.012, release: 0.022, least: 0.09 },
  deep: { make: "disc", notes: [294, 370], body: [[2400, 2, 4], [1350, 1.8, 7], [620, 1, 7]], level: 0.132, attack: 0.028, release: 0.045, least: 0.13 },
  sport: { make: "disc", notes: [480, 605], body: [[4300, 2.4, 7], [2700, 2.6, 9], [1150, 1.4, 3]], level: 0.135, attack: 0.009, release: 0.022, least: 0.08 },
  trumpets: { make: "air", notes: [466, 587], body: [[3000, 1.6, 6], [1500, 1.6, 6], [760, 1, 3]], level: 0.12, attack: 0.03, release: 0.07, least: 0.16 },
  air: { make: "air", notes: [185, 233, 277], body: [[2100, 1.4, 5], [980, 1.4, 7], [430, 1, 4]], level: 0.15, attack: 0.055, release: 0.12, least: 0.28 },
  airlong: { make: "air", notes: [147, 185, 220, 277, 330], body: [[1900, 1.3, 5], [820, 1.3, 6], [330, 1, 4]], level: 0.14, attack: 0.13, release: 0.3, least: 0.75 },
  classic: { make: "klaxon", notes: [430], body: [[2600, 2, 6], [1250, 2.2, 9], [640, 1.6, 5]], level: 0.13, attack: 0.02, release: 0.3, least: 0.5 },
  // Hijaz's first three notes, in six: long, short, short, long.
  gulf3: { make: "disc", notes: [392, 415, 494], body: [[3400, 2.6, 5], [1900, 2.2, 8], [900, 1.2, 5]], level: 0.14, attack: 0.012, release: 0.025, least: 0.85,
    beat: [[0, 0.2], [-1, 0.05], [2, 0.11], [-1, 0.04], [1, 0.11], [-1, 0.04], [0, 0.3], [-1, 0.21]] },
  // Two bars of the convoy: two, three, then the answer. The first bar is what a tap gets.
  zaffa: { make: "disc", notes: [440], body: [[3600, 3, 5], [2050, 2.4, 9], [920, 1.2, 6]], level: 0.142, attack: 0.012, release: 0.022, least: 8 * E,
    beat: [[0, E * 0.78], [-1, E * 0.22], [0, E * 0.78], [-1, E * 1.22], [0, E * 0.78], [-1, E * 0.22], [0, E * 0.78], [-1, E * 0.22], [0, E * 0.78], [-1, E * 2.22],
      [0, E * 1.7], [-1, E * 0.3], [0, E * 0.78], [-1, E * 0.22], [0, E * 0.78], [-1, E * 1.22], [0, E * 1.7], [-1, E * 1.3]] },
  demon: { make: "growl", notes: [82, 116], body: [[1700, 2, 7], [880, 2.4, 9], [390, 1.6, 6]], level: 0.2, attack: 0.05, release: 0.34, least: 0.3 },
};

/** A horn that is sounding. */
export interface HornVoice {
  /** Let go. It ends when it should, not the moment it is told to. Safe to call twice. */
  stop(): void;
  /** Cents, for a car going by. */
  readonly bend: AudioParam;
  readonly oscillators: number;
  /** Called once, when the last of it has gone and nothing is left on the graph. */
  onDone: (() => void) | null;
}

const curves = new Map<number, Float32Array<ArrayBuffer>>();
function drive(k: number): Float32Array<ArrayBuffer> {
  let c = curves.get(k);
  if (!c) {
    c = new Float32Array(513) as Float32Array<ArrayBuffer>;
    for (let i = 0; i < 513; i++) c[i] = Math.tanh(((i - 256) / 256) * k) / Math.tanh(k);
    curves.set(k, c);
  }
  return c;
}

let breath: AudioBuffer | null = null;
function breathOf(ctx: BaseAudioContext): AudioBuffer {
  if (breath && breath.sampleRate === ctx.sampleRate) return breath;
  breath = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = breath.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return breath;
}

/** Starts a horn into `out`, now. */
export function startHorn(ctx: BaseAudioContext, out: AudioNode, id: HornId, lengthM = 4.7): HornVoice {
  const r = RECIPES[id];
  const t0 = ctx.currentTime + 0.004;
  const k = hornPitch(lengthM);
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  // No two presses are quite the same horn: temperature and voltage move a diaphragm by a per cent.
  const tune = k * rnd(0.992, 1.008);

  const nodes: AudioNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const add = <T extends AudioNode>(n: T): T => { nodes.push(n); return n; };
  const gain = (v: number) => { const g = add(ctx.createGain()); g.gain.value = v; return g; };

  const bend = ctx.createConstantSource();
  bend.offset.value = 0;
  bend.start(t0);
  sources.push(bend);

  // From the output back: envelope, the trumpet's resonances, high-pass, clip.
  const env = gain(0);
  env.connect(out);
  let tail: AudioNode = env;
  const lp = add(ctx.createBiquadFilter());
  lp.type = "lowpass"; lp.frequency.value = r.make === "growl" ? 520 : r.make === "air" ? 5200 : 6500; lp.Q.value = 0.7;
  lp.connect(tail); tail = lp;
  for (const [hz, q, db] of r.body) {
    const f = add(ctx.createBiquadFilter());
    f.type = "peaking"; f.frequency.value = hz * (hz < 1000 ? k : 1); f.Q.value = q; f.gain.value = db;
    f.connect(tail); tail = f;
  }
  const hp = add(ctx.createBiquadFilter());
  hp.type = "highpass"; hp.frequency.value = Math.min(...r.notes) * k * 0.6; hp.Q.value = 0.7;
  hp.connect(tail);
  const clip = add(ctx.createWaveShaper());
  clip.curve = drive(r.make === "growl" ? 4 : r.make === "air" ? 2.8 : 2.2); clip.oversample = "2x";
  clip.connect(hp);

  /** One trumpet: saw and square, a touch apart, into its own gate. */
  const osc = (type: OscillatorType, hz: number, level: number, cents: number, to: AudioNode) => {
    const o = ctx.createOscillator(), g = gain(level);
    o.type = type; o.detune.value = cents;
    o.frequency.value = hz;
    bend.connect(o.detune);
    o.connect(g).connect(to);
    o.start(t0);
    sources.push(o);
    return o;
  };
  const freqs: Array<{ o: OscillatorNode; hz: number }> = [];
  const gates = r.notes.map((note, i) => {
    const gate = gain(r.beat ? 0 : 1), hz = note * tune, share = 0.62 / Math.sqrt(r.beat ? 1 : r.notes.length);
    gate.connect(clip);
    if (r.make === "growl") {
      for (const c of [-9, 8]) freqs.push({ o: osc("sawtooth", hz, share * 0.62, c, gate), hz });
      freqs.push({ o: osc("square", hz / 2, share * 0.4, 0, gate), hz: hz / 2 });
    } else {
      freqs.push({ o: osc("sawtooth", hz, share, i * 5 - 4, gate), hz });
      freqs.push({ o: osc("square", hz, share * 0.42, i * 5 + 3, gate), hz });
      if (r.make === "air") freqs.push({ o: osc("sawtooth", hz, share * 0.5, 7 - i * 6, gate), hz });
    }
    return gate;
  });

  // How each machine starts.
  const set = (hzOf: (hz: number) => number, at: number) => { for (const f of freqs) f.o.frequency.setValueAtTime(hzOf(f.hz), at); };
  const glide = (mul: number, at: number) => {
    for (const f of freqs) f.o.frequency.exponentialRampToValueAtTime(f.hz * mul, at);
  };
  if (r.make === "disc") { set((h) => h * 0.95, t0); glide(1, t0 + r.attack + 0.015); }
  else if (r.make === "air") { set((h) => h * 0.9, t0); glide(1, t0 + r.attack + 0.06); }
  else if (r.make === "growl") { set((h) => h * 0.84, t0); glide(1, t0 + 0.16); lp.frequency.setValueAtTime(520, t0); lp.frequency.exponentialRampToValueAtTime(2600, t0 + 0.26); }
  else { set((h) => h * 0.26, t0); glide(0.82, t0 + 0.2); glide(1, t0 + 0.42); }

  // What roughens it: a beat on a disc horn, the wheel's teeth on a klaxon, a throat on the growl.
  const lfo = ctx.createOscillator(), deep = gain(r.make === "growl" ? 0.42 : r.make === "klaxon" ? 0.24 : 0.05);
  lfo.type = r.make === "growl" ? "sawtooth" : "sine";
  lfo.frequency.value = r.make === "growl" ? rnd(29, 33) : r.make === "klaxon" ? 26 : rnd(4.2, 6.4);
  const rough = gain(1);
  clip.disconnect(); clip.connect(rough); rough.connect(hp);
  lfo.connect(deep).connect(rough.gain);
  lfo.start(t0);
  sources.push(lfo);
  if (r.make === "growl") { lfo.frequency.setValueAtTime(18, t0); lfo.frequency.linearRampToValueAtTime(31, t0 + 0.3); }

  // Contacts closing, or air arriving.
  const puff = ctx.createBufferSource(), pf = add(ctx.createBiquadFilter()), pg = gain(0);
  puff.buffer = breathOf(ctx); puff.loop = true;
  pf.type = "bandpass";
  if (r.make === "air") {
    pf.frequency.value = 1500; pf.Q.value = 0.6;
    pg.gain.setValueAtTime(0.0001, t0); pg.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02); pg.gain.exponentialRampToValueAtTime(0.035, t0 + 0.16);
  } else {
    pf.frequency.value = 1800; pf.Q.value = 3;
    pg.gain.setValueAtTime(r.make === "growl" ? 0.12 : 0.5, t0); pg.gain.exponentialRampToValueAtTime(r.make === "growl" ? 0.05 : 0.0004, t0 + 0.014);
  }
  puff.connect(pf).connect(pg).connect(lp);
  puff.start(t0, Math.random() * 0.8);
  sources.push(puff);

  // The envelope: a small overshoot, then the held level.
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(r.level, t0 + r.attack);
  env.gain.exponentialRampToValueAtTime(r.level * 0.88, t0 + r.attack + 0.07);

  // A rhythm is the gates opening and closing, written far enough ahead for the longest press.
  const round = r.beat?.reduce((s, [, d]) => s + d, 0) ?? 0;
  /** When each beep ends, so letting go can finish the one it is in. */
  const ends: number[] = [];
  if (r.beat) {
    let t = t0;
    while (t < t0 + 45) {
      for (const [n, d] of r.beat) {
        if (n >= 0) {
          const g = gates[n].gain;
          g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + 0.008); g.setValueAtTime(1, t + d - 0.012); g.linearRampToValueAtTime(0, t + d);
          ends.push(t + d);
        }
        t += d;
      }
      if (round <= 0) break;
    }
  }

  let stopped = false;
  const voice: HornVoice = {
    bend: bend.offset,
    oscillators: sources.length,
    onDone: null,
    stop() {
      if (stopped) return;
      stopped = true;
      const now = ctx.currentTime;
      let at = Math.max(now, t0 + r.least);
      if (r.beat) at = ends.find((e) => e >= at - 0.03) ?? at;
      // Valves shut and motors run down: the note falls as it goes, a semitone or so on a disc.
      for (const f of freqs) {
        f.o.frequency.cancelScheduledValues(at);
        f.o.frequency.setValueAtTime(f.hz, at);
        f.o.frequency.exponentialRampToValueAtTime(f.hz * (r.make === "klaxon" ? 0.3 : r.make === "growl" ? 0.7 : r.make === "air" ? 0.93 : 0.965), at + r.release * 1.4);
      }
      if (r.make === "growl") { lp.frequency.setValueAtTime(2600, at); lp.frequency.exponentialRampToValueAtTime(420, at + r.release); }
      env.gain.cancelScheduledValues(at);
      env.gain.setValueAtTime(r.level * 0.88, at);
      env.gain.setTargetAtTime(0, at, r.release / 3.2);
      const end = at + r.release * 2;
      for (const s of sources) s.stop(end);
      sources[0].onended = () => {
        for (const s of sources) s.disconnect();
        for (const n of nodes) n.disconnect();
        voice.onDone?.();
      };
    },
  };
  return voice;
}

/** How long a press shows a horn off: long enough for its rhythm, no longer. */
export function hornDemoSeconds(id: HornId): number {
  const r = RECIPES[id];
  return r.beat ? r.beat.reduce((s, [, d]) => s + d, 0) - 0.05 : r.make === "disc" ? 0.55 : id === "airlong" ? 1.5 : 0.95;
}

let preview: HornVoice | null = null;
/**
 * The shop's: plays a horn once, on the menus' own sound (menusound.ts), so it
 * works with no race running and in the pause menu, follows the Effects slider
 * and the mute, and a new one cuts the old one off.
 */
export function previewHorn(id: HornId, lengthM = 4.7): void {
  void import("./menusound").then(({ menuOut }) => {
    preview?.stop();
    const m = menuOut();
    if (!m) return;
    const v = startHorn(m.ctx, m.out, id, lengthM);
    preview = v;
    setTimeout(() => v.stop(), hornDemoSeconds(id) * 1000);
  });
}
