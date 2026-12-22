// Procedural sound design — zero audio assets, pure WebAudio synthesis,
// works offline in the Electron/Steam build.
//
// Layers: a three-oscillator engine (fundamental, detuned octave, sub)
// through soft distortion and a throttle-following lowpass; an induction
// growl that tracks load rather than revs, so pinned throttle sounds
// different from coasting at the same speed; exhaust rasp (bandpassed
// noise tracking RPM) with overrun burble on lift; wind roar (speed²);
// a two-band tire slide whose pitch and warble follow how far the body
// is hung out; brakes as pad rumble plus a resonant rotor squeal; and
// one-shot impacts, scrapes, blow-off, horn and battle stings.

import { LAP, TUNNEL_BOX } from "./track";
import { conditionSfx } from "./sfxcondition";
import { ENGINE_VOICES, voiceLevels, voiceTables } from "./voices";
import type { EngineId } from "./engines";
import { assetUrl } from "./cdn";
import { gainFor, loadLoudness } from "./loudness";
import { wetGripMult } from "./weather";

export interface SoundFrame {
  speedKmh: number;
  throttle: number; // 0..1
  rpmFrac: number; // 0..1 within the current gear
  gear: number; // 1..6 (0 = neutral)
  skid: number; // 0..1 tire slide intensity
  boost?: number; // 0..1 turbo boost (drives the whistle)
  brake?: number; // 0..1 pedal pressure — drives disc squeal and pad rumble
  driftYaw?: number; // |body slip| in radians — colours the squeal
  /** ABS is modulating: the pedal is pulsing and the pads are being let go and re-bitten. */
  brakeAbs?: boolean;
  /** 0..1 how far the wheels are toward locking up under braking. */
  brakeLock?: number;
  /**
   * 0..1 — the car is away from the driver, not being steered.
   *
   * A drift and a spin are different noises and this game made the same
   * one for both. A drift is one axle scrubbing at an angle you chose:
   * a squeal, high and singing, which is what the skid voice below is
   * built to be. A spin is all four tyres dragging sideways across
   * their tread at once, and that is broader, lower and rougher — less
   * a note than a roar. The physics has known the difference all along
   * (`spinning` out of solveDrift, which the engine uses to decide the
   * camera and the steering) and the ear was never told.
   */
  spin?: number;
  /** 1 when the governor is holding the car back — the limiter bounce. */
  limited?: number;
  /** Throttle travel closed per second, computed by the simulation from
   *  its own dt. Not derived here: how fast the driver's foot moved is
   *  a fact about the car, and the audio thread's idea of elapsed time
   *  is not the simulation's — a suite that steps update() faster than
   *  real time would read every lift as instant. */
  liftRate?: number;
  /** How far off the racing surface the tires are running, 0..1: the
   *  kerb and shoulder rumble. */
  rumble?: number;
  /** Where the listener is and which way it faces, for the 3D bus. */
  listener?: {
    x: number; y: number; z: number;
    fx: number; fy: number; fz: number;
    ux: number; uy: number; uz: number;
  };
  /** The rival's machine as a positioned source. */
  rival?: { x: number; y: number; z: number; speedKmh: number; throttle: number } | null;
  /**
   * Everyone else near enough to hear, nearest first.
   *
   * There are forty-six cars on this road and exactly one of them made a
   * sound. You could pull alongside a saloon at a hundred and eighty and
   * hear nothing but your own engine, which is the moment the world
   * stops being a place and becomes a backdrop with pictures of cars on
   * it. The caller sorts and truncates; the pool below is the limit on
   * how many are actually voiced.
   */
  others?: ReadonlyArray<{ x: number; y: number; z: number; speedKmh: number }>;
  /** 0 = deep inland, 1 = right on the corniche: cross-fades the sea
   *  against the city. `seaX/seaZ` place the surf on the seaward side. */
  coast?: number;
  seaX?: number;
  seaZ?: number;
  /**
   * 0..1 — how hard it is falling ON the car.
   *
   * weather.ts's `fall`, handed straight over: already zero under the
   * deck, already ramped in over a spell, so the patter needs no ramp of
   * its own. That field's own comment has said "for the rain particles
   * and the sound bed" since it was written, and only the particles ever
   * got it — a player-selectable downpour arrived in complete silence.
   */
  rain?: number;
  /**
   * 0..1 — how much water is on the ROAD.
   *
   * weather.ts's `wetness`, and a different number from `rain` for
   * exactly the reason world.setRain and world.setWetness are two calls:
   * the sky clears in a moment and the road stays wet for a quarter of
   * an hour. Rain is what you hear on the roof; this is what the tyres
   * are driving through.
   */
  wet?: number;
  /**
   * 0..1 — how enclosed the listener is. 0 is open sky, 1 is under the
   * underpass deck with concrete on three sides.
   *
   * Drives the room and the ducking of everything that comes from
   * outside it. Ramped rather than switched: the weather needs a hard
   * line, because rain either lands on the car or it does not, but an
   * ear hears a room closing in before the bumper crosses the portal.
   */
  enclosure?: number;
}

/** One positioned engine: two oscillators, a lowpass, a gain, a panner. */
interface CarVoice {
  osc: OscillatorNode[];
  gain: GainNode;
  filter: BiquadFilterNode;
  panner: PannerNode;
}

/**
 * The underpass, as an impulse response.
 *
 * Generated here from the box's own dimensions rather than shipped as a
 * recorded IR: this game carries no third-party audio, and a tunnel
 * whose reverb came from somebody else's tunnel would not be this one.
 * Every constant below falls out of TUNNEL_BOX and the lap, so widening
 * the underpass in track.ts moves what you hear in it.
 *
 * WHY A CONVOLVER AND NOT A COMB. A 290 m concrete duct's signature is a
 * long, dense, band-limited decay with a specific wall flutter. A
 * Schroeder comb network gives a metallic ring that reads as "reverb
 * preset"; a convolution of the real geometry reads as a place. One
 * convolver and one moving send is also cheaper per frame than the
 * multi-tap delay network that would fake it.
 *
 * RT60 = three escape times. Energy in a duct does not get absorbed, it
 * LEAVES: from the middle of the tunnel a mouth is half the length away,
 * and a randomly-directed ray makes along-axis progress at the mean of
 * |cos θ| over a hemisphere, which is 1/2, so it covers that distance at
 * c/2. Three of those is -60 dB to within the precision this is worth.
 *
 * Sabine says otherwise, and Sabine is wrong here, which is worth
 * writing down so nobody "corrects" this later: 0.161·V/A with bare
 * concrete at α ≈ 0.03 and the two open mouths at α = 1 gives about 7.5
 * seconds. That formula assumes a diffuse field and a box 17 times
 * longer than it is wide does not have one. Take it as a ceiling.
 *
 * THE FLUTTER is the part a player actually identifies a tunnel by: the
 * wall-to-wall round trip, which for this box is 100 ms — slow enough to
 * hear as separate slaps rather than as a pitch.
 *
 * THE TILT is air absorption. Over a 2.5 s tail a ray covers 858 m, and
 * air at Gulf humidity takes roughly 1 dB per 100 m at 2 kHz and 4 dB at
 * 8 kHz, so the end of the tail is ~9 dB down at 2 kHz and ~34 dB at 8.
 * That is the reason the noise is filtered progressively darker as it
 * decays rather than given one cutoff.
 */
function makeTunnelImpulse(ctx: BaseAudioContext): AudioBuffer {
  const C = 343; // m/s, dry air at 20 °C
  const halfLength = (LAP.tunnel.to - LAP.tunnel.from) / 2;
  const escape = halfLength / (C / 2); // 0.85 s on this tunnel
  const rt60 = escape * 3;
  const flutter = (4 * TUNNEL_BOX.halfWidth) / C; // wall to wall and back
  // The ceiling's first reflection. Taken at the mid-height of the
  // cameras this game uses — cockpit at about 1.1 m, chase at about 2.5
  // — because the spread between them is 8 ms and the echo threshold is
  // about 30, so one impulse serves every view and five would be five
  // times the memory for something nobody can hear.
  const preDelay = (2 * (TUNNEL_BOX.height - 1.8)) / C;
  const sr = ctx.sampleRate;
  const n = Math.ceil(rt60 * sr);
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    // A one-pole lowpass whose cutoff falls as the tail ages, which is
    // the air absorption above. Implemented as a smoothing coefficient
    // that rises toward 1 rather than as a biquad sweep, because the
    // buffer is generated once and does not need to be exact — it needs
    // to be dark at the end and open at the start.
    let lp = 0;
    const start = Math.floor(preDelay * sr);
    for (let i = 0; i < n; i++) {
      if (i < start) { d[i] = 0; continue; }
      const age = (i - start) / n;
      const decay = Math.pow(1 - age, 2.2);
      // The two walls, ringing. Each flutter period gets a small bump on
      // top of the diffuse tail; the ear reads the period, not the bump.
      const sinceFlutter = ((i - start) / sr) % flutter;
      const slap = sinceFlutter < 0.004 ? 1.9 : 1;
      const white = Math.random() * 2 - 1;
      // Cutoff falls with age: open at the first reflections, dark by
      // the end of the tail.
      const k = 0.55 - age * 0.45;
      lp += (white - lp) * k;
      d[i] = lp * decay * slap;
    }
    // Normalise so the send's gain means the same thing whatever the
    // sample rate the browser gave us.
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < n; i++) d[i] /= peak;
  }
  return buf;
}

/** How many of the other cars are actually voiced. The ear cannot follow
 *  more than a few engines at once, and forty-six panners would be a
 *  budget spent on the ones nobody can pick out. */
const TRAFFIC_VOICES = 4;

/**
 * The noise the whole bed is built from — wind, tyre roll, skid, scrub,
 * induction, rumble, brakes, sea, city, NOS. Twelve looping sources draw
 * on this.
 *
 * It used to be ONE buffer of 1.5 seconds, and every one of those twelve
 * sources played it from the same instant. Nothing about that clicks —
 * white noise has no seam, since any two adjacent samples are already
 * independent — but it means the entire noise bed REPEATS, in lockstep,
 * every 1.5 seconds. Measured on the bus: at idle, where noise is most of
 * what you hear, the output correlated 0.83 with itself at a lag of
 * exactly 1.500 s, against ±0.09 at every neighbouring lag. That is not a
 * subtle statistical artefact; it is the same second and a half of wind
 * and tyre roar playing over and over, and it is the "chuffing" texture
 * that makes synthesised noise sound cheap.
 *
 * Three things break it, and all three are needed:
 *
 *   - A POOL of independent buffers rather than one, so sources are not
 *     playing literally the same numbers as each other.
 *   - LONGER buffers, so a single source's own repeat is far enough apart
 *     to stop reading as a pattern.
 *   - A per-source playback rate offset (applied in `loopNoise`), which
 *     is the part that actually matters: sources sharing one period sum
 *     to something with THAT period no matter how they are staggered, so
 *     only giving them different periods removes the repeat from the mix.
 */
const NOISE_SECONDS = 4;
const NOISE_POOL = 4;

/** Rev-limiter stutter, radians per second: 33 rad/s is 5.3 cuts a
 *  second, which is what the old per-frame constant produced at 60 fps. */
const LIMITER_STUTTER = 33;
/** How far the note drops on the cut half of the stutter, when the car
 *  is fully against the limiter. */
const LIMITER_CUT_DEPTH = 0.45;

/**
 * How fast the throttle has to close to count as a LIFT, in units of
 * pedal travel per SECOND.
 *
 * Per second, and that is the whole point. This used to compare the
 * throttle against its value on the previous FRAME — `lastThrottle -
 * throttle > 0.35` — which is not a speed, it is a speed multiplied by
 * however long the browser took to draw. Measured: the same 40 ms flick
 * off the pedal fired the backfire twice at 60 fps, once at 30 and not
 * at all at 144, and a normal 120 ms release of an analogue trigger
 * fired at none of them. Only a keyboard was reliable, because a key
 * release is 1 to 0 in a single frame at any rate — which is why
 * nobody testing with the arrow keys ever saw it.
 *
 * The numbers are what a foot does. A flick straight off the pedal is
 * about 40 ms of travel, so 25 per second; a brisk analogue release is
 * 120 ms, so 8; a lazy roll-off is 400 ms, so 2.5. A threshold of 4.5
 * takes the first two and leaves the last one alone, which is the
 * distinction the sound is trying to draw: lifting off pops, easing
 * off does not.
 *
 * sound.ts already carries this exact lesson for the rev limiter, whose
 * stutter rate was a function of frame rate until it was pinned to the
 * clock. This is the same bug, one screen further down, in the code
 * that decides whether the car has an overrun at all.
 */
const BURBLE_LIFT_RATE = 4.5;

function makeNoisePool(ctx: AudioContext): AudioBuffer[] {
  const pool: AudioBuffer[] = [];
  for (let k = 0; k < NOISE_POOL; k++) {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * NOISE_SECONDS), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    pool.push(buf);
  }
  return pool;
}

/**
 * The output ceiling: identity below the knee, asymptotic above it.
 *
 * A DynamicsCompressorNode is a COMPRESSOR, and calling it a limiter
 * does not make it one. Measured: driven six times past the mix's
 * staging it pulled 12.4 dB — working exactly as specified — and the
 * output still peaked at 2.69, because a 20:1 ratio reduces overs
 * rather than stopping them, and a 3 ms attack lets transients through
 * underneath it entirely.
 *
 * This is the actual brick wall. Below `knee` it is the identity, so at
 * the levels this game really runs (peaks around 0.44) it is bit for
 * bit transparent and does nothing at all. Above it the curve bends
 * toward 1 and never reaches it — and because a WaveShaper clamps any
 * input beyond +/-1 to the curve's endpoint, the output cannot exceed
 * 1.0 no matter what arrives. That is a guarantee rather than a
 * tendency, which is what "cannot clip" has to mean.
 */
