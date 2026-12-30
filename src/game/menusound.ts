// The menus' own sounds.
//
// The interface asked for eight clips that were never rendered (sfx.ts), so
// every menu in the game was silent. These are drawn instead of recorded: a
// gear lever's click, a damped piece of metal and a low engine note, which is
// the game's own material, short and soft. Five of them, by what happened
// rather than by which button did it:
//
//   move     on to another item. The quietest, because it is heard the most.
//   open     into a screen: the lever going in, rising.
//   back     out of one: the same lever coming out, falling.
//   confirm  START ENGINE and buying: a relay, then one turn of the engine.
//   refuse   locked, or not enough money: a dull double knock, nothing metal.
//
// ONE SOUND A MOVE. A move can arrive twice (hover sets the selection, and
// the selection takes focus) and a press can be several things at once (a
// tap that focuses, clicks and opens a screen). So nothing plays where it is
// asked for: requests made in the same turn are gathered and the strongest
// one plays, and after it at most one every 60 ms. useMenuSounds.ts does the
// asking, once, for every menu.
//
// It has a context of its own because a paused game mutes its master, and the
// pause menu is a menu. The context is made inside a gesture and never before
// one, which is what an iPhone needs and why nothing can sound on page load.

export type MenuSound = "move" | "open" | "back" | "confirm" | "refuse";

/** Which one wins when two are asked for at once. */
const RANK: Record<MenuSound, number> = { move: 0, back: 1, open: 2, refuse: 3, confirm: 4 };
/** Seconds between two sounds. */
export const MENU_GAP = 0.06;
/** Peak level of each, before the effects volume. */
const LEVEL: Record<MenuSound, number> = { move: 0.16, open: 0.32, back: 0.18, confirm: 0.44, refuse: 0.26 };
/** How long each one is, seconds. */
export const MENU_LENGTH: Record<MenuSound, number> = { move: 0.055, open: 0.14, back: 0.12, confirm: 0.18, refuse: 0.15 };

let noise: AudioBuffer | null = null;
function noiseOf(ctx: BaseAudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.4), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noise = b;
  return b;
}

/**
 * Draws one of them into `out` at `t`. Returns its envelope, so a stronger
 * sound can take its place. `vary` is 0..1 and moves the pitch by up to 5%
 * either way: the same click fifty times down a list is a machine gun.
 */
export function drawMenuSound(ctx: BaseAudioContext, out: AudioNode, kind: MenuSound, t: number, vary: number): GainNode {
  const p = 0.95 + 0.1 * Math.min(1, Math.max(0, vary));
  const end = MENU_LENGTH[kind];
  const env = ctx.createGain();
  env.gain.setValueAtTime(LEVEL[kind], t);
  env.gain.setValueAtTime(LEVEL[kind], t + end * 0.7);
  env.gain.linearRampToValueAtTime(0, t + end);
  env.connect(out);

  const tap = (at: number, hz: number, q: number, level: number, len: number, to = hz) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseOf(ctx);
    f.type = "bandpass"; f.Q.value = q;
    f.frequency.setValueAtTime(hz * p, t + at);
    if (to !== hz) f.frequency.exponentialRampToValueAtTime(to * p, t + at + len);
    g.gain.setValueAtTime(0.0001, t + at);
    g.gain.exponentialRampToValueAtTime(level, t + at + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0004, t + at + len);
    s.connect(f).connect(g).connect(env);
    s.start(t + at, Math.random() * 0.15); s.stop(t + at + len + 0.01);
  };
  const tone = (at: number, type: OscillatorType, hz: number, level: number, len: number, to = hz, soft = 0.002) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz * p, t + at);
    if (to !== hz) o.frequency.exponentialRampToValueAtTime(to * p, t + at + len);
    g.gain.setValueAtTime(0.0001, t + at);
    g.gain.exponentialRampToValueAtTime(level, t + at + soft);
    g.gain.exponentialRampToValueAtTime(0.0004, t + at + len);
    o.connect(g).connect(env);
    o.start(t + at); o.stop(t + at + len + 0.01);
    return o;
  };
  // Metal: two partials that are not in tune with each other, gone in a blink.
  const metal = (at: number, hz: number, level: number, len: number) => {
    tone(at, "sine", hz, level, len);
    tone(at, "sine", hz * 1.593, level * 0.55, len * 0.7);
  };

  if (kind === "move") {
    tap(0, 2600, 1.6, 0.8, 0.02);
    metal(0, 1240, 0.5, 0.13);
    tone(0, "sine", 260, 0.4, 0.04, 190);
  } else if (kind === "open") {
    tap(0, 700, 0.8, 1, 0.1, 2800);
    tone(0, "triangle", 190, 0.42, 0.11, 330);
    tap(0.08, 2300, 1.8, 0.9, 0.022);
    metal(0.08, 1480, 0.42, 0.055);
  } else if (kind === "back") {
    tap(0, 2100, 1.8, 0.85, 0.02);
    metal(0, 1180, 0.4, 0.13);
    tap(0.012, 2200, 0.8, 0.9, 0.1, 600);
    tone(0.008, "triangle", 320, 0.36, 0.1, 180);
  } else if (kind === "confirm") {
    // The relay, then one turn of a V8: the firing note through a low-pass, with its own beat.
    tap(0, 2900, 1.4, 0.8, 0.014);
    metal(0.002, 1660, 0.26, 0.09);
    const lp = ctx.createBiquadFilter(), g = ctx.createGain();
    lp.type = "lowpass"; lp.frequency.setValueAtTime(420, t + 0.02); lp.frequency.exponentialRampToValueAtTime(1500, t + 0.11); lp.frequency.exponentialRampToValueAtTime(380, t + 0.175);
    g.gain.setValueAtTime(0.0001, t + 0.02); g.gain.exponentialRampToValueAtTime(0.75, t + 0.045); g.gain.setValueAtTime(0.75, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0006, t + 0.18);
    lp.connect(g).connect(env);
    for (const [hz, lv] of [[74, 0.7], [148.6, 0.42]] as const) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = "sawtooth"; o.frequency.setValueAtTime(hz * p, t + 0.02); o.frequency.exponentialRampToValueAtTime(hz * 1.42 * p, t + 0.12); o.frequency.exponentialRampToValueAtTime(hz * 1.15 * p, t + 0.18);
      og.gain.value = lv; o.connect(og).connect(lp); o.start(t + 0.02); o.stop(t + 0.19);
    }
  } else {
    for (const at of [0, 0.075]) {
      // Low enough to be a knock, with enough at 300 to 500 Hz for a phone to have something to play.
      tone(at, "triangle", 232, 0.7, 0.062, 168);
      tone(at, "sine", 118, 0.4, 0.05, 92);
      tap(at, 520, 0.9, 1, 0.032);
    }
  }
  return env;
}

