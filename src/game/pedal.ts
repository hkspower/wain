// The driver's right foot, and what a rival does with theirs.
//
// brakes.ts answers "what does this much pedal do to the car". This
// answers the question before it: how much pedal is a key, a thumb on
// glass or a trigger actually asking for? That question had no answer.
// The control went into the solver raw, and a key and a phone button have
// two positions, up and flat to the floor. Measured, that did two things
// to every race:
//
//   The dearer brakes stopped the car LATER. Race and ceramic brakes come
//   without anti-lock, on purpose. A pedal that can only be flat locks
//   the wheels on every press, so on a keyboard or a phone the 1,000 KD
//   part took the pickup from 20.5 m to 23.4 m from 100 km/h, and took
//   three quarters of the steering with it. The two dearest cars are sold
//   with those brakes fitted.
//
//   The gas fought the brakes. A driver who presses the brake with the
//   gas still down (the W key, the other thumb) had the engine pushing
//   against the discs: 102 m from 200 km/h instead of 51.
//
// Pure functions over a small state object, like brakes.ts, so
// tests/braking.mjs can drive them without a browser. Input shaping, not
// handling: nothing here is in HANDLING, and nothing the Unity and Unreal
// ports mirror has moved.

export const PEDAL = {
  /** With no anti-lock, how close to the edge a foot holds a pedal it
   *  cannot feel any better than this. Just under what anti-lock holds
   *  (absHold 0.97), so the pads are what a dearer kit buys. */
  hold: 0.955,
  /** 1/s. How fast the foot comes up when the edge drops under it: you
   *  turned in, or the road is wet. Not instant, and that is what no
   *  anti-lock still costs: turn hard on the brakes and the wheels chirp
   *  before the foot has followed. */
  easeRate: 22,
  /** 1/s. ...and how fast it goes back down when the grip returns. */
  squeezeRate: 16,
  /** Trigger travel at which the tyres are on the edge. It was wherever
   *  the pads' force happened to put it, 43% to 59%, so half the trigger
   *  did nothing but lock the wheels. The last of the travel still does:
   *  on a trigger you can be the anti-lock, so you are. */
  padEdge: 0.85,
  /** Brake at which the gas starts to be cut, and is gone. A trailed
   *  pedal under power is left alone. */
  gasCutFrom: 0.1,
  gasCutFull: 0.35,
  /** m/s. Under the first the two pedals fight as they always did, which
   *  is what a standing burnout is. Over the second the brake wins. */
  gasCutMinSpeed: 3,
  gasCutFullSpeed: 8,
} as const;

/** Carried between frames. The engine owns one of these. */
export interface Foot {
  /** 0..1. How far down the pedal the foot is. */
  press: number;
}

export function newFoot(): Foot {
  return { press: 0 };
}

export interface FootInput {
  dt: number;
  /** A key or a touch button, 0..1. */
  button: number;
  /** A trigger, 0..1. */
  trigger: number;
  /** pedalAtLimit() for the car as it is right now, cornering included. */
  limit: number;
  /** ...and for the same car going straight. */
  limitStraight: number;
  hasAbs: boolean;
}