function ceilingCurve(knee = 0.85): Float32Array {
  const n = 2048;
  const curve = new Float32Array(n);
  const span = 1 - knee;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + span * Math.tanh((a - knee) / span);
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

function softClipCurve(): Float32Array {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * 2.2);
  }
  return curve;
}

/**
 * Where the whole mix sits, before the limiter.
 *
 * 0.75, unchanged — and it is worth saying why, because it was briefly
 * 12 on the strength of a measurement that was wrong.
 *
 * An analyser on the output appeared to show the game peaking at 0.025
 * flat out at 300 km/h in a slide, about 32 dB below full scale, and
 * barely louder than an idling car. Both readings came from a MUTED
 * master: the test paused the game to control the frame, engine
 * setPaused() forwards to sound setPaused(), and that sets this gain to
 * zero. The only thing still reaching the tap was the music, which is a
 * soundtrack playing at a steady level — measured correctly, and
 * mistaken for the mix.
 *
 * Measured properly, with the game paused and the sound explicitly
 * un-paused, the mix runs 0.048 RMS at idle and 0.154 flat out. That is
 * about -16 dBFS with a threefold swing between resting and working,
 * which is a healthy game mix and needed no gain at all. Sixteen times
 * it would have pinned the limiter permanently and flattened every
 * dynamic the rest of this file exists to create.
 *
 * 0.89 is +1.5 dB over 0.75. Measured at flat out, 0.75 peaked at 0.785
 * with the limiter taking 1.1 dB; 0.89 peaks at 0.793 with the limiter
 * taking 2.5 dB, past the 1 dB this level was set against. A step of
 * +3 dB (1.05) would have the limiter taking 3-4 dB, so 0.89 is a judgement
 * between loudness and headroom, not a measured target.
 */
const MASTER_GAIN = 0.89;

export class SoundEngine {
  private ctx: AudioContext;
  private master: GainNode;
  /** Final stage. Everything, music included, passes through it. */
  private limiter: DynamicsCompressorNode;
  /** The hard ceiling after the limiter — see ceilingCurve. */
  private ceiling: WaveShaperNode;
  /** Sub-sonic highpass ahead of the limiter; see the constructor. */
  private clarityHp: BiquadFilterNode;
  /** The bed's low-mid dip; see the constructor. */
  private bedTone!: BiquadFilterNode;
  /** The continuous bed: engine, exhaust, tires, wind, ambience. This is
   *  what ducks under a voice line — the layers a listener stops needing
   *  when someone is talking to them. */
  private bed!: GainNode;
  /** One-shots and recorded samples. Ducks a little, never to nothing:
   *  an impact you cannot hear because a rival is talking is a bug. */
  private sfx!: GainNode;
  /** Where the bed sits when nothing is ducking it. */
  private bedLevel = 1;
  private sfxLevel = 1;
  private noise: AudioBuffer[];
  /** Which buffer and which detuning the next looping source gets. */
  private noiseTurn = 0;
  muted = false;

  // Engine layers
  private engOscs: OscillatorNode[] = [];
  /** The oscillator bank playing now, and the one fading out behind it
   *  after an engine swap. A bank with a voice id plays that engine's
   *  voice (voices.ts); the legacy bank, null id, is the three generic
   *  oscillators every engine used to share. */
  private engBank: { oscs: OscillatorNode[]; out: GainNode; voice: EngineId | null; cyl: number } | null = null;
  private engBankOld: { oscs: OscillatorNode[]; out: GainNode; voice: EngineId | null; cyl: number } | null = null;
  private engVoiceIn!: GainNode;
  private engFormant!: BiquadFilterNode;
  private engMakeup!: GainNode;
  /** Combustion jitter: a slow random wander, in cents, fed to every
   *  oscillator's detune in a voiced bank. See fitVoice. */
  private engJitter!: GainNode;
  /** Per-layer gains, kept so a swap can re-voice the mix: a big engine
   *  is carried by its sub-octave, a small one by its fundamental. */
  private engLayerGains: GainNode[] = [];
  /** The fitted engine's voice. A four-stroke fires cylinders/2 times
   *  per crank revolution, so this is what sets the pitch — not the
   *  engine speed, and not a curve fitted by ear. */
  private engCylinders = 4;
  private engIdleRpm = 800;
  private engRedlineRpm = 6800;
  /** Cross-plane lope: half-order amplitude modulation of the exhaust.
   *  Zero for everything that is not a cross-plane V8. */
  private lopeOsc: OscillatorNode | null = null;
  private lopeAmt: GainNode | null = null;
  private lopeDepth = 0;
  private engGain: GainNode;
  private engFilter: BiquadFilterNode;
  /**
   * The exhaust, in three bands.
   *
   * `exhaustFilter`/`exhaustGain` are the MID band and keep their old
   * names deliberately: the cross-plane lope is summed into that gain,
   * and the lope belongs in the middle of the spectrum where a burble is
   * actually audible. Renaming it would have moved the lope onto a band
   * chosen by alphabet rather than by ear.
   */
  private exLowGain: GainNode;
  private exLowFilter: BiquadFilterNode;
  private exhaustGain: GainNode;
  private exhaustFilter: BiquadFilterNode;
  private exHighGain: GainNode;
  private exHighFilter: BiquadFilterNode;
  /** The fitted system's voice, against stock. Set by setExhaust(). */
  private exPitch = 1;
  private exRasp = 1;
  private exLoud = 1;
  /** Balance of the three bands. Stock is flat. */
  private exLow = 1;
  private exMid = 1;
  private exHigh = 1;
  private windGain: GainNode;
  private windFilter: BiquadFilterNode;
  private skidGain: GainNode;
  private skidFilter: BiquadFilterNode;
  private skidWarble: OscillatorNode;
  /** Second warble at an incommensurate rate — one LFO reads as a siren. */
  private skidWarble2: OscillatorNode;
  /** The squeal's harmonic. A slipping tyre is a stick-slip oscillator,
   *  so it rings at a fundamental AND its overtone, not one band. */
  private skidHarm: BiquadFilterNode;
  private skidHarmGain: GainNode;
  /** Roughness: the tearing amplitude modulation of rubber letting go. */
  private skidRough: OscillatorNode;
  private skidRoughAmt: GainNode;
  private scrubGain: GainNode;
  // Induction: the intake growl that swells with load
  private inductionGain: GainNode;
  private inductionFilter: BiquadFilterNode;
  // Brakes: pad rumble + rotor squeal
  private brakeRumbleGain: GainNode;
  private brakeRumbleFilter: BiquadFilterNode;
  private brakeSquealGain: GainNode;
  private brakeSquealFilter: BiquadFilterNode;
  /** ABS: a low buzz chopped at the pump's rate, so a stop with anti-lock sounds like one. */
  private absAmp: GainNode;
  private absDepth: GainNode;
  private prevBrake = 0;
  private prevLock = 0;
  private nextBrakeCueAt = 0;
  // The horn: the trumpets and the beat LFO, the clip/formant chain, and
  // the envelope — which doubles as the "is it on" flag. hornBase is the
  // low trumpet in Hz; setHorn() moves it with the car.
  private hornOscs: OscillatorNode[] = [];
  private hornNodes: AudioNode[] = [];
  private hornGain: GainNode | null = null;
  private hornBase = 420;
  private lastGear = 0;
  private revUntil = 0;
  private paused = false;
  private nextBurbleAt = 0;
  // Forced-induction layers (created on demand by configureAspiration)
  private whineOsc: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;
  private whineMode: "none" | "turbo" | "super" = "none";
  private nosGain: GainNode | null = null;
  /** The lower "rush of air" layer under the NOS hiss — see setNos(). */
  private nosBodyGain: GainNode | null = null;

  // 3D bus — everything positional hangs off these
  private panners = new Map<string, { panner: PannerNode; gain: GainNode }>();
  private rivalVoice: CarVoice | null = null;
  private trafficVoices: CarVoice[] = [];
  // Environment
  private seaGain: GainNode | null = null;
  private seaFilter: BiquadFilterNode | null = null;
  private cityGain: GainNode | null = null;
  /** Rain on the roof and the glass. */
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  /** The underpass. A convolver with an impulse generated from the box's
   *  own dimensions, and the wet/dry send that puts the car inside it. */
  private roomSend: GainNode | null = null;
  private roomConv: ConvolverNode | null = null;
  // Tire roll on the road surface, and the kerb rumble over it
  private rollGain: GainNode;
  private rollFilter: BiquadFilterNode;
  private rumbleGain: GainNode;
  private rumbleLfo: OscillatorNode;
  /** Rev-limiter stutter phase, advanced while the governor holds. */
  private limiterPhase = 0;
  /** Audio-clock time of the last update(), for rate-independent phase. */
  private limiterLast = 0;

  /** Recorded one-shots from public/audio/sfx (ElevenLabs or any authored
   *  audio), decoded at boot. Each event checks here first and falls
   *  back to its synth voice — the game never waits on, or breaks
   *  because of, an audio file. */
  private samples = new Map<string, { buf: AudioBuffer; gain: number }>();
  /** Looped skid bed, when the manifest ships one. */
  private sampleSkidGain: GainNode | null = null;
  /** The recorded slide bed's own source, kept so a spin can pull its
   *  pitch down the way it pulls the synth squeal's. */
  private sampleSkidSrc: AudioBufferSourceNode | null = null;

  constructor() {
    this.ctx = new AudioContext();
    this.noise = makeNoisePool(this.ctx);
    this.master = this.ctx.createGain();
    this.master.gain.value = MASTER_GAIN;
    /**
     * The limiter, and the reason there is now a bus to put it on.
     *
     * Before this the master was a gain wired straight to the
     * destination, and the music was not even wired to the master — it
     * connected to the destination on its own. So the game had no final
     * bus at all: the summing point was the DAC, and nothing can meter,
     * compress or limit a DAC. Every level in this file was authored
     * blind to what the sum of them did.
     *
     * Configured as a limiter rather than a compressor: hard knee, high
     * ratio, fast attack, and a release long enough not to pump on the
     * engine's own beat. It should be doing nothing at all most of the
     * time — it exists so that a crash, a backfire and a redline landing
     * on the same frame cannot clip, which is exactly when a mix without
     * one falls apart.
     */
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.25;
    // ...and the ceiling after it. The compressor does the musical work
    // — riding a loud passage down gently — and this catches whatever it
    // was too slow or too gentle to stop. Oversampled, because
    // saturating a signal generates harmonics and the ones above Nyquist
    // fold back down as aliasing if they are not run at a higher rate.
    this.ceiling = this.ctx.createWaveShaper();
    this.ceiling.curve = ceilingCurve() as Float32Array<ArrayBuffer>;
    this.ceiling.oversample = "4x";
    // CLARITY, measured at the output tap (tools: clarity sweep in the
    // commit that added this). Two cuts that clear room rather than add
    // colour:
    //
    //   sub-sonic  a 25 Hz highpass ahead of the limiter. Below that is
    //              energy no speaker in a laptop or a phone reproduces,
    //              and the music alone was 35% of its power under 60 Hz
    //              — so the limiter was riding 2-3 dB of gain reduction
    //              on flat-out and slide scenes largely for rumble nobody
    //              hears, and ducking everything that is heard with it.
    this.clarityHp = this.ctx.createBiquadFilter();
    this.clarityHp.type = "highpass";
    this.clarityHp.frequency.value = 25;
    this.clarityHp.Q.value = 0.707;
    this.master.connect(this.clarityHp).connect(this.limiter).connect(this.ceiling).connect(this.ctx.destination);
    // Two sub-buses under the master, so the mix has somewhere to move.
    // Before this everything connected straight to the master and there
    // was no way to duck one thing under another — which is the whole
    // job of a mix.
    this.bed = this.ctx.createGain();
    this.bed.gain.value = this.bedLevel;
    //   mud        a 3 dB dip at 320 Hz on the bed. Engine, exhaust boom,
    //              tyre roll and city hum all pile up in 250-800 Hz: at a
    //              100 km/h cruise that band was 51% of the whole mix, the
    //              "cardboard box" sound, and it is where the music's
    //              chords and every one-shot's body have to be heard.
    this.bedTone = this.ctx.createBiquadFilter();
    this.bedTone.type = "peaking";
    this.bedTone.frequency.value = 320;
    this.bedTone.Q.value = 0.8;
    this.bedTone.gain.value = -3;
    this.bed.connect(this.bedTone).connect(this.master);
    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = this.sfxLevel;
    this.sfx.connect(this.master);

    // The room, as a parallel send off both sub-buses.
    //
    // A send rather than an insert, so the dry path is untouched and the
    // tunnel is something ADDED as you go under the deck rather than a
    // filter the whole game plays through. Both buses feed it: the bed
    // so the engine and the tyres ring, and the one-shots so a crash
    // under there sounds like a crash under there. It sums back at the
    // master, ahead of the limiter, because a room that could not be
    // limited would be the one thing in the mix able to clip.
    this.roomConv = this.ctx.createConvolver();
    this.roomConv.normalize = false;
    this.roomConv.buffer = makeTunnelImpulse(this.ctx);
    this.roomSend = this.ctx.createGain();
    this.roomSend.gain.value = 0;
    this.bed.connect(this.roomSend);
    this.sfx.connect(this.roomSend);
    this.roomSend.connect(this.roomConv).connect(this.master);
    void this.loadSfxManifest();

    // --- Engine: saw fundamental + detuned octave + square sub,
    // soft-clipped, through a lowpass that opens with throttle/RPM
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = softClipCurve() as Float32Array<ArrayBuffer>;
    this.engFilter = this.ctx.createBiquadFilter();
    this.engFilter.type = "lowpass";
    this.engFilter.frequency.value = 400;
    this.engGain = this.ctx.createGain();
    this.engGain.gain.value = 0;
    // The voice path: every bank sums into engVoiceIn and into the soft
    // clip — then a DC blocker, because a pulse train is lopsided and a
    // symmetric clip on a lopsided wave leaves an offset on the bed; then
    // the pipe resonance of the fitted engine (a peaking band, flat until
    // a voice is fitted); then the voice's make-up gain (voices.ts,
    // voiceLevels), 1 for the legacy bank.
    //
    // The resonance comes AFTER the clip. It sat before it at first, and
    // voiceLevels levels the voice into the clip without it: a +5 dB band
    // ahead of a curve that stops at full scale drove the clip up to 1.3x
    // harder than the legacy mix and left two voices 1.4-2.0 dB loud. A
    // pipe resonates on the pulses the engine has already made, so this
    // is also where it physically belongs.
    this.engVoiceIn = this.ctx.createGain();
    this.engFormant = this.ctx.createBiquadFilter();
    this.engFormant.type = "peaking";
    this.engFormant.frequency.value = 1000;
    this.engFormant.gain.value = 0;
    const dcBlock = this.ctx.createBiquadFilter();
    dcBlock.type = "highpass";
    dcBlock.frequency.value = 20;
    dcBlock.Q.value = 0.707;
    this.engMakeup = this.ctx.createGain();
    this.engVoiceIn.connect(shaper);
    // No two combustion cycles are the same: the burn varies from one to
    // the next, and an engine held at a steady speed wanders a few cents
    // around it. A voice built from an exact cycle spectrum does not —
    // held at idle it repeated itself sample for sample every seven
    // cycles, and check:glitch read the paused bus as a loop (0.74 with
    // itself at 0.994 s). Noise lowpassed to a few hertz, 5 cents deep,
    // on the DETUNE of all three oscillators: detune is multiplicative,
    // so the same cents on each keeps their ratios, and the voice stays
    // the voice while it stops being a recording of one cycle.
    const jitterLp = this.ctx.createBiquadFilter();
    jitterLp.type = "lowpass";
    jitterLp.frequency.value = 3;
    this.engJitter = this.ctx.createGain();
    // Full-scale uniform noise through that lowpass comes out at 0.0082
    // RMS (computed offline over two minutes at 44.1 kHz), so 611 makes
    // the wander 5 cents RMS.
    this.engJitter.gain.value = 611;
    this.loopNoise().connect(jitterLp).connect(this.engJitter);
    shaper.connect(dcBlock).connect(this.engFormant).connect(this.engMakeup)
      .connect(this.engFilter).connect(this.engGain).connect(this.bed);

    const layers: Array<[OscillatorType, number, number]> = [
      ["sawtooth", 1, 0.5], // fundamental
      ["sawtooth", 2.02, 0.25], // beating octave
      ["square", 0.5, 0.35], // sub thump
    ];
    const legacyOut = this.ctx.createGain();
    legacyOut.connect(this.engVoiceIn);
    for (const [type, ratio, level] of layers) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = 55 * ratio;
      const g = this.ctx.createGain();
      g.gain.value = level;
      osc.connect(g).connect(legacyOut);
      osc.start();
      this.engOscs.push(osc);
      this.engLayerGains.push(g);
    }
    this.engBank = { oscs: this.engOscs, out: legacyOut, voice: null, cyl: 4 };

