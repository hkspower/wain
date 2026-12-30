// The master bus: the last thing every sound in the game goes through.
//
// Three stages, all native nodes, in the order a mastering engineer would put
// them:
//
//   high-pass   30 Hz, gentle. Nothing a player owns plays below it, and the
//               limiter used to spend its work on it.
//   limiter     asleep in normal driving. It is for the frame where a crash, a
//               backfire and a redline land together.
//   ceiling     a soft curve that cannot pass -1.2 dBFS, so what leaves stays
//               under -1 dB true peak whatever arrives.
//
// THE COMPRESSOR'S HIDDEN GAIN. A DynamicsCompressorNode turns the signal UP:
// the spec has it multiply its output by (1 / gain at full scale) ^ 0.6. At
// -6 dB and 20:1 that is +3.4 dB on everything, all the time, quiet or loud,
// and nothing in this project knew: every level was set with it in the path
// and the ceiling was being leaned on by an ordinary cruise. compressorMakeup
// is that number, and each compressor here is followed by its inverse, so the
// level that goes in is the level that comes out until it is too loud.
//
// The menu's score has no sound engine to run through, so it gets a chain of
// its own (music.ts) and the menu and the road are the same loudness.

/** What the node's own make-up gain is, linear, for a hard-knee setting. Spec: "Computing the makeup gain". */
export function compressorMakeup(thresholdDb: number, ratio: number): number {
  const atFullScaleDb = thresholdDb * (1 - 1 / ratio);
  return (10 ** (-atFullScaleDb / 20)) ** 0.6;
}

export const MASTER = {
  /** Hz. */
  lowCut: 30,
  /** Where the limiter starts, dBFS, and how it moves. */
  limit: -4,
  ratio: 20,
  attack: 0.002,
  release: 0.3,
  /** The ceiling bends from here, and never reaches past `top`. Linear. */
  knee: 0.68,
  top: 0.868, // -1.23 dBFS
} as const;

/** Identity up to `knee`, then a curve that flattens out at `top`. Inputs over full scale are held at its end. */
export function ceilingCurve(knee: number = MASTER.knee, top: number = MASTER.top): Float32Array {
  const n = 4097; // odd, so silence is exactly 0
  const curve = new Float32Array(n);
  const span = top - knee;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a <= knee ? a : knee + span * Math.tanh((a - knee) / span));
  }
  return curve;
}

export interface MasterChain {
  /** Connect the mix here. */
  input: BiquadFilterNode;
  limiter: DynamicsCompressorNode;
  /** What leaves. Tap this to measure what a player hears. */
  output: WaveShaperNode;
}

/** Builds the chain and connects it to `out`. */
export function masterChain(ctx: BaseAudioContext, out: AudioNode = ctx.destination): MasterChain {
  const input = ctx.createBiquadFilter();
  input.type = "highpass";
  input.frequency.value = MASTER.lowCut;
  input.Q.value = 0.707;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = MASTER.limit;
  limiter.knee.value = 0;
  limiter.ratio.value = MASTER.ratio;
  limiter.attack.value = MASTER.attack;
  limiter.release.value = MASTER.release;
  const even = ctx.createGain();
  even.gain.value = 1 / compressorMakeup(MASTER.limit, MASTER.ratio);
  const output = ctx.createWaveShaper();
  output.curve = ceilingCurve() as Float32Array<ArrayBuffer>;
  output.oversample = "4x"; // bending makes harmonics, and the ones over Nyquist fold back down
  input.connect(limiter).connect(even).connect(output).connect(out);
  return { input, limiter, output };
}

/** Speech: how the voice lines are evened out before they join the mix (voice.ts). */
export const SPEECH = {
  lowCut: 110,
  /** The compressor: a line's quiet words come up to its loud ones, so it can sit lower and still be heard. */
  threshold: -26,
  ratio: 3,
  attack: 0.006,
  release: 0.16,
  /** A small lift where consonants are. */
  clarityHz: 3000,
  clarityDb: 2,
  /** Level into the mix after the compressor, linear: the loud words were held
   *  down by some 7 dB, and this gives it back to all of them. */
  level: 2.3,
} as const;

/** The chain every voice line goes through. Returns where to connect a line. */
export function speechChain(ctx: BaseAudioContext, out: AudioNode): AudioNode {
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = SPEECH.lowCut;
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = SPEECH.threshold;
  c.knee.value = 0;
  c.ratio.value = SPEECH.ratio;
  c.attack.value = SPEECH.attack;
  c.release.value = SPEECH.release;
  const clarity = ctx.createBiquadFilter();
  clarity.type = "peaking";
  clarity.frequency.value = SPEECH.clarityHz;
  clarity.Q.value = 0.8;
  clarity.gain.value = SPEECH.clarityDb;
  const level = ctx.createGain();
  level.gain.value = SPEECH.level / compressorMakeup(SPEECH.threshold, SPEECH.ratio);
  hp.connect(c).connect(clarity).connect(level).connect(out);
  return hp;
}