// --- playing them ------------------------------------------------------

let ctx: AudioContext | null = null;
let bus: GainNode | null = null;
let volume = 0.75;
let muted = false;
let pending: MenuSound | null = null;
let last: { kind: MenuSound; at: number; env: GainNode } | null = null;
/** What has played, newest last: a page cannot be heard by a test, so it says what it did. */
export const menuSoundLog: MenuSound[] = [];

/** Call inside a gesture. Makes the context the first time and wakes it after. */
export function wakeMenuSounds(): void {
  if (typeof window === "undefined" || typeof AudioContext === "undefined") return;
  if (!ctx || ctx.state === "closed") {
    ctx = new AudioContext();
    bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(ctx.destination);
  }
  // iOS parks a context as "interrupted" after a call or a lock, not only "suspended".
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}

/** The Effects slider, 0..1. */
export function setMenuSoundVolume(v: number): void { volume = Math.min(1, Math.max(0, v)); }
/** The game's mute. */
export function setMenuSoundMuted(on: boolean): void { muted = on; }

/** Ask for a sound. The strongest one asked for in this turn plays; the rest were the same event. */
export function menuSound(kind: MenuSound): void {
  if (pending) {
    if (RANK[kind] > RANK[pending]) pending = kind;
    return;
  }
  pending = kind;
  setTimeout(() => {
    const k = pending;
    pending = null;
    if (k) play(k);
  }, 0);
}

/** Where the shop plays a horn: the menus' own output at the slider's level, or null when they are silent. */
export function menuOut(): { ctx: AudioContext; out: GainNode } | null {
  if (!ctx || !bus || muted || volume <= 0 || ctx.state === "closed") return null;
  bus.gain.setValueAtTime(volume / 0.75, ctx.currentTime);
  return { ctx, out: bus };
}

function play(kind: MenuSound): void {
  if (!ctx || !bus || muted || volume <= 0 || ctx.state === "closed") return;
  const t = ctx.currentTime;
  if (last && t - last.at < MENU_GAP) {
    // Too soon after the last one. A stronger sound takes its place; anything else was the same moment.
    if (RANK[kind] <= RANK[last.kind]) return;
    last.env.gain.cancelScheduledValues(t);
    last.env.gain.setTargetAtTime(0, t, 0.004);
    menuSoundLog.pop();
  }
  // The slider's shipped place, 0.75, is the level these were set at.
  bus.gain.setValueAtTime(volume / 0.75, t);
  last = { kind, at: t, env: drawMenuSound(ctx, bus, kind, t + 0.002, Math.random()) };
  menuSoundLog.push(kind);
  if (menuSoundLog.length > 64) menuSoundLog.shift();
}