    // --- Exhaust: boom, bark and rasp
    //
    // This was one bandpass at 180 Hz, and one band can only ever say
    // "more exhaust". Every system in the shop sounded like the same pipe
    // at a different volume, because that is literally what it was — the
    // spec's pitch/rasp/loud slid one filter around and nothing else.
    //
    // A real pipe speaks in three places at once. There is a boom you
    // feel rather than hear, near the firing order's low harmonics; a
    // bark in the middle of your hearing where the silencer either eats
    // it or does not; and a metallic rasp on top that a thin-wall
    // titanium system has and a stock cast silencer never will. What
    // separates two exhausts is the BALANCE of those three, not the
    // level of one, so the shop now sells a balance.
    const band = (freq: number, q: number): [BiquadFilterNode, GainNode] => {
      const f = this.ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = freq;
      f.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      this.loopNoise().connect(f).connect(g).connect(this.bed);
      return [f, g];
    };
    // Low Q on the top band on purpose: rasp is broadband hiss with a
    // tilt, not a whistle. A high Q up there rings like a kettle.
    [this.exLowFilter, this.exLowGain] = band(75, 1.6);
    [this.exhaustFilter, this.exhaustGain] = band(430, 1.2);
    [this.exHighFilter, this.exHighGain] = band(2100, 0.9);

    // --- Cross-plane lope.
    //
    // A cross-plane V8 does not fire evenly within a bank: two of its
    // eight pulses land on the wrong side of the beat, and the half-crank-
    // order thump that produces IS the burble. At idle it is about six
    // beats a second and unmistakable; at road speed it climbs into the
    // note as roughness. Both come out of the same one oscillator,
    // because both are the same phenomenon.
    //
    // Summed into the exhaust gain rather than multiplied through a
    // second stage: an oscillator connected to an AudioParam adds to it,
    // so a depth of d swings the exhaust between (1-d) and (1+d) of its
    // level and costs one node.
    this.lopeOsc = this.ctx.createOscillator();
    this.lopeOsc.type = "sine";
    this.lopeOsc.frequency.value = 6;
    this.lopeAmt = this.ctx.createGain();
    this.lopeAmt.gain.value = 0;
    this.lopeOsc.connect(this.lopeAmt).connect(this.exhaustGain.gain);
    this.lopeOsc.start();

    // --- Wind / road roar
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = "lowpass";
    this.windFilter.frequency.value = 350;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    this.loopNoise().connect(this.windFilter).connect(this.windGain).connect(this.bed);

    // --- Tire squeal: warbled bandpass noise. Two bands, because a real
    // slide is a high rotor-like squeal riding on a broad rubber scrub —
    // one band alone reads as a kettle whistle.
    this.skidFilter = this.ctx.createBiquadFilter();
    this.skidFilter.type = "bandpass";
    this.skidFilter.frequency.value = 1100;
    this.skidFilter.Q.value = 7;
    this.skidWarble = this.ctx.createOscillator();
    this.skidWarble.frequency.value = 9;
    const warbleAmt = this.ctx.createGain();
    warbleAmt.gain.value = 170;
    this.skidWarble.connect(warbleAmt).connect(this.skidFilter.frequency);
    this.skidWarble.start();
    // Second warble, deliberately not a multiple of the first. Two
    // incommensurate rates never line up, so the squeal wanders the way
    // a real one does; a single LFO reads as a siren within a second.
    this.skidWarble2 = this.ctx.createOscillator();
    this.skidWarble2.frequency.value = 13.7;
    const warbleAmt2 = this.ctx.createGain();
    warbleAmt2.gain.value = 130;
    this.skidWarble2.connect(warbleAmt2).connect(this.skidFilter.frequency);
    this.skidWarble2.start();

    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;

    // ROUGHNESS. A tyre at the limit is a stick-slip oscillator: it grips,
    // tears free, grips again, tens of times a second. That buzz is what
    // separates a tyre letting go from a kettle, and no amount of filter
    // tuning produces it — it has to be amplitude modulation. Modulating
    // around unity rather than from zero keeps the squeal continuous
    // instead of gating it on and off.
    this.skidRough = this.ctx.createOscillator();
    this.skidRough.type = "sawtooth";
    this.skidRough.frequency.value = 42;
    this.skidRoughAmt = this.ctx.createGain();
    this.skidRoughAmt.gain.value = 0;
    this.skidRough.connect(this.skidRoughAmt).connect(this.skidGain.gain);
    this.skidRough.start();

    const skidSrc = this.loopNoise();
    skidSrc.connect(this.skidFilter).connect(this.skidGain).connect(this.bed);

    // The overtone, a fifth above and narrower. Real squeal energy sits
    // in a stack of peaks; one band alone is a whistle.
    this.skidHarm = this.ctx.createBiquadFilter();
    this.skidHarm.type = "bandpass";
    this.skidHarm.frequency.value = 1650;
    this.skidHarm.Q.value = 14;
    this.skidHarmGain = this.ctx.createGain();
    this.skidHarmGain.gain.value = 0;
    skidSrc.connect(this.skidHarm).connect(this.skidHarmGain).connect(this.bed);

    // Broad low scrub under the squeal — the tire's contact patch tearing
    const scrubFilter = this.ctx.createBiquadFilter();
    scrubFilter.type = "bandpass";
    scrubFilter.frequency.value = 320;
    scrubFilter.Q.value = 1.4;
    this.scrubGain = this.ctx.createGain();
    this.scrubGain.gain.value = 0;
    this.loopNoise().connect(scrubFilter).connect(this.scrubGain).connect(this.bed);

    // --- Induction: airbox growl. Tracks load rather than road speed, so
    // it separates "pinned throttle" from "coasting at the same revs" —
    // the cue that makes acceleration feel like effort instead of pitch.
    this.inductionFilter = this.ctx.createBiquadFilter();
    this.inductionFilter.type = "bandpass";
    this.inductionFilter.frequency.value = 480;
    this.inductionFilter.Q.value = 0.9;
    this.inductionGain = this.ctx.createGain();
    this.inductionGain.gain.value = 0;
    this.loopNoise().connect(this.inductionFilter).connect(this.inductionGain).connect(this.bed);

    // --- Tire roll: the broad hiss of rubber on asphalt. It is what
    // makes a car sound like it is on a road rather than in a vacuum,
    // and it rises with speed independently of engine revs.
    this.rollFilter = this.ctx.createBiquadFilter();
    this.rollFilter.type = "bandpass";
    this.rollFilter.frequency.value = 700;
    this.rollFilter.Q.value = 0.6;
    this.rollGain = this.ctx.createGain();
    this.rollGain.gain.value = 0;
    this.loopNoise().connect(this.rollFilter).connect(this.rollGain).connect(this.bed);

    // --- Kerb/shoulder rumble: the roll noise chopped by a fast LFO, so
    // running wide over the rumble strip buzzes through the floor.
    {
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 260;
      this.rumbleGain = this.ctx.createGain();
      this.rumbleGain.gain.value = 0;
      const depth = this.ctx.createGain();
      depth.gain.value = 0.85;
      this.rumbleLfo = this.ctx.createOscillator();
      this.rumbleLfo.type = "square";
      this.rumbleLfo.frequency.value = 22;
      this.rumbleLfo.connect(depth).connect(this.rumbleGain.gain);
      this.rumbleLfo.start();
      this.loopNoise().connect(f).connect(this.rumbleGain).connect(this.bed);
    }

    // --- Brakes: a low pad-on-rotor rumble plus a high metallic squeal
    // that only appears under real pressure at speed
    this.brakeRumbleFilter = this.ctx.createBiquadFilter();
    this.brakeRumbleFilter.type = "lowpass";
    this.brakeRumbleFilter.frequency.value = 260;
    this.brakeRumbleGain = this.ctx.createGain();
    this.brakeRumbleGain.gain.value = 0;
    this.loopNoise()
      .connect(this.brakeRumbleFilter)
      .connect(this.brakeRumbleGain)
      .connect(this.bed);

    this.brakeSquealFilter = this.ctx.createBiquadFilter();
    this.brakeSquealFilter.type = "bandpass";
    this.brakeSquealFilter.frequency.value = 2400;
    // Resonant enough to read as rotor ring rather than hiss, but not so
    // narrow that it passes no energy — at Q 14 the squeal measured only
    // 3% over coasting and simply vanished under the engine.
    this.brakeSquealFilter.Q.value = 7;
    this.brakeSquealGain = this.ctx.createGain();
    this.brakeSquealGain.gain.value = 0;
    this.loopNoise()
      .connect(this.brakeSquealFilter)
      .connect(this.brakeSquealGain)
      .connect(this.bed);

    // ABS: the pump opens and closes the line about 14 times a second, and
    // each cycle lets the pads go and bites them again. What reaches the ear
    // is a low mechanical buzz chopped at that rate, with a click on every
    // bite. A saw at 58 Hz through a low-pass is the buzz; a square LFO at
    // 14 Hz scales it from silence to full, so it is a pulse, not a tone.
    const absCarrier = this.ctx.createOscillator();
    absCarrier.type = "sawtooth";
    absCarrier.frequency.value = 58;
    const absLow = this.ctx.createBiquadFilter();
    absLow.type = "lowpass";
    absLow.frequency.value = 380;
    this.absAmp = this.ctx.createGain();
    this.absAmp.gain.value = 0;
    this.absDepth = this.ctx.createGain();
    this.absDepth.gain.value = 0;
    const absLfo = this.ctx.createOscillator();
    absLfo.type = "square";
    absLfo.frequency.value = 14;
    absLfo.connect(this.absDepth).connect(this.absAmp.gain);
    absCarrier.connect(absLow).connect(this.absAmp).connect(this.bed);
    absCarrier.start();
    absLfo.start();

