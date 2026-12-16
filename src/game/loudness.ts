// How loud each shipped sound is, and the gain that brings it to its place.
//
// The music, the effects and the rival voice lines were rendered with no
// common level. Measured (tools/audio/loudness.mjs, EBU R128):
//
//   music    -12.9 and -11.7 LUFS, true peaks at +0.2 and -0.2 dBFS
//   effects  -30.7 to -6.4 LUFS; five of six over 0 dBFS
//   voices   -28.4 to -12.8 LUFS, a 15 LU spread across 27 lines
//
// Everything is decoded to float by the time it reaches the mix, so a
// gain is free and re-encoding the MP3s would only add a lossy
// generation. This turns the measurements in public/audio/loudness.json
// into one gain per file and leaves the files alone.
//
// The targets say where each kind of sound sits relative to the others
// ("engine leads"): the engine is the thing the player steers by, so the
// music is a bed under it, the effects are accents on it and a voice line
// is the one thing that leads while it plays — the mix ducks the bed for
// it. They are LUFS of the FILE, not of the mix: the engine is
// synthesised, never a file, so the master bus still decides how they sum.
//
// Pure on purpose (no WebAudio), so tests/loudness.mjs can check the law
// without a browser.

import { assetUrl } from "./cdn";

export type LoudClass = "music" | "sfx" | "bed" | "voice";

/** Integrated loudness each class is brought to, LUFS. */
export const TARGETS: Record<LoudClass, number> = {
  music: -18,
  sfx: -20,
  // The slide bed loops under everything and is ridden by the engine's
  // own update(); it sits lower than a one-shot.
  bed: -22,
  voice: -16,
};

/** No boost may take a file's true peak above this, dBFS. */
export const TP_CEILING = -1;
/** A file is never turned down by more than 12 dB or up by more than 12 dB. */
export const MIN_GAIN = 0.25;
export const MAX_GAIN = 4;

export interface LoudEntry {
  /** Integrated loudness in LUFS; null for a silent file. */
  lufs: number | null;
  /** True peak in dBFS; null for a silent file. */
  tp: number | null;
}

/**
 * Which class a shipped file belongs to, from its path under public/.
 * The skid loop is the one effect that is a bed rather than a one-shot.
 */
export function classOf(key: string): LoudClass | null {
  if (key.startsWith("music/")) return "music";
  if (key.startsWith("voices/")) return "voice";
  if (key.startsWith("sfx/")) return /loop/.test(key) ? "bed" : "sfx";
  return null;
}

/**
 * The gain that brings `entry` to its class's target.
 *
 * Boosts stop at the true-peak ceiling: a file that is already at the
 * ceiling gets no boost however quiet it measures, and a quiet one with
 * headroom gets only as much as the headroom allows. Cuts are never
 * limited, which is how the hot music and the over-0 effects come down.
 * The sample-based effects are peak-trimmed to -1 dBFS by sfxcondition.ts
 * before this gain is applied, so their peak is taken as the lower of the
 * measured one and that ceiling.
 */
export function normGain(entry: LoudEntry | undefined, cls: LoudClass): number {
  if (!entry || entry.lufs === null || !Number.isFinite(entry.lufs)) return 1;
  const want = 10 ** ((TARGETS[cls] - entry.lufs) / 20);
  let peak = entry.tp !== null && Number.isFinite(entry.tp) ? entry.tp : TP_CEILING;
  if (cls === "sfx" || cls === "bed") peak = Math.min(peak, TP_CEILING);
  const headroom = 10 ** ((TP_CEILING - peak) / 20);
  const boostCap = Math.max(1, headroom);
  return Math.min(MAX_GAIN, Math.max(MIN_GAIN, Math.min(want, boostCap)));
}

type Table = Record<string, LoudEntry>;
let table: Table = {};
let loading: Promise<void> | null = null;

/**
 * Fetch the measurements once. Never rejects: a missing or malformed
 * file leaves the table empty and every gain at 1, which is the game as
 * it was before this existed.
 */
export function loadLoudness(): Promise<void> {
  if (loading) return loading;
  loading = (async () => {
    try {
      const res = await fetch(assetUrl("/audio/loudness.json"));
      if (!res.ok) return;
      const parsed: unknown = await res.json();
      const files = (parsed as { files?: unknown } | null)?.files;
      if (files && typeof files === "object" && !Array.isArray(files)) table = files as Table;
    } catch {
      // Leave the table empty.
    }
  })();
  return loading;
}

/** The gain for a file under public/, e.g. "voices/abu-shanab-win.mp3". 1 until loaded. */
export function gainFor(key: string): number {
  const cls = classOf(key);
  return cls ? normGain(table[key], cls) : 1;
}

/** For tests: replace the table without a fetch. */
export function setLoudnessTable(t: Table): void {
  table = t;
  loading = Promise.resolve();
}