const smooth = (x: number, a: number, b: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far down the pedal goes this frame, 0..1, for solveBrakes. */
export function solveFoot(f: Foot, i: FootInput): number {
  if (i.button <= 0) {
    f.press = 0;
  } else if (i.hasAbs) {
    // Flat is the right answer when the car does the rest.
    f.press = i.button;
  } else {
    const want = Math.min(i.button, i.limit * PEDAL.hold);
    // The first press lands where it is going. After that the foot follows.
    const rate = want < f.press ? PEDAL.easeRate : PEDAL.squeezeRate;
    f.press = f.press <= 0 ? want : f.press + (want - f.press) * (1 - Math.exp(-rate * i.dt));
  }
  const trigger = Math.min(1, (Math.max(0, i.trigger) / PEDAL.padEdge) * i.limitStraight);
  return Math.max(f.press, trigger);
}

/** 0..1 of the gas the brake takes away. */
export function gasCut(brake: number, speed: number): number {
  return (
    smooth(brake, PEDAL.gasCutFrom, PEDAL.gasCutFull) *
    smooth(speed, PEDAL.gasCutMinSpeed, PEDAL.gasCutFullSpeed)
  );
}

// ------------------------------------------------------------- rivals

export const PACE = {
  /** Share of the matched top speed a leading rival uses, close and far
   *  ahead, and the gaps (m) it goes from one to the other over. It was a
   *  switch at 120 m: a rival with a lead sat ON the switch, at full
   *  throttle one frame and shedding 2.2 g the next, 55 times in 40 s. */
  lead: 0.97,
  wait: 0.86,
  waitFrom: 100,
  waitTo: 140,
  /** m/s² on top of what lifting off gives, when lifting is not enough. */
  brake: 9,
  /** Over the target by this share it brakes, and it stays on the brakes
   *  until it is within the second. Between the two it only lifts. */
  brakeOver: 0.1,
  brakeUntil: 0.02,
  /** m/s² of slowing past a lift that means somebody is on the brakes.
   *  For cars whose pedal nobody tells us about: traffic, and players on
   *  the other end of a wire. */
  brakeSeen: 1,
  /** Seconds a lamp stays lit once it is lit. */
  lampHold: 0.25,
  /** A rival never pulls harder than this share of what YOUR car would at
   *  the same speed: the first on the roster, and the last. Its top speed
   *  has always been matched to yours; its pull never was. */
  matchFirst: 0.88,
  matchLast: 1,
  /** m/s² it can always find, so it still closes at the top end. */
  leastPull: 0.5,
} as const;

/** m/s² any car on this road loses with the gas closed: the drag and the
 *  engine braking of the player's own model (engine.ts, brakes.ts). */
export function liftDecel(speed: number): number {
  return 0.0012 * speed * speed + 1.2 + 2.4 * Math.min(1, speed / 12);
}

/** Share of its matched top speed a rival uses with this much of a lead. */
export function leadPace(gap: number): number {
  return PACE.lead + (PACE.wait - PACE.lead) * smooth(gap, PACE.waitFrom, PACE.waitTo);
}

/** m/s for a rival out cruising: quick beside you, slower the further
 *  ahead it is, so there is always somebody to catch. */
export function cruisePace(gap: number): number {
  return 33 - 7 * smooth(gap, 100, 140) - 8 * smooth(gap, 320, 380);
}

/** m/s² a rival finds on the gas: what its own car has, and no more than
 *  its share of what yours has. `rung` is 0 for the first rival you meet
 *  and 1 for the last. */
export function rivalPull(own: number, yours: number, rung: number): number {
  const share = PACE.matchFirst + (PACE.matchLast - PACE.matchFirst) * rung;
  return Math.max(PACE.leastPull, Math.min(own, yours * share));
}

export interface Pace {
  speed: number;
  /** True while the brakes are on, not merely the gas off. */
  braking: boolean;
}

/** One frame of a rival's feet: up to the target on the gas, down to it by
 *  lifting, and on the brakes only when lifting will not do. */
export function solvePace(speed: number, target: number, braking: boolean, accel: number, dt: number): Pace {
  if (speed <= target) return { speed: Math.min(target, speed + accel * dt), braking: false };
  const on = speed > target * (1 + (braking ? PACE.brakeUntil : PACE.brakeOver));
  const shed = liftDecel(speed) + (on ? PACE.brake : 0);
  return { speed: Math.max(target, speed - shed * dt), braking: on };
}

/** Whether a car we only know the speed of is on its brakes. */
export function looksLikeBraking(accel: number, speed: number): boolean {
  return -accel > liftDecel(speed) + PACE.brakeSeen;
}