    // Autoplay-policy recovery: contexts created outside a gesture call
    // stack (we start after an async chunk import) can come up suspended,
    // especially on Safari. Try now, and again on the next real gesture.
    if (this.ctx.state !== "running") this.resume();
  }

  /** The shared AudioContext — the music player rides on this one. */
  /**
   * A positioned source on the 3D bus. WebAudio's panner does the
   * distance law and the stereo placement for us; everything that has a
   * location in the world goes through one of these rather than being
   * mixed flat into the master.
   */
  private makePanner(name: string, refDistance = 8, rolloff = 1.1): GainNode {
    const hit = this.panners.get(name);
    if (hit) return hit.gain;
    const panner = this.ctx.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "inverse";
    panner.refDistance = refDistance;
    panner.rolloffFactor = rolloff;
    panner.maxDistance = 400;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.connect(panner).connect(this.bed);
    this.panners.set(name, { panner, gain });
    return gain;
  }

  private setPannerPos(name: string, x: number, y: number, z: number): void {
    const p = this.panners.get(name);
    if (!p) return;
    const t = this.ctx.currentTime;
    // setPosition is deprecated; the AudioParams glide instead of
    // jumping, which also stops fast movement from clicking.
    if (p.panner.positionX) {
      p.panner.positionX.setTargetAtTime(x, t, 0.02);
      p.panner.positionY.setTargetAtTime(y, t, 0.02);
      p.panner.positionZ.setTargetAtTime(z, t, 0.02);
    } else {
      (p.panner as unknown as { setPosition(x: number, y: number, z: number): void })
        .setPosition(x, y, z);
    }
  }

  /**
   * The world outside the car. Surf on the seaward side of the corniche
   * and a broad city hum inland, cross-faded by how coastal the road is
   * — the Gulf Road's whole character is that the sea is on your left
   * for half the lap.
   */
  private ensureAmbience(): void {
    if (this.seaGain) return;
    // Sea: filtered noise with a slow swell, placed out on the water
    const seaBus = this.makePanner("sea", 26, 0.5);
    this.seaFilter = this.ctx.createBiquadFilter();
    this.seaFilter.type = "lowpass";
    this.seaFilter.frequency.value = 900;
    this.seaGain = this.ctx.createGain();
    this.seaGain.gain.value = 0;
    const swell = this.ctx.createOscillator();
    swell.frequency.value = 0.12; // the long breath of surf
    const swellAmt = this.ctx.createGain();
    swellAmt.gain.value = 320;
    swell.connect(swellAmt).connect(this.seaFilter.frequency);
    swell.start();
    this.loopNoise().connect(this.seaFilter).connect(this.seaGain).connect(seaBus);
    seaBus.gain.value = 1;

    // City: a low un-positioned hum — it is everywhere, not somewhere
    const cityFilter = this.ctx.createBiquadFilter();
    cityFilter.type = "lowpass";
    cityFilter.frequency.value = 220;
    this.cityGain = this.ctx.createGain();
    this.cityGain.gain.value = 0;
    this.loopNoise().connect(cityFilter).connect(this.cityGain).connect(this.bed);

    // Rain on the car — the roof, the glass, the bonnet.
    //
    // Filtered noise rather than modelled drops, and that is derived
    // rather than chosen for cheapness: a downpour on the four square
    // metres of roof and glass a car presents is thousands of impacts a
    // second, and thousands of impacts a second IS noise. Discrete
    // events would be the wrong model as well as the expensive one.
    //
    // The centre frequency is a DESIGN VALUE and is labelled as one:
    // where a steel roof panel rings is not something this codebase
    // measures. 2.2 kHz with a wide Q reads as water on a hard skin
    // rather than as static or as surf.
    this.rainFilter = this.ctx.createBiquadFilter();
    this.rainFilter.type = "bandpass";
    this.rainFilter.frequency.value = 2200;
    this.rainFilter.Q.value = 0.8;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    this.loopNoise().connect(this.rainFilter).connect(this.rainGain).connect(this.bed);
  }

  /**
   * One car's engine, positioned on the 3D bus.
   *
   * The rival had this and nothing else did. Written once and used for
   * both, so a car in the next lane is made of the same thing the rival
   * is — two oscillators through a soft clip and a lowpass — rather than
   * a second, thinner idea of what an engine sounds like.
   */
  private makeCarVoice(name: string): CarVoice {
    const bus = this.makePanner(name, 6, 1.4);
    bus.gain.value = 1;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 700;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = softClipCurve() as Float32Array<ArrayBuffer>;
    shaper.connect(filter).connect(gain).connect(bus);
    const osc: OscillatorNode[] = [];
    for (const [type, ratio, level] of [
      ["sawtooth", 1, 0.5],
      ["square", 0.5, 0.3],
    ] as Array<[OscillatorType, number, number]>) {
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.value = 60 * ratio;
      const g = this.ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(shaper);
      o.start();
      osc.push(o);
    }
    return { osc, gain, filter, panner: this.panners.get(name)!.panner };
  }

  /** Set a voice going at a speed and a load, or fade it out. */
  private driveVoice(
    v: CarVoice,
    at: { x: number; y: number; z: number } | null,
    speedKmh: number,
    throttle: number,
    peak: number,
    t: number
  ): void {
    if (!at) {
      v.gain.gain.setTargetAtTime(0, t, 0.2);
      return;
    }
    v.panner.positionX.setTargetAtTime(at.x, t, 0.05);
    v.panner.positionY.setTargetAtTime(at.y, t, 0.05);
    v.panner.positionZ.setTargetAtTime(at.z, t, 0.05);
    const rpm = Math.min(1, speedKmh / 220);
    for (let i = 0; i < v.osc.length; i++) {
      const ratio = i === 0 ? 1 : 0.5;
      v.osc[i].frequency.setTargetAtTime((46 + rpm * 120) * ratio, t, 0.06);
    }
    v.filter.frequency.setTargetAtTime(300 + throttle * 900 + rpm * 600, t, 0.08);
    v.gain.gain.setTargetAtTime(peak * (0.5 + throttle * 0.5), t, 0.08);
  }

  /** The rival's engine, positioned. Hearing them come up behind you is
   *  half of what makes a chase a chase. */
  private ensureRival(): void {
    if (this.rivalVoice) return;
    this.rivalVoice = this.makeCarVoice("rival");
    // The traffic pool is built with it: four voices, because the ear
    // cannot follow more than a few engines and forty-six panners is a
    // budget spent on nothing. The nearest few are the ones you would
    // hear anyway.
    for (let i = 0; i < TRAFFIC_VOICES; i++) {
      this.trafficVoices.push(this.makeCarVoice(`traffic${i}`));
    }
  }

  /**
   * Where anything outside this class should connect.
   *
   * The music used to connect straight to ctx.destination, so the game
   * had two independent outputs and no place where the whole mix
   * existed. Routing it here puts it under the same limiter as
   * everything else, which is what makes a crash duck the soundtrack
   * for free rather than pile on top of it.
   */
  get mixBus(): GainNode {
    return this.master;
  }

  /**
   * The last node before the destination — what actually leaves.
   *
   * Exposed because a test that taps `master` is measuring the bus and
   * not the output, and the difference is the entire limiter and
   * ceiling. That mistake was made here: a proof that the ceiling holds
   * the output under full scale was read off the master, showed a peak
   * of 2.5, and looked like the ceiling had failed when it had simply
   * never been in the measured path.
   */
  get outputTap(): AudioNode {
    return this.ceiling;
  }

  get audioContext(): AudioContext {
    return this.ctx;
  }

  /** Safe to call from any user-gesture handler; no-op when running. */
  resume(): void {
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
  }

  /**
   * Fit an engine. Cylinder count, rev range and voicing — everything
   * that makes a four sound like a four.
   *
   * The layer mix moves with the engine because the same three
   * oscillators have to carry a 1.6 that lives on its fundamental and a
   * 5.7 that is felt on the octave below it. A single fixed mix makes
   * every engine the same engine at a different pitch.
   */
  setEngine(e: {
    id?: EngineId;
    cylinders: number;
    idleRpm: number;
    redlineRpm: number;
    subMix: number;
    lopeDepth: number;
  }): void {
    this.engCylinders = e.cylinders;
    this.engIdleRpm = e.idleRpm;
    this.engRedlineRpm = e.redlineRpm;
    this.lopeDepth = e.lopeDepth;
    // Fundamental gives up what the sub takes, so the total stays put and
    // a swap changes the colour rather than the volume.
    if (this.engBank?.voice === null && this.engLayerGains.length === 3) {
      this.engLayerGains[0].gain.value = 0.85 - e.subMix;
      this.engLayerGains[1].gain.value = 0.25;
      this.engLayerGains[2].gain.value = e.subMix;
    }
    // This engine's own voice, if it has one — and only when it is a
    // different engine: refitting the same one must not restart its bank.
    if (e.id && ENGINE_VOICES[e.id] && this.engBank?.voice !== e.id) this.fitVoice(e.id, e.subMix);
  }

  /**
   * Crossfade to a fresh bank playing this engine's voice.
   *
   * A fresh bank rather than setPeriodicWave on the running oscillators:
   * swapping a live oscillator's table jumps its waveform mid-cycle, and
   * that is a click. Two banks overlap for 80 ms on the audio clock, the
   * new one starting at the old one's pitch, and the old one is stopped
   * and let go once it is silent.
   */
  private fitVoice(id: EngineId, subMix: number): void {
    const v = ENGINE_VOICES[id];
    const lv = voiceLevels(v, subMix);
    const tables = voiceTables(v, lv.inGain);
    const t = this.ctx.currentTime;
    const XF = 0.08;
    const f = this.engOscs[0]?.frequency.value ?? 55;
    const wave = (tb: { real: Float32Array; imag: Float32Array }) =>
      this.ctx.createPeriodicWave(tb.real as Float32Array<ArrayBuffer>, tb.imag as Float32Array<ArrayBuffer>, {
        disableNormalization: true,
      });
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(1, t + XF);
    out.connect(this.engVoiceIn);
    // Slot order is the one tests/engines.mjs reads: [0] fires at f, [2]
    // is the half-order at f/2; [1] is the cycle, f over cylinders.
    const oscs = ([
      [tables.firing, f],
      [tables.cycle, f / v.cylinders],
      [tables.bank, f / 2],
    ] as const).map(([tb, hz]) => {
      const o = this.ctx.createOscillator();
      o.setPeriodicWave(wave(tb));
      o.frequency.setValueAtTime(hz, t);
      this.engJitter.connect(o.detune);
      o.connect(out);
      o.start(t);
      return o;
    });
    // The bank being replaced fades as this one rises, then is released.
    const old = this.engBank;
    if (this.engBankOld) this.releaseBank(this.engBankOld, t);
    if (old) {
      old.out.gain.cancelScheduledValues(t);
      old.out.gain.setValueAtTime(old.out.gain.value, t);
      old.out.gain.linearRampToValueAtTime(0, t + XF);
      this.engBankOld = old;
      old.oscs.forEach((o) => o.stop(t + XF + 0.02));
      old.oscs[0].onended = () => {
        old.oscs.forEach((o) => o.disconnect());
        old.out.disconnect();
        if (this.engBankOld === old) this.engBankOld = null;
      };
    }
    this.engBank = { oscs, out, voice: id, cyl: v.cylinders };
    this.engOscs = oscs;
    this.engLayerGains = [];
    this.engFormant.frequency.setTargetAtTime(v.formant.hz, t, XF / 3);
    this.engFormant.Q.setTargetAtTime(v.formant.q, t, XF / 3);
    this.engFormant.gain.setTargetAtTime(v.formant.gainDb, t, XF / 3);
    this.engMakeup.gain.setTargetAtTime(lv.makeup, t, XF / 3);
  }

  /** Let a bank go that is still sounding — a second swap arriving
   *  inside the first one's fade. A 4 ms release rather than a cut: at
   *  half gain mid-fade, dropping to zero in one sample is a click. */
  private releaseBank(b: { oscs: OscillatorNode[]; out: GainNode }, t: number): void {
    b.out.gain.cancelScheduledValues(t);
    b.out.gain.setValueAtTime(b.out.gain.value, t);
    b.out.gain.setTargetAtTime(0, t, 0.004);
    try { b.oscs.forEach((o) => o.stop(t + 0.03)); } catch { /* already stopped */ }
  }

  /** Wire up the whistle/whine layer for the equipped aspiration mod. */
  configureAspiration(mode: "none" | "turbo" | "super"): void {
    this.whineMode = mode;
    if (mode === "none" || this.whineOsc) {
      if (this.whineGain && mode === "none") this.whineGain.gain.value = 0;
      return;
    }
    this.whineOsc = this.ctx.createOscillator();
    this.whineOsc.type = "sine";
    this.whineOsc.frequency.value = 900;
    this.whineGain = this.ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whineOsc.connect(this.whineGain).connect(this.bed);
    this.whineOsc.start();
  }

  /** Turbo blow-off — the psshh on throttle lift at boost. */
  /**
   * Fit an exhaust system.
   *
   * Until now the catalogue sold a "deeper voice" that no code read: the
   * tune carried an exhaustLevel nobody consumed, so every car sounded
   * identical whatever was bolted to the back of it.
   */
  setExhaust(
    pitch: number,
    rasp: number,
    loud: number,
    tone?: { low: number; mid: number; high: number }
  ): void {
    this.exPitch = pitch;
    this.exRasp = rasp;
    this.exLoud = loud;
    this.exLow = tone?.low ?? 1;
    this.exMid = tone?.mid ?? 1;
    this.exHigh = tone?.high ?? 1;
  }

  /**
   * The crack on a hard lift.
   *
   * Unburnt fuel lighting in a hot pipe: a sharp low thump with a spit of
   * high noise over it. The flame has been drawn at the tips for a while
   * with nothing to hear, which is the one thing a straight pipe is
   * bought for. `strength` is the system's pop, 1 stock to about 2.4.
   */
  backfire(strength = 1): void {
    if (this.ctx.state !== "running") return;
    const s = Math.min(2.6, Math.max(0.5, strength));
    // The CRACK, first and on both paths: 12 ms of noise above 3.2 kHz.
    // Measured at the effects bus the bang was 75% under 250 Hz with
    // almost nothing in the presence band — a thud from inside a box.
    // A backfire is a detonation, and what makes it read as one at the
    // back of a mix is the sharp front edge, not the boom behind it.
    this.oneShotNoise("highpass", 3200, 0.1 * s, 0.012);
    if (this.playSample("backfire", 0.5 * s)) return;
    const t = this.ctx.currentTime;
    // The thump: a short body resonance falling as the pressure leaves.
    const osc = this.ctx.createOscillator();
    osc.type = "square";
    osc.frequency.setValueAtTime(150 * (1 + (s - 1) * 0.12), t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16 * s, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.16);
    osc.connect(g).connect(this.sfx);
    osc.start(t);
    osc.stop(t + 0.18);
    // The spit over the top: bigger systems crack harder and brighter.
    this.oneShotNoise("highpass", 1500 + s * 700, 0.07 * s, 0.07 + s * 0.02);
    this.oneShotNoise("bandpass", 420, 0.05 * s, 0.12, 3);
  }

  blowOff(): void {
    if (this.playSample("blowoff")) return;
    this.oneShotNoise("bandpass", 1500, 0.22, 0.35, 3);
    this.oneShotNoise("highpass", 3800, 0.12, 0.25);
  }

  /**
   * NOS hiss while the bottle is open — two layers, built once and
   * lazily, ridden with the same gain ramp every call.
   *
   * The top layer is the original highpass hiss: the escaping gas
   * itself. On its own it reads thin next to everything else in this
   * file, which layers a body under its top end (`scrape`'s bandpass
   * crack under its highpass grind, `bump`'s ring under its boom) — so
   * a second, independently filtered noise source sits under it here
   * too, a lower bandpass "rush of air" that gives the hiss something
   * to stand on rather than floating alone at 2.2 kHz.
   */
  setNos(active: boolean): void {
    if (!this.nosGain) {
      this.nosGain = this.ctx.createGain();
      this.nosGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 2200;
      this.loopNoise().connect(filter).connect(this.nosGain).connect(this.bed);
    }
    if (!this.nosBodyGain) {
      this.nosBodyGain = this.ctx.createGain();
      this.nosBodyGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 650;
      filter.Q.value = 0.8;
      this.loopNoise().connect(filter).connect(this.nosBodyGain).connect(this.bed);
    }
    const t = this.ctx.currentTime;
    this.nosGain.gain.setTargetAtTime(active ? 0.09 : 0, t, 0.04);
    this.nosBodyGain.gain.setTargetAtTime(active ? 0.11 : 0, t, 0.04);
  }

  /**
   * The bottle opening: a short falling thump plus a bright noise
   * whoosh, the same attack shape `backfire()` uses for its own thump —
   * louder and quicker than the sustain it hands off to, so the two
   * read as one event rather than the sustain just fading up on its
   * own.
   */
  nosKick(): void {
    if (this.playSample("nos-kick", 0.6)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.13);
    osc.connect(g).connect(this.sfx);
    osc.start(t);
    osc.stop(t + 0.14);
    this.oneShotNoise("highpass", 3400, 0.14, 0.1);
  }

  /**
   * The bottle shutting — whether the player let go or the charge ran
   * out mid-boost, both are just `nosActive` going false, so both get
   * this. A softer, shorter downward sweep than the kick: the `bump()`
   * falling-sine idiom, sized down so on and off do not read as the
   * same sound played backwards.
   */
  nosRelease(): void {
    if (this.playSample("nos-release", 0.4)) return;
    const t = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2600, t);
    filter.frequency.exponentialRampToValueAtTime(220, t + 0.18);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseOne();
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0006, t + 0.2);
    src.connect(filter).connect(g).connect(this.sfx);
    src.start(t, Math.random());
    src.stop(t + 0.22);
  }

  /** One buffer out of the pool, at random — a one-shot that reaches for
   *  noise gets some variety for free instead of always popping the same
   *  numbers. */
  private noiseOne(): AudioBuffer {
    return this.noise[(Math.random() * this.noise.length) | 0];
  }

  private loopNoise(): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    const buf = this.noise[this.noiseTurn % this.noise.length];
    src.buffer = buf;
    src.loop = true;
    // A different period per source, so no two ever realign and the sum
    // has no short repeat of its own. Noise is scale-free, so resampling
    // it by a few percent costs nothing audible — every one of these is
    // filtered downstream anyway.
    const rate = 0.93 + (this.noiseTurn % 7) * 0.023 + Math.random() * 0.01;
    src.playbackRate.value = rate;
    // ...and a different starting point, so they do not all begin on the
    // same sample of the same buffer.
    src.start(0, Math.random() * buf.duration);

    // And then a slow drift on top, which is what finally kills it. A
    // fixed rate still gives a source ONE period, so the bed still
    // returns to the same samples at the same lag forever — measured at
    // idle, where noise is most of the mix, the bus still correlated 0.36
    // with itself every 3.8 seconds after the detuning alone. Drifting
    // the rate by half a percent over half a minute smears that lag by
    // tens of milliseconds, and a repeat that never lands in the same
    // place is not a repeat. Half a percent of pitch on filtered noise is
    // inaudible; the periodicity it removes is not.
    const drift = this.ctx.createOscillator();
    drift.type = "sine";
    drift.frequency.value = 0.02 + Math.random() * 0.05;
    const depth = this.ctx.createGain();
    depth.gain.value = rate * 0.006;
    drift.connect(depth).connect(src.playbackRate);
    drift.start();

    this.noiseTurn++;
    return src;
  }

  /**
   * Recorded effects drop in through public/audio/sfx/manifest.json:
   * `{ "bump": { "file": "impact.mp3", "gain": 1 }, ... }` — generated by
   * tools/elevenlabs/generate-sfx.mjs or authored by hand. An entry with
   * `loop: true` named "skid" becomes the looping slide bed; everything
   * else is a one-shot keyed by event name. The shipping default is an
   * empty manifest and the synth voices stand.
   */
  private async loadSfxManifest(): Promise<void> {
    interface Entry { file: string; gain?: number; loop?: boolean }
    let manifest: Record<string, Entry>;
    try {
      const res = await fetch(assetUrl("/audio/sfx/manifest.json"), { cache: "no-cache" });
      if (!res.ok) return;
      const parsed: unknown = await res.json();
      if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") return;
      manifest = parsed as Record<string, Entry>;
    } catch {
      return;
    }
    // The measured level of each file, so a quiet render and a hot one
    // arrive at their place in the mix and not at wherever the model
    // happened to put them. The manifest `gain` stays as the designer's
    // trim on top. A missing file leaves every norm at 1.
    await loadLoudness();
    await Promise.all(
      Object.entries(manifest).map(async ([name, e]) => {
        if (!e?.file) return;
        const norm = gainFor(`sfx/${e.file}`);
        try {
          const data = await (await fetch(assetUrl(`/audio/sfx/${e.file}`))).arrayBuffer();
          const raw = await this.ctx.decodeAudioData(data);
          // Headroom, de-clicked starts and a crossfaded loop seam — see
          // sfxcondition.ts for what the shipped renders measured.
          const loop = name === "skid" && !!e.loop;
          const fixed = conditionSfx(
            Array.from({ length: raw.numberOfChannels }, (_, c) => raw.getChannelData(c)),
            raw.sampleRate,
            loop
          );
          const buf = this.ctx.createBuffer(raw.numberOfChannels, fixed.report.lengthOut, raw.sampleRate);
          fixed.channels.forEach((c, i) => buf.getChannelData(i).set(c));
          if (name === "skid" && e.loop) {
            // The slide bed loops forever at zero gain; update() rides it
            const src = this.ctx.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            this.sampleSkidGain = this.ctx.createGain();
            this.sampleSkidGain.gain.value = 0;
            (this.sampleSkidGain as GainNode & { userData?: unknown }).userData = (e.gain ?? 1) * norm;
            src.connect(this.sampleSkidGain).connect(this.sfx);
            src.start();
            this.sampleSkidSrc = src;
          } else {
            this.samples.set(name, { buf, gain: (e.gain ?? 1) * norm });
          }
        } catch {
          // A missing or undecodable file silently leaves the synth voice
        }
      })
    );
  }

  /** Fire a recorded one-shot; false = caller should use its synth
   *  voice. A few cents of random detune keeps rapid repeats from
   *  machine-gunning the identical waveform. */
  /**
   * Duck the mix under a voice line.
   *
   * The single most useful move in a game mix: when someone talks to
   * the player, the bed steps back so the words are intelligible, and
   * comes back when they stop. The bed drops hard because a listener
   * stops needing engine detail mid-sentence; the one-shot bus barely
   * moves, because an impact you cannot hear because a rival is talking
   * is a bug rather than a mix. setTargetAtTime rather than a ramp, so
   * overlapping lines re-duck smoothly instead of stepping.
   */
  duckForVoice(on: boolean): void {
    const t = this.ctx.currentTime;
    // -8 dB on the bed, -2.5 dB on the one-shots
    this.bed.gain.setTargetAtTime(on ? this.bedLevel * 0.4 : this.bedLevel, t, on ? 0.08 : 0.34);
    this.sfx.gain.setTargetAtTime(on ? this.sfxLevel * 0.75 : this.sfxLevel, t, on ? 0.08 : 0.34);
  }

  /** Balance between the recorded/one-shot layer and the synth bed, for
   *  the settings panel. Both are clamped to something sane. */
  setMixLevels(bed: number, sfx: number): void {
    this.bedLevel = Math.max(0, Math.min(1.5, bed));
    this.sfxLevel = Math.max(0, Math.min(1.5, sfx));
    const t = this.ctx.currentTime;
    this.bed.gain.setTargetAtTime(this.bedLevel, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.sfxLevel, t, 0.05);
  }

  /** Live bus levels, for the mix test. */
  get mix(): { bed: number; sfx: number; master: number } {
    return {
      bed: +this.bed.gain.value.toFixed(4),
      sfx: +this.sfx.gain.value.toFixed(4),
      master: +this.master.gain.value.toFixed(4),
    };
  }

  private playSample(name: string, gain = 1): boolean {
    const s = this.samples.get(name);
    if (!s) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = s.buf;
    src.playbackRate.value = 0.96 + Math.random() * 0.08;
    const g = this.ctx.createGain();
    g.gain.value = s.gain * gain;
    src.connect(g).connect(this.sfx);
    src.start();
    return true;
  }

  /** Per-frame follow of the car state (smoothed inside WebAudio). */
  update(f: SoundFrame): void {
    // A suspended context never prunes automation timelines — scheduling
    // against its frozen clock would grow memory without bound.
    if (this.ctx.state !== "running") return;
    const t = this.ctx.currentTime;
    const revving = t < this.revUntil;
    const rpm = revving ? 0.85 : f.rpmFrac;
    const throttle = revving ? 1 : f.throttle;

    // Rev limiter: when the governor is holding the car at its top
    // speed, the ECU cuts and restores fuel many times a second. That
    // stutter is the sound of a car against its limiter, and it is the
    // only audible difference between "fast" and "as fast as it goes".
    //
    // The phase advances per SECOND, not per frame. It used to be
    // `+= limited * 0.55` on every call to update(), which makes the
    // stutter rate a function of how fast the machine renders: 5.3 Hz at
    // 60 fps, 12.6 Hz at 144. Two players holding the same car against
    // the same limiter heard two different engines, and the faster one
    // heard a buzz rather than a cut. LIMITER_STUTTER is the old 60 fps
    // behaviour pinned to the clock, so it sounds as it always did on the
    // machine it was tuned on and now sounds that way everywhere.
    const limited = Math.min(1, Math.max(0, f.limited ?? 0));
    const dt = this.limiterLast > 0 ? Math.min(0.1, t - this.limiterLast) : 0;
    this.limiterLast = t;
    this.limiterPhase += limited * LIMITER_STUTTER * dt;
    // Depth scales with how hard the car is leaning on the stop, rather
    // than snapping to full at the first frame over it. `limited` used
    // to be binary and only ever meant the top-gear governor, so this
    // was a switch; now that it ramps and fires at every redline, a
    // switch would make the limiter arrive as a click. Fully on it
    // alternates between full and 0.45, which is the bark; brushing it
    // is a flutter you can hear but would not call a cut.
    const stutter = Math.sin(this.limiterPhase) > 0.1 ? 0 : 1;
    const limiterCut = 1 - (1 - LIMITER_CUT_DEPTH) * limited * stutter;

    // The note is the FIRING rate, not the crank rate: a four-stroke
    // fires cylinders/2 times per revolution. At the same rpm a V8
    // therefore sounds an octave above a four — and still reads as the
    // deeper engine on the road, because it gets there at 6,200 rpm
    // while the little four is at 8,400 and because half its energy is
    // sitting on the sub-octave. Both of those fall out of this one
    // line and the mix above it, which is the argument for using the
    // real formula instead of a curve fitted by ear.
    const crankRpm = this.engIdleRpm + (this.engRedlineRpm - this.engIdleRpm) * rpm;
    const freq = (crankRpm / 60) * (this.engCylinders / 2);
    // A voiced bank's middle oscillator is the engine CYCLE, f over the
    // cylinder count; the legacy bank's is its detuned octave. The bank
    // fading out after a swap follows the same pitch until it is gone.
    for (const b of [this.engBank, this.engBankOld]) {
      if (!b) continue;
      b.oscs[0].frequency.setTargetAtTime(freq, t, 0.04);
      // Each bank by ITS OWN cylinder count: a bank fading out after a
      // swap to a different engine was tables for its own engine, and
      // retuned by the new count it played its uneven-firing content at
      // half (or twice) the pitch for the length of the fade.
      b.oscs[1].frequency.setTargetAtTime(b.voice ? freq / b.cyl : freq * 2.02, t, 0.04);
      b.oscs[2].frequency.setTargetAtTime(freq * 0.5, t, 0.04);
    }
    // Opened well up into the presence band. It was 280 + 900 throttle
    // + 700 rpm: under 300 Hz at idle and 1.9 kHz flat out, so the
    // engine — the one sound always playing — carried 0.1-1% of its
    // power above 2.5 kHz and read as heard through a wall. A real
    // engine's intake and valvetrain rasp lives at 2-5 kHz and is most
    // of what makes it sound CLOSE; the throttle and revs still open it,
    // from about 650 Hz at idle to about 3.7 kHz on song.
    this.engFilter.frequency.setTargetAtTime(600 + throttle * 1700 + rpm * 1700, t, 0.06);
    // Idle sits 20% lower than it was (0.05 -> 0.04) so the crash clears
    // the 2x idle-to-crash range the audio test asks for. Crash level and
    // the limiter are unchanged.
    const idle = 0.04;
    this.engGain.gain.setTargetAtTime(
      (idle + throttle * 0.12 + rpm * 0.03) * limiterCut,
      t,
      limited > 0 ? 0.012 : 0.05
    );

    // The fitted system colours all three bands: where each sits, how
    // resonant the middle one is, and how much of each reaches the bed.
    // All three centres ride exPitch together, so a deep system is deep
    // everywhere rather than deep in one band and stock in the others.
    this.exLowFilter.frequency.setTargetAtTime((55 + rpm * 48) * this.exPitch, t, 0.05);
    this.exhaustFilter.frequency.setTargetAtTime((140 + rpm * 260) * this.exPitch, t, 0.05);
    this.exHighFilter.frequency.setTargetAtTime((1500 + rpm * 1800) * this.exPitch, t, 0.05);
    this.exhaustFilter.Q.setTargetAtTime(1.2 * this.exRasp, t, 0.09);

    // Each band answers to a different thing about how the car is being
    // driven, which is what stops the three from being one fader.
    //
    //   low  — LOAD. An engine pulling hard at 2,000 rpm booms; the same
    //          engine free-revving in neutral does not, and that
    //          difference is most of what "it sounds like it's working"
    //          means.
    //   mid  — the old mixture of throttle and revs. Unchanged, so a
    //          stock car still sounds like it did.
    //   high — REVS. The metallic edge only arrives near the top of a
    //          gear, and it arrives whether or not you are still on the
    //          throttle, because it is gas velocity and not fuelling.
    const exLevel = (throttle * 0.05 + rpm * 0.01) * this.exLoud;
    this.exLowGain.gain.setTargetAtTime(
      (throttle * 0.055 + rpm * 0.004) * this.exLoud * this.exLow,
      t,
      0.07
    );
    this.exhaustGain.gain.setTargetAtTime(exLevel * this.exMid, t, 0.06);
    this.exHighGain.gain.setTargetAtTime(
      (rpm * rpm * 0.028 + throttle * 0.006) * this.exLoud * this.exHigh,
      t,
      0.05
    );
    // Lope at half crank order — 700 rpm idle is 5.8 beats a second,
    // which is the burble; 6,000 rpm is 50 Hz, which is the roughness
    // the same engine has at the top of a gear. Depth rides the exhaust
    // level so it cannot modulate a silent bus into audibility.
    if (this.lopeOsc && this.lopeAmt) {
      this.lopeOsc.frequency.setTargetAtTime(Math.max(1, crankRpm / 120), t, 0.08);
      this.lopeAmt.gain.setTargetAtTime(exLevel * this.lopeDepth, t, 0.08);
    }

    // Induction growl: load × revs. Attacks fast and decays slower, so
    // stabbing the throttle barks and lifting off falls away naturally.
    const load = throttle * (0.35 + rpm * 0.65);
    this.inductionFilter.frequency.setTargetAtTime(320 + rpm * 900, t, 0.05);
    this.inductionGain.gain.setTargetAtTime(load * 0.055, t, load > 0.3 ? 0.03 : 0.12);

    // Wind: speed-squared roar, with a slow buffet on top so it breathes
    // instead of sitting as a flat hiss.
    const windAmt = Math.pow(Math.min(f.speedKmh / 330, 1), 2);
    const buffet = 1 + Math.sin(t * 1.7) * 0.12 + Math.sin(t * 0.41) * 0.08;
    // Wind is a broadband rush that brightens with speed, not a hum: it
    // was lowpassed at 300 + 7 x speed, 1 kHz at 100 km/h. Now about
    // 2.5 kHz at 100 and 4.5 kHz at 200 — the hiss that says "fast".
    this.windFilter.frequency.setTargetAtTime(450 + f.speedKmh * 20, t, 0.1);
    this.windGain.gain.setTargetAtTime(windAmt * 0.24 * buffet, t, 0.1);

    // Tire roll on asphalt: the ever-present hiss that says "road".
    //
    // ...and on WET asphalt it is louder and brighter, because the tread
    // is pumping a film of water out from under itself rather than just
    // deforming. Published wet-versus-dry tyre/road noise sits +3 to +6
    // dB at highway speed; +3 dB is the conservative end of that, and
    // 0.41 is what +3 dB is as a gain — a DESIGN VALUE pinned to a
    // stated figure rather than a number chosen by ear. The road stays
    // wet long after the sky clears, so this is the weather effect a
    // player lives with longest.
    const wet = Math.min(Math.max(f.wet ?? 0, 0), 1);
    const roll = Math.min(f.speedKmh / 190, 1);
    this.rollFilter.frequency.setTargetAtTime((420 + f.speedKmh * 3.4) * (1 + wet * 0.25), t, 0.08);
    this.rollGain.gain.setTargetAtTime(Math.pow(roll, 1.4) * 0.1 * (1 + wet * 0.41), t, 0.08);

    // Kerb strip: buzz frequency tracks how fast the ribs go past
    const rumble = Math.min(Math.max(f.rumble ?? 0, 0), 1);
    this.rumbleLfo.frequency.setTargetAtTime(14 + f.speedKmh * 0.55, t, 0.05);
    this.rumbleGain.gain.setTargetAtTime(rumble * Math.min(1, f.speedKmh / 40) * 0.22, t, 0.04);

    // --- The world: surf to seaward, city hum inland
    if (f.coast !== undefined) {
      this.ensureAmbience();
      const coast = Math.min(Math.max(f.coast, 0), 1);
      // The car's own noise masks the environment at speed, so duck it
      const duck = 1 - Math.min(0.75, f.speedKmh / 240);
      // Left at 0.5. The surf IS the largest single gain in this file,
      // and it was briefly cut to 0.16 on the theory that it was
      // flattening the mix — but the output says otherwise: idle 0.048
      // RMS against 0.154 flat out is a threefold swing, so the car
      // overtakes the sea perfectly well already. The theory was built
      // on a measurement of the music with the master muted. A number
      // this audible does not get changed on an argument.
      // ...and under the deck the outside stops arriving. Concrete on
      // three sides is the same masking argument as speed, so it is a
      // term in the SAME duck rather than a second one of its own: the
      // surf and the city hum are the two things in this mix that come
      // from outside the tunnel, and 5.4 m of reinforced concrete is
      // more of a wall between you and them than 240 km/h of wind.
      const enclosed = Math.min(Math.max(f.enclosure ?? 0, 0), 1);
      const outside = duck * (1 - enclosed * 0.85);
      this.seaGain!.gain.setTargetAtTime(coast * 0.5 * outside, t, 0.6);
      this.cityGain!.gain.setTargetAtTime((1 - coast) * 0.22 * outside, t, 0.6);
      if (f.seaX !== undefined && f.seaZ !== undefined) {
        this.setPannerPos("sea", f.seaX, 0, f.seaZ);
      }

      // Rain on the car. Driven by `rain` — what is falling — and never
      // by `wet`, which is what is already on the road: a soaked road
      // under a clear sky is silent overhead and loud under the tyres,
      // and that is the whole reason the two are separate fields.
      //
      // The level is measured, not picked. 0.048 RMS is what this file's
      // own comment above records the mix sitting at with the sea at
      // idle, and rain hard enough to flood a road and surf fifty-five
      // metres away are about equally loud — so a downpour is set to
      // arrive at the same place the sea already does, and the constant
      // falls out of a measurement this repo had already taken.
      //
      // It ducks with speed like everything else in the near field, but
      // less: at 300 km/h your own wind buries the sea, and rain is
      // still hitting the glass a foot from your ear.
      const rain = Math.min(Math.max(f.rain ?? 0, 0), 1);
      this.rainGain!.gain.setTargetAtTime(
        rain * 0.5 * (1 - Math.min(0.4, f.speedKmh / 600)), t, 0.4);
      // Faster water is brighter: a drizzle taps, a downpour hisses.
      this.rainFilter!.frequency.setTargetAtTime(1500 + rain * 1400, t, 0.4);

      // The underpass. The send is what puts the car in the room, and it
      // opens over the ramp rather than at the portal — see the
      // engine's enclosure(), which is where that shape is decided.
      this.roomSend!.gain.setTargetAtTime(enclosed * 0.42, t, 0.15);
    }

    // --- Every other car on the road, in space
    //
    // The rival used to be the only one. Forty-six machines went past in
    // silence, which is the moment a world stops being a place: you can
    // draw a saloon in the next lane at a hundred and eighty and the ear
    // will not believe it is there.
    //
    // The rival keeps the louder voice — a chase is a chase because you
    // can hear it coming — and traffic gets the pool, nearest first,
    // through exactly the same synthesis. Slots not filled this frame
    // fade out rather than cut, so a car dropping out of range leaves
    // the way it arrived.
    if (f.rival || (f.others && f.others.length)) this.ensureRival();
    if (this.rivalVoice) {
      const r = f.rival;
      this.driveVoice(this.rivalVoice, r ?? null, r?.speedKmh ?? 0, r?.throttle ?? 0, 0.2, t);
    }
    for (let i = 0; i < this.trafficVoices.length; i++) {
      const o = f.others?.[i];
      // Traffic is not racing you, so it sits under the rival: a fixed
      // load rather than a throttle, and half the level. The panner's
      // own distance rolloff does the rest.
      this.driveVoice(this.trafficVoices[i], o ?? null, o?.speedKmh ?? 0, 0.35, 0.085, t);
    }

    // --- Listener: the ears ride the camera, not the car
    if (f.listener) {
      const l = this.ctx.listener;
      const L = f.listener;
      if (l.positionX) {
        l.positionX.setTargetAtTime(L.x, t, 0.02);
        l.positionY.setTargetAtTime(L.y, t, 0.02);
        l.positionZ.setTargetAtTime(L.z, t, 0.02);
        l.forwardX.setTargetAtTime(L.fx, t, 0.02);
        l.forwardY.setTargetAtTime(L.fy, t, 0.02);
        l.forwardZ.setTargetAtTime(L.fz, t, 0.02);
        l.upX.setTargetAtTime(L.ux, t, 0.02);
        l.upY.setTargetAtTime(L.uy, t, 0.02);
        l.upZ.setTargetAtTime(L.uz, t, 0.02);
      } else {
        const legacy = l as unknown as {
          setPosition(x: number, y: number, z: number): void;
          setOrientation(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void;
        };
        legacy.setPosition(L.x, L.y, L.z);
        legacy.setOrientation(L.fx, L.fy, L.fz, L.ux, L.uy, L.uz);
      }
    }

    // Tire slide: a hard drift squeals higher and warbles faster than a
    // little scrub, so the ear can tell how far out the back end is.
    const skid = Math.min(f.skid, 1);
    const yaw = Math.min(Math.abs(f.driftYaw ?? 0) / 0.6, 1);
    // A SPIN PULLS THE VOICE DOWN AND OPENS IT OUT.
    //
    // Everything below is written for a drift, where the squeal rises
    // with the angle — 900 Hz at the limit of grip up to 1600 at full
    // slip. Follow that curve into a spin and the car sings its highest
    // note at the exact moment it has stopped being driven, which is
    // backwards: a tyre dragged sideways across its whole tread is a
    // broad, low roar, not a note. So a spin bends the fundamental back
    // DOWN below where a scrub starts, and the roar layer under it
    // comes up to meet it.
    const spin = Math.min(Math.max(f.spin ?? 0, 0), 1);
    const fund = (900 + yaw * 700) * (1 - spin * 0.62);
    this.skidFilter.frequency.setTargetAtTime(fund, t, 0.08);
    // The overtone tracks the fundamental at a fixed ratio, so the two
    // peaks move together and stay one voice rather than two.
    this.skidHarm.frequency.setTargetAtTime(fund * 1.5, t, 0.08);
    this.skidWarble.frequency.setTargetAtTime(7 + yaw * 9, t, 0.1);
    this.skidWarble2.frequency.setTargetAtTime(13.7 + yaw * 6, t, 0.1);
    // The slide is this game's signature sound — a big drift should sing
    // over the engine, not hide under it. When a recorded skid bed is
    // loaded it carries the slide and the synth squeal ducks to a
    // supporting layer; otherwise the synth sings alone as before.
    const synthShare = this.sampleSkidGain ? 0.35 : 1;
    // What the road lets the tyre do.
    //
    // The squeal in this file is a stick-slip oscillator, and there is no
    // stick-slip through a film of water — a wet slide hisses where a dry
    // one sings. The amount of that is not a new constant: stick-slip
    // amplitude follows the friction the tyre can actually develop, and
    // this game already owns that number as one exported pure function,
    // which the physics is applying to the same tyre on the same frame.
    // Read it rather than restating it, and the day wetGripLoss moves,
    // the ear and the grip move together.
    const grip = wetGripMult(wet); // 1 dry, 0.65 under standing water
    // Four tyres instead of two, so a spin is louder than the drift it
    // came out of even as its pitch falls.
    const tyreSqueal = skid * (0.25 + yaw * 0.24) * (1 + spin * 0.5) * synthShare * grip;
    this.skidGain.gain.setTargetAtTime(tyreSqueal, t, 0.05);
    // Roughness climbs with the slide: a gentle scrub barely buzzes, a
    // full slide tears. The modulation adds to the carrier's own gain, so
    // its depth has to be a FRACTION of that carrier — a fixed depth
    // against a ducked carrier swings past zero and gates the squeal on
    // and off, which is a machine gun rather than a tyre.
    // Rougher in a spin, and slower with it: the tread is juddering
    // across the road rather than singing along it.
    this.skidRough.frequency.setTargetAtTime((34 + yaw * 30) * (1 - spin * 0.45), t, 0.12);
    // Roughness goes hardest: the buzz IS the stick-slip, so it is the
    // first thing water takes away. Squared, so a road that has lost a
    // third of its grip has lost more than a third of its buzz.
    this.skidRoughAmt.gain.setTargetAtTime(
      tyreSqueal * (0.3 + yaw * 0.35 + spin * 0.4) * grip, t, 0.06);
    // The overtone only really appears once the tyre is properly over,
    // which is what makes a big drift sound different in kind from a
    // scrub rather than merely louder.
    // The overtone is the drift's own singing quality, so it goes away
    // as the slide stops being a drift.
    // The fifth is the first thing water kills.
    this.skidHarmGain.gain.setTargetAtTime(
      skid * yaw * 0.085 * (1 - spin * 0.8) * synthShare * grip, t, 0.06);
    // And the broadband scrub — the roar — comes up in its place: on a
    // wet road, and in a spin, for the same reason. A slide that has
    // stopped singing has not gone quiet; it has become a hiss. The two
    // terms are written the same way because they are the same trade.
    this.scrubGain.gain.setTargetAtTime(
      skid * (0.1 + spin * 0.26 + wet * 0.2) * synthShare, t, 0.05);
    if (this.sampleSkidGain) {
      const bedGain = ((this.sampleSkidGain as GainNode & { userData?: number }).userData ?? 1);
      // The recorded bed takes the wet law too, and this is the part
      // that decides whether any of it reaches a player: with a manifest
      // installed the synth is ducked to a third of the mix, so a wet
      // law applied only to the synth would be two thirds undone on
      // every build that ships audio — which is every build.
      this.sampleSkidGain.gain.setTargetAtTime(
        skid * (0.28 + yaw * 0.22) * (1 + spin * 0.5) * bedGain * grip, t, 0.05);
      // And the RECORDING follows the spin too.
      //
      // Everything above bends the synth voice down when the car gets
      // away — lower fundamental, no singing overtone, more roar. With a
      // recorded bed installed the synth is ducked to a third of the
      // mix, so leaving the bed at its drift pitch would have most of
      // the sound carry on squealing exactly as before and quietly undo
      // the spin. The bed is a slide recorded at one speed; playing it
      // slower is what a tyre dragged across its tread rather than along
      // it actually sounds like.
      // ...and its pitch follows the water as well as the spin. The bed
      // is a squeal recorded on a dry road; a wet slide is the same
      // rubber at a lower frequency because the film is carrying part of
      // the load. Both terms pull the same way, so they multiply.
      if (this.sampleSkidSrc) {
        this.sampleSkidSrc.playbackRate.setTargetAtTime(
          (1 - spin * 0.3) * (1 - wet * 0.12), t, 0.09);
      }
    }

    // Brakes: rumble needs pressure and rotation; the squeal only sings
    // above a threshold, which keeps gentle braking silent.
    const brake = Math.min(Math.max(f.brake ?? 0, 0), 1);
    const rolling = Math.min(f.speedKmh / 60, 1);
    this.brakeRumbleFilter.frequency.setTargetAtTime(180 + f.speedKmh * 1.6, t, 0.08);
    this.brakeRumbleGain.gain.setTargetAtTime(brake * rolling * 0.22, t, 0.05);
    const squeal = Math.max(0, brake - 0.35) / 0.65;
    this.brakeSquealFilter.frequency.setTargetAtTime(1900 + rolling * 1400, t, 0.09);
    this.brakeSquealGain.gain.setTargetAtTime(squeal * rolling * 0.19, t, 0.06);

    // ABS buzz: only while the system is actually modulating, and only
    // above walking pace (below that the pump has nothing to do).
    const absOn = f.brakeAbs && f.speedKmh > 12 ? 1 : 0;
    const absLevel = absOn * Math.min(1, f.speedKmh / 80) * 0.16;
    this.absDepth.gain.setTargetAtTime(absLevel, t, 0.03);
    this.absAmp.gain.setTargetAtTime(absLevel, t, 0.03);

    // Two cues, rate-limited so they cannot machine-gun:
    //   LOCK-UP CHIRP  the instant the fronts start to lock at speed, a short
    //                  high chirp as the rubber lets go;
    //   RELEASE        letting off a hard stop: the pads clunk back and the
    //                  line hisses for a moment.
    const lock = Math.min(Math.max(f.brakeLock ?? 0, 0), 1);
    if (t > this.nextBrakeCueAt) {
      if (lock > 0.55 && this.prevLock <= 0.55 && f.speedKmh > 50) {
        this.nextBrakeCueAt = t + 0.6;
        this.oneShotNoise("bandpass", 2900, 0.2, 0.28, 10);
        this.oneShotNoise("bandpass", 1500, 0.1, 0.4, 6);
      } else if (this.prevBrake > 0.6 && brake < 0.12 && f.speedKmh > 35) {
        this.nextBrakeCueAt = t + 0.5;
        this.oneShotNoise("lowpass", 150, 0.22, 0.12, 1);
        this.oneShotNoise("highpass", 5200, 0.05, 0.3, 0.7);
      }
    }
    this.prevBrake = brake;
    this.prevLock = lock;

    // Overrun burble: lifting off at revs pops the exhaust — the JDM
    // signature. Rate-limited so it crackles rather than machine-guns.
    if (
      (f.liftRate ?? 0) > BURBLE_LIFT_RATE &&
      rpm > 0.55 &&
      f.speedKmh > 40 &&
      t > this.nextBurbleAt
    ) {
      this.nextBurbleAt = t + 0.5;
      this.burble();
    }

    // Forced-induction voice: turbo whistle rises with boost pressure,
    // supercharger whine tracks RPM
    if (this.whineOsc && this.whineGain) {
      if (this.whineMode === "turbo") {
        const boost = f.boost ?? 0;
        this.whineOsc.frequency.setTargetAtTime(1200 + boost * 2600, t, 0.06);
        this.whineGain.gain.setTargetAtTime(boost * 0.035, t, 0.06);
      } else if (this.whineMode === "super") {
        this.whineOsc.frequency.setTargetAtTime(700 + rpm * 2400, t, 0.05);
        this.whineGain.gain.setTargetAtTime(throttle * 0.03 + rpm * 0.01, t, 0.05);
      }
    }

    // Upshift blow-off
    if (f.gear > this.lastGear && this.lastGear > 0 && f.throttle > 0.5) {
      if (this.whineMode === "turbo" && (f.boost ?? 0) > 0.4) this.blowOff();
      else this.shiftHiss();
    }
    this.lastGear = f.gear;
  }

  /** Ignition rev flourish when the race starts. */
  revStart(): void {
    this.revUntil = this.ctx.currentTime + 0.9;
  }

  /** Decel pops: three or four irregular cracks over half a second. */
  private burble(): void {
    const t0 = this.ctx.currentTime;
    const pops = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < pops; i++) {
      const t = t0 + i * (0.055 + Math.random() * 0.07);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseOne();
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 220 + Math.random() * 260;
      filter.Q.value = 2.4;
      const g = this.ctx.createGain();
      const level = 0.1 + Math.random() * 0.08;
      g.gain.setValueAtTime(level, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(filter).connect(g).connect(this.sfx);
      src.start(t, Math.random() * (src.buffer.duration - 0.2));
      src.stop(t + 0.12);
    }
  }

  private oneShotNoise(
    type: BiquadFilterType,
    freq: number,
    gain: number,
    duration: number,
    q = 1
  ): void {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseOne();
    src.loop = false;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(filter).connect(g).connect(this.sfx);
    src.start(t, Math.random());
    src.stop(t + duration + 0.05);
  }

  /** Crash thump: pitch-dropping sine + debris noise. */
  /**
   * A hit. `intensity` runs from about 0.5 for a kerb to 1.5 for a
   * full-lock arrival at a barrier.
   *
   * An impact is three things happening in order, and this used to be
   * one of them: a falling sine with a noise burst under it, which is a
   * thump. A thump is right for a kerb and wrong for the thing the
   * crash solver actually models — a car meeting a concrete barrier
   * hard enough to be spun 136 degrees in 1.18 seconds. That arrived
   * sounding like a dropped box.
   *
   * So it is built the way the event is:
   *
   *   CRACK   the first few milliseconds, when the bumper skin gives.
   *           High, bright, and over almost before it starts. This is
   *           what makes a hit sound sudden rather than soft, and it is
   *           the layer that was missing.
   *   BOOM    the shell itself, a falling sine — what was already here.
   *           It carries the weight and the severity.
   *   TAIL    the debris and the panel ring afterwards, a filtered
   *           rattle that decays over a quarter of a second. Only on
   *           real hits: a kerb strike has nothing to shed.
   *
   * Only the crack and the boom fire below half intensity, so a scuff
   * against a kerb is still a scuff.
   */
  bump(intensity = 1): void {
    const t = this.ctx.currentTime;
    const hard = Math.min(Math.max((intensity - 0.5) / 1.0, 0), 1);

    // A RECORDING CANNOT SCALE, SO THE SYNTH STAYS FOR THE PART THAT DOES.
    //
    // With impact.mp3 installed this used to return here and the three
    // layers below never played — installing the audio would have
    // quietly deleted the severity in a crash. One recording is one
    // hit: gain makes it louder, not bigger, and a kerb strike and a
    // full-lock arrival at a barrier are not the same event at two
    // volumes.
    //
    // So the sample carries the body of it, and the synth keeps the two
    // layers that answer to how hard it was — the crack at the front
    // and the debris tail behind. On a hard hit both are added over the
    // recording; on a graze the sample plays alone, which is what a
    // graze is.
    const sampled = this.playSample("bump", intensity);
    if (sampled && hard <= 0.05) return;

    // CRACK — 6 ms of bright noise. Short enough to read as an edge
    // rather than as a hiss.
    this.oneShotNoise("highpass", 2400, 0.16 + 0.3 * hard, 0.006 + 0.02 * hard);

    // BOOM — the shell. Starts higher and falls further on a hard hit:
    // a big impact excites the whole body, and a body is a bigger, more
    // slowly falling voice than a bumper corner. Skipped when a
    // recording is providing the body already, or the two stack into a
    // hit twice as heavy as either.
    if (!sampled) {
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140 + 60 * hard, t);
    osc.frequency.exponentialRampToValueAtTime(38 - 12 * hard, t + 0.18 + 0.1 * hard);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.55 * intensity, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22 + 0.12 * hard);
    osc.connect(g).connect(this.sfx);
    osc.start(t);
    osc.stop(t + 0.36);
    this.oneShotNoise("lowpass", 700, 0.32 * intensity, 0.16);
    }

    // TAIL — trim and glass letting go, and the panel still ringing.
    // Nothing at all under half intensity.
    if (hard > 0.05) {
      this.oneShotNoise("bandpass", 1500, 0.05 + 0.12 * hard, 0.12 + 0.2 * hard, 2.5);
      const ring = this.ctx.createOscillator();
      ring.type = "triangle";
      ring.frequency.setValueAtTime(320 + 120 * hard, t + 0.01);
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.0001, t + 0.01);
      rg.gain.exponentialRampToValueAtTime(0.06 * hard, t + 0.03);
      rg.gain.exponentialRampToValueAtTime(0.0005, t + 0.28 + 0.2 * hard);
      ring.connect(rg).connect(this.sfx);
      ring.start(t + 0.01);
      ring.stop(t + 0.55);
    }
  }

  /** Guardrail scrape. `severity` is how hard the car went in: a graze
   *  is a short hiss, a full-lock arrival is a long tearing screech. */
  scrape(severity = 1): void {
    const sev = Math.min(Math.max(severity, 0), 1);
    // The same trap bump() had, and the audio suite caught it the moment
    // scrape.mp3 was installed: with a recording in front of the synth
    // this returned early, so a graze and a full-lock arrival became one
    // sound at two gains — "graze uses 1 noise voice, full hit 1", and
    // the check that a crash must not sound like a graze failed.
    //
    // What a recording cannot carry is LENGTH. The two grinding layers
    // below run 0.18 to 0.48 seconds with the severity; a sample is
    // however long it is. So the sample plays the grind, and the layer
    // that only exists on a real hit — the shell ringing behind the
    // paint coming off — is kept on top of it.
    const sampled = this.playSample("scrape", 0.55 + sev * 0.7);
    if (!sampled) {
      this.oneShotNoise("highpass", 2600, 0.12 + sev * 0.16, 0.18 + sev * 0.3);
      this.oneShotNoise("bandpass", 3000 + sev * 900, 0.06 + sev * 0.09, 0.15 + sev * 0.25, 8);
    }
    // A hard hit rings the shell as well as grinding the paint.
    if (sev > 0.45) this.oneShotNoise("lowpass", 420, 0.18 * sev, 0.22);
  }

  private shiftHiss(): void {
    if (this.playSample("shift")) return;
    this.oneShotNoise("highpass", 4200, 0.12, 0.16);
  }

  /** Headlight flash click. */
  flashClick(): void {
    if (this.playSample("flash")) return;
    this.oneShotNoise("bandpass", 2200, 0.15, 0.05, 4);
  }

  /**
   * A run of notes — every sting, pip and fanfare in the game.
   *
   * Each note now carries three bell partials over its fundamental, at
   * 2x, 4x and 8x, quieter and decaying faster. The notes alone are triangle
   * waves, whose harmonics fall away at 12 dB an octave: the win sting
   * measured 91% of its power in 250-800 Hz and nothing above 2.5 kHz,
   * exactly the band the engine and the tyres already fill, so a reward
   * landed as a murmur under the car. The partials put the note's
   * identity up where nothing else in the mix is, which is what lets a
   * short, quiet sound be heard over a loud one — without making it any
   * louder. They ring shorter than the note, so it still decays into the
   * warm tone it always had.
   */
  private sting(notes: number[], step: number, type: OscillatorType = "triangle", level = 0.12): void {
    const t0 = this.ctx.currentTime;
    // Octaves, not the 2x/3x series: from a 262 Hz note a 3x partial
    // is still 786 Hz, inside the band this is trying to get out of. The
    // octave series stays consonant with the note at any pitch and puts
    // its top partial at 2-5 kHz across every sting in the game.
    const partials: Array<[number, number, number]> = [
      // ratio, level against the note, decay against the note
      [1, 1, 1],
      [2, 0.3, 0.6],
      [4, 0.16, 0.4],
      [8, 0.08, 0.25],
    ];
    notes.forEach((freq, i) => {
      const t = t0 + i * step;
      for (const [ratio, lv, decay] of partials) {
        const osc = this.ctx.createOscillator();
        osc.type = ratio === 1 ? type : "sine";
        osc.frequency.value = freq * ratio;
        const g = this.ctx.createGain();
        const end = t + step * 2.2 * decay;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(level * lv, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, end);
        osc.connect(g).connect(this.sfx);
        osc.start(t);
        osc.stop(end + step * 0.2);
      }
    });
  }

  /** A slide reversed into another one. The pip climbs with the chain,
   *  so the multiplier is something you hear while your eyes are on the
   *  road rather than a number you have to look away to read. */
  driftLink(chain: number): void {
    const step = Math.max(0, Math.min(4, chain - 1));
    const root = 523 * Math.pow(2, step / 12); // a semitone per link
    this.sting([root, root * 1.5], 0.055, "triangle", 0.055);
  }

  /**
   * Somebody said something.
   *
   * The quick chat arrives in a feed at the corner of the screen while
   * the player is at speed with their eyes on the road, which is exactly
   * the part of the screen nobody is looking at. A message nobody
   * notices is a message that was not sent.
   *
   * Two pips, a fifth apart, very quiet — 0.04 against battleSting's
   * 0.07 and driftLink's 0.055. It is the smallest sound in the game on
   * purpose: it competes with an engine at full noise and it must not
   * win, because nothing about it is urgent. It only has to be enough
   * that the eye goes and looks.
   */
  chatBlip(): void {
    this.sting([784, 1175], 0.05, "triangle", 0.04);
  }

  battleSting(): void {
    this.sting([220, 262, 330, 440], 0.09, "sawtooth", 0.07);
    this.oneShotNoise("highpass", 1800, 0.1, 0.5);
  }

  winSting(): void {
    this.sting([262, 330, 392, 523], 0.11);
  }

  loseSting(): void {
    this.sting([196, 156, 131], 0.22);
  }

  championFanfare(): void {
    this.sting([262, 330, 392, 523, 659, 784], 0.13, "triangle", 0.14);
  }

  /**
   * The horn a car of this size ships with. Bigger car, lower note: a
   * 3.95 m hatch lands at 500/600 Hz, the 4.7 m sedan on the canonical
   * 420/504, a 5.35 m pickup at 369/443. Five semitones end to end —
   * enough to hear which car is leaning on you, not enough to leave the
   * band the formants in hornOn() were tuned for.
   */
  setHorn(lengthM: number): void {
    const L = Math.min(5.35, Math.max(3.95, lengthM || 4.7));
    this.hornBase = 420 * (4.7 / L);
  }

  /**
   * The horn.
   *
   * This was two square waves a major-third-ish apart into one gain: a
   * beep. A car horn is two electric trumpets — a diaphragm driven by a
   * contact breaker behind a flared throat — tuned a MINOR third apart,
   * and everything that makes it read as a car rather than a beep is in
   * what the trumpet and the car do to that tone. So it is built the way
   * the part is, in the layers bump() uses:
   *
   *   TRUMPETS  two voices at a true 6:5. Each is a sawtooth (the even
   *             harmonics a square cannot make, and the body of the note)
   *             under a square detuned a few cents (the bite); the four
   *             sum into the engine's soft clip, so the peaks fold into
   *             harmonics instead of stacking.
   *   FLARE     a highpass that tracks the low trumpet so a low horn keeps
   *             its root; three formants — 900 Hz for the cabin and the
   *             throat (this one follows the car), ~2 kHz for the cut (the
   *             hole in the engine's spectrum a horn lives in), 3.6 kHz for
   *             the diaphragm's brightness; and a 6.5 kHz lowpass to take
   *             the fizz off the top.
   *   SPIN-UP   the diaphragm reaches pitch after the current does: every
   *             trumpet starts a little flat and rides up over the attack,
   *             and on release coasts a little flat again as it slows.
   *   BEAT      a slow wobble on the high trumpet only. Two horns on one
   *             relay never draw equal current, and the wow is what says
   *             "mechanical".
   *   CONTACT   the relay: a few milliseconds of click under the attack.
   *
   * Every press is a little different — pitch, attack, the cut and the
   * click — for the reason playSample() nudges playbackRate: two honks
   * in a row must not be bit-identical.
   *
   * Level is held near what it was. The layered voice is far denser than
   * two bare squares, so the envelope sits under the old 0.12; "full"
   * comes from the harmonics and the body, not from gain.
   */
  hornOn(): void {
    if (this.hornGain) return;
    const t = this.ctx.currentTime;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const lenScale = 420 / this.hornBase;

    const low = this.hornBase * rnd(0.97, 1.03);
    const high = low * 1.2;
    const atk = rnd(0.018, 0.03);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.1, t + atk);
    env.gain.exponentialRampToValueAtTime(0.088, t + 0.085);
    env.connect(this.sfx);
    this.hornGain = env;

    // FLARE — wired from the output back: lowpass, formants, highpass, clip.
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 6500;
    lp.Q.value = 0.7;
    lp.connect(env);
    let tail: AudioNode = lp;
    const formants: Array<[number, number, number]> = [
      [3600, 3, 5],
      [rnd(1850, 2150), 2.4, 9],
      [900 * lenScale, 1.2, 6],
    ];
    for (const [hz, q, db] of formants) {
      const f = this.ctx.createBiquadFilter();
      f.type = "peaking";
      f.frequency.value = hz;
      f.Q.value = q;
      f.gain.value = db;
      f.connect(tail);
      tail = f;
      this.hornNodes.push(f);
    }
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = low * 0.62;
    hp.Q.value = 0.7;
    hp.connect(tail);
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = softClipCurve() as Float32Array<ArrayBuffer>;
    shaper.connect(hp);
    this.hornNodes.push(lp, hp, shaper);

    // TRUMPETS — frequency, square detune in cents, saw gain, square gain.
    const voices: Array<[number, number, number, number]> = [
      [low, -4, 0.5, 0.22],
      [high, 6, 0.42, 0.18],
    ];
    voices.forEach(([f, det, sawG, sqG], i) => {
      const vg = this.ctx.createGain();
      vg.gain.value = 1;
      vg.connect(shaper);
      this.hornNodes.push(vg);
      const parts: Array<[OscillatorType, number, number]> = [
        ["sawtooth", sawG, 0],
        ["square", sqG, det],
      ];
      for (const [type, g, d] of parts) {
        const o = this.ctx.createOscillator();
        o.type = type;
        o.detune.value = d;
        // SPIN-UP
        o.frequency.setValueAtTime(f * rnd(0.93, 0.955), t);
        o.frequency.exponentialRampToValueAtTime(f, t + atk + 0.02);
        const og = this.ctx.createGain();
        og.gain.value = g;
        o.connect(og).connect(vg);
        o.start(t);
        this.hornOscs.push(o);
        this.hornNodes.push(og);
      }
      // BEAT
      if (i === 1) {
        const lfo = this.ctx.createOscillator();
        lfo.type = "sine";
        lfo.frequency.value = rnd(4.2, 6.4);
        const amt = this.ctx.createGain();
        amt.gain.value = 0.07;
        lfo.connect(amt).connect(vg.gain);
        lfo.start(t);
        this.hornOscs.push(lfo);
        this.hornNodes.push(amt);
      }
    });

    // CONTACT
    this.oneShotNoise("bandpass", 1800, rnd(0.06, 0.1), 0.012, 3);
  }

  hornOff(): void {
    const env = this.hornGain;
    if (!env) return;
    const t = this.ctx.currentTime;
    const oscs = this.hornOscs;
    const nodes = this.hornNodes;
    // Cleared now, not when the release ends, so a press during the
    // release builds a fresh chain while this one dies on its own clock.
    this.hornOscs = [];
    this.hornNodes = [];
    this.hornGain = null;

    // SPIN-DOWN: current cut, the diaphragm coasts flat as it slows. The
    // beat LFO is the one oscillator under 20 Hz, and it stays put.
    for (const o of oscs) {
      if (o.frequency.value < 20) continue;
      o.frequency.cancelScheduledValues(t);
      o.frequency.setValueAtTime(o.frequency.value, t);
      o.frequency.exponentialRampToValueAtTime(o.frequency.value * 0.965, t + 0.07);
    }
    env.gain.cancelScheduledValues(t);
    env.gain.setValueAtTime(env.gain.value, t);
    env.gain.setTargetAtTime(0.0001, t, 0.02);
    // Stopped on the audio clock, not a setTimeout: a throttled background
    // tab fires a timer seconds late and leaves the horn sounding until it
    // does. Everything comes off the graph once the last oscillator ends.
    for (const o of oscs) o.stop(t + 0.16);
    oscs[0].onended = () => {
      for (const o of oscs) o.disconnect();
      for (const n of nodes) n.disconnect();
      env.disconnect();
    };
  }

  /** What the master gain is heading for. Read this rather than the live
   *  node: for a few milliseconds after a mute or a pause the node is
   *  mid-ramp and reads something in between. */
  get masterTarget(): number {
    return this.muted || this.paused ? 0 : MASTER_GAIN;
  }

  // Muted and paused are independent flags; silence wins whenever either
  // is set.
  //
  // This used to assign master.gain.value directly, which cuts the whole
  // mix — half of full scale, mid-waveform — to zero between one sample
  // and the next. That is a click on the master bus every time anyone
  // pauses, and it is the one fault class the glitch tool says outright
  // it cannot see, because it happens while the mix is loud. Twelve
  // milliseconds is still instant to a listener and has no edge in it.
  //
  // The direct set stays as the fallback for a context that is not
  // rendering: nothing scheduled runs while it is suspended, so a ramp
  // would leave the mute untaken.
  private applyMaster(): void {
    const target = this.masterTarget;
    if (this.ctx.state === "running") {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.012);
    } else {
      this.master.gain.value = target;
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyMaster();
    return this.muted;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyMaster();
  }

  /** For headless verification. */
  debugState(): {
    ctx: string;
    engineFreq: number;
    masterGain: number;
    muted: boolean;
    paused: boolean;
    exhaust: {
      lowHz: number;
      midHz: number;
      highHz: number;
      low: number;
      mid: number;
      high: number;
    };
    /** The world layers, so a test can prove the ear is being told about
     *  it rather than infer it from a screenshot. */
    world: {
      rain: number;
      rainHz: number;
      room: number;
      sea: number;
      city: number;
      roll: number;
      rollHz: number;
    };
  } {
    return {
      ctx: this.ctx.state,
      engineFreq: this.engOscs[0].frequency.value,
      masterGain: this.master.gain.value,
      muted: this.muted,
      paused: this.paused,
      exhaust: {
        lowHz: this.exLowFilter.frequency.value,
        midHz: this.exhaustFilter.frequency.value,
        highHz: this.exHighFilter.frequency.value,
        low: this.exLowGain.gain.value,
        mid: this.exhaustGain.gain.value,
        high: this.exHighGain.gain.value,
      },
      world: {
        rain: this.rainGain?.gain.value ?? 0,
        rainHz: this.rainFilter?.frequency.value ?? 0,
        room: this.roomSend?.gain.value ?? 0,
        sea: this.seaGain?.gain.value ?? 0,
        city: this.cityGain?.gain.value ?? 0,
        roll: this.rollGain.gain.value,
        rollHz: this.rollFilter.frequency.value,
      },
    };
  }

  dispose(): void {
    this.hornOff();
    this.ctx.close().catch(() => {});
  }
}
