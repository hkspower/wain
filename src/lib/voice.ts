"use client";

import { useSyncExternalStore } from "react";
import { deadlineFetch } from "@/lib/net";
import { audioContext } from "@/lib/audio-context";
import { TTS_URL } from "@/lib/tts-bridge";
import {
  PERSONAS,
  forSpeech,
  helloParts,
  type PersonaId,
  type SpeechPart,
} from "@/lib/voice-lines";

export { PERSONAS, type PersonaId };

/**
 * صوت وين, live — the third rendering path.
 *
 * The clip library covers every sentence that could be written down in
 * advance, which is most of them and all of the ones worth paying to record.
 * What it cannot cover is a sentence assembled at runtime, and that is exactly
 * where شوق stopped being herself: the browser's own Arabic voice took over,
 * and the drop from a Kuwaiti woman to a robot is the loudest thing on the
 * page — louder than anything either voice actually says.
 *
 * The bridge holds the ElevenLabs key server-side, so the static export still
 * ships no credential; that constraint is the reason the clip pipeline exists
 * at all and it is not being relaxed here. It renders the same voice with the
 * same settings the clips were recorded with — `scripts/publish/tts-endpoint.php`
 * and `scripts/gen-voice.mjs` carry the same table on purpose, because a clip
 * and a live sentence are heard one after the other inside a single utterance,
 * and any difference between them is audible as the speaker changing
 * mid-sentence. `npm run audit:tts` compares the two on every scan.
 *
 * ## Why this is a default rather than a variable
 *
 * It was `process.env.NEXT_PUBLIC_WAIN_TTS_URL ?? ""`, pointed at an n8n
 * webhook on an instance shared with another project, and it needed TWO
 * switches: the variable set AND that workflow active. Neither was ever done,
 * so every runtime sentence on the live site was read by the browser's robot —
 * and the half-on state was worse than off, because the variable alone bought
 * a four-second wait before the same robot.
 *
 * `/api/tts.php` is served by the host the page came from. It is not a secret,
 * it is not an origin anyone has to allowlist, and it is the same relative path
 * on staging as in production — so there is nothing left for a variable to
 * carry. A feature that ships switched off by default ships switched off.
 *
 * That was the case for a default of `/api/tts.php` (3–15 October). The bridge
 * is closed now and the default is «none»; the reasoning stands for the day it
 * is reopened. `||` rather than `??` for the reason written up in wain-ai.ts:
 * an unset GitHub Actions variable expands to `""`, which `??` passes through
 * as the value.
 *
 * Unreachable or unconfigured, the browser voice speaks — once, for the whole
 * page, because `bridgeOff` below stops it asking again. This is an upgrade to
 * a path that already worked, never a dependency.
 */
// Off by default since 15 October, when the owner closed the bridge — see
// lib/tts-bridge.ts, which holds the switch so the privacy page can read it.

/**
 * Whether a «اسمعها» button may say whose voice it is. With the bridge off
 * (the default since 15 October, and the live build since 7 October) every
 * answer is read by the phone's own voice — on an iPhone that may be a man's —
 * so «بصوت شوق» would name a voice nobody hears.
 */
export const NAMED_VOICE = TTS_URL !== "";

/**
 * Set when the bridge has said, in so many words, that it will not work.
 *
 * Defaulting the URL on means a site whose endpoint is not installed, or whose
 * key has not been pasted in yet, would otherwise pay a failed request before
 * EVERY runtime sentence. One is fine; one per sentence is a tax on the
 * feature being unfinished.
 *
 * Only the answers that cannot change within a page are remembered: 404 (not
 * installed), 503 (`not_configured`, or the day's render budget spent — both
 * stay true for the rest of this visit) and 403 (this origin is not allowed,
 * which is a deployment fact). A timeout, a 5xx from ElevenLabs or a 429 are
 * NOT remembered — those are the ones a second attempt can win, and a cold
 * render that the listener gave up on has still been cached server-side, so
 * the next sentence may well be instant.
 */
let bridgeOff = false;

/**
 * How long to wait for the bridge before giving the line to the browser.
 *
 * The honest cost of this feature: a configured-but-slow bridge buys silence,
 * and silence is worse than the robot. Four seconds is about the longest a
 * visitor will wait for an answer they asked for out loud — a render plus a
 * transfer on a Kuwaiti mobile connection normally lands well inside it, and
 * anything that does not, isn't going to.
 *
 * Giving up here does not waste the render. The endpoint sets
 * `ignore_user_abort`, so a sentence abandoned at four seconds still finishes
 * and lands in its cache — this visitor hears the robot, the next one hears
 * شوق, and the characters are paid for exactly once either way.
 */
const TTS_DEADLINE_MS = 4_000;

/**
 * The beat between one sentence and the next, on the recorded path.
 *
 * Clips are recorded a sentence at a time and were played back to back, so the
 * pause a listener heard between them was not a decision — it was however long
 * the browser took to fetch the next file. Measured across the five clips of a
 * real answer: 8ms on a local connection, 358ms on a 350ms link. The same
 * speaker, rushed on wifi and hesitant on mobile, and 1.9 seconds of the answer
 * spent in dead air that all lands in the gaps where somebody is waiting.
 *
 * `prefetch` below takes the network out of it. This puts back a beat that is
 * the same on every connection.
 *
 * 320ms since 2 January, from 200: the owner picked the warmer of two finished
 * answers by ear, and the longer breath between its sentences was part of it.
 * Each clip carries 60ms of its own at both ends, so more than this is heard as
 * her having lost her place.
 */
const SENTENCE_GAP_MS = 320;

/**
 * صوت وين — the playback engine.
 *
 * Two rendering paths, chosen per utterance:
 *
 * 1. Pre-rendered ElevenLabs clips (public/voice/<persona>/<key>.mp3,
 *    catalogued by public/voice/manifest.json, generated by
 *    scripts/gen-voice.mjs). Used when every required part of the utterance
 *    has a clip for the active persona — never mixed with synthetic speech.
 * 2. The browser's own Arabic voice (Web Speech API) otherwise, so the
 *    feature works before any clips have been generated and for dynamic
 *    sentences no clip can exist for.
 *
 * The persona and on/off switch live in localStorage only — nothing leaves
 * the device, matching the site's no-tracking promise. Speech only ever
 * starts from a user gesture (the toggle or a play button), which also
 * satisfies browser autoplay policies.
 */

/**
 * `gains` is a playback volume per clip id, written by `npm run voice:levels`.
 *
 * Every line is a separate ElevenLabs render and comes back at whatever level
 * that generation produced, and an answer is four or five of them back to back
 * inside one utterance — so a level that moves between them is heard as شوق
 * changing distance from the microphone mid-sentence. The correction is a
 * number rather than a re-encode: the files on disk are untouched.
 *
 * Optional, and absent today. A manifest without it plays everything at 1.
 */
type Manifest = {
  version: number;
  clips: Record<string, string>;
  gains?: Record<string, number>;
};

/** One sentence of a recorded answer: where it is, how loud to play it, and
 *  the words, for the device's voice if the file does not come. */
type Clip = { src: string; volume: number; text: string };

type VoiceState = {
  enabled: boolean;
  persona: PersonaId;
  speaking: boolean;
  /** `enabled` for one answer only, by a key and not by the switch: see
   *  sayNextAnswer. */
  once: boolean;
};

const PREF_ENABLED = "wain-voice-enabled";
const PREF_PERSONA = "wain-voice-persona";

function readPrefs(): Pick<VoiceState, "enabled" | "persona"> {
  if (typeof window === "undefined") return { enabled: false, persona: "shouq" };
  try {
    const persona = window.localStorage.getItem(PREF_PERSONA);
    return {
      enabled: window.localStorage.getItem(PREF_ENABLED) === "1",
      persona: persona === "salem" ? "salem" : "shouq",
    };
  } catch {
    return { enabled: false, persona: "shouq" };
  }
}

function writePref(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (private mode) — the choice just won't persist.
  }
}

const SERVER_SNAPSHOT: VoiceState = { enabled: false, persona: "shouq", speaking: false, once: false };

let snapshot: VoiceState = { ...SERVER_SNAPSHOT, ...readPrefs() };
const listeners = new Set<() => void>();

function update(patch: Partial<VoiceState>) {
  // She has said the one answer a key asked for (sayNextAnswer): the switch goes
  // back to off, where the visitor left it.
  const saidOnce = snapshot.once && snapshot.speaking && patch.speaking === false;
  snapshot = { ...snapshot, ...patch, ...(saidOnce ? { enabled: false, once: false } : {}) };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useVoice(): VoiceState {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => SERVER_SNAPSHOT
  );
}

// --- Clip manifest ---------------------------------------------------------

const EMPTY_MANIFEST: Manifest = { version: 0, clips: {} };
let manifestPromise: Promise<Manifest> | null = null;

/** next.config: "0" when the export carries no clips, so there is nothing to
 * ask for — the request was a 404 on every visit to a page that can speak. */
const CLIPS_SHIPPED = process.env.NEXT_PUBLIC_WAIN_VOICE_CLIPS !== "0";

function loadManifest(): Promise<Manifest> {
  manifestPromise ??= CLIPS_SHIPPED
    ? fetch("/voice/manifest.json")
        .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : EMPTY_MANIFEST))
        .catch(() => EMPTY_MANIFEST)
    : Promise.resolve(EMPTY_MANIFEST);
  return manifestPromise;
}

/**
 * A volume in the range the element accepts.
 *
 * Assigning outside 0–1 throws an IndexSizeError, and this number comes from a
 * JSON file on the server: a hand-edited manifest, or one written by an older
 * version of the level pass, should make her loud or quiet — never make
 * playback throw.
 */
function clampVolume(g: unknown): number {
  return typeof g === "number" && Number.isFinite(g) ? Math.min(1, Math.max(0, g)) : 1;
}

/** Clips for the utterance, or null when a sentence that has to be heard has no
 * recording, and the whole utterance should fall back to synthetic speech.
 *
 * A sentence is played from its own recording, or from the one that stands in
 * for it (`clip`, SAID_FOR in voice-lines.ts). One that is only worth reading
 * (`spare`) stays on the screen: until 2 January a best time that had been
 * reworded since she was recorded gave the whole answer to the phone's voice. */
function resolveClips(parts: SpeechPart[], manifest: Manifest): Clip[] | null {
  const clips: Clip[] = [];
  for (const part of parts) {
    const id = [part.key, part.clip].map((k) => `${voiceOf()}/${k}`).find((k) => manifest.clips[k]);
    if (id) clips.push({ src: manifest.clips[id], volume: clampVolume(manifest.gains?.[id]), text: part.say ?? part.text });
    else if (!part.optional && !part.spare) return null;
  }
  return clips.length > 0 ? clips : null;
}

// --- Playback --------------------------------------------------------------

let audio: HTMLAudioElement | null = null;
let queue: Clip[] = [];
// Guards against a stale async manifest resolution starting playback after
// the user has already stopped or started a newer utterance.
let generation = 0;
/** The clip the element is on, so a failure is acted on once: play() rejects
 *  and the element reports an error for the same file. */
let playing: Clip | null = null;
/** The pause between two clips, held so stop() can cancel it. */
let gapTimer: ReturnType<typeof setTimeout> | null = null;

function clearGap() {
  if (gapTimer !== null) {
    clearTimeout(gapTimer);
    gapTimer = null;
  }
}

/**
 * Pull the rest of the utterance into the HTTP cache while the first clip is
 * still playing.
 *
 * The element fetched each clip at the moment it became due, which is the one
 * moment the visitor can hear. `.mp3` is served with a week of cache (see
 * public/.htaccess), so a plain fetch now means the element finds every later
 * clip already in the cache: measured at 350ms latency, the four gaps after
 * the first drop from ~358ms each to ~6ms, and the number of requests to the
 * server does not change.
 *
 * Not the first clip. The element is already loading that one, and a second
 * request for the same file races it for a connection — warming all five
 * pushed the FIRST clip from 431ms to 771ms while fixing the other four,
 * which moves the delay to the worst possible place: before she has said
 * anything at all.
 *
 * Failures are ignored on purpose. A prefetch that does not arrive costs
 * nothing; the element fetches it the old way when its turn comes.
 */
function prefetch(clips: Clip[]) {
  for (const { src } of clips.slice(1)) {
    void fetch(src).catch(() => {
      /* the element will fetch it when it is due */
    });
  }
}

/**
 * An answer that is about to be said, fetched before it is time to say it.
 *
 * The first clip used to be asked for at the moment she was due to speak, so
 * every answer opened with the time its first file took: 390ms of silence on a
 * phone-like link (22 December). /search calls this while the typing settles
 * and «اسمعها» as a finger lands, and by the time the answer is due the files
 * are in the browser's own cache.
 */
export function prepare(parts: SpeechPart[]) {
  void loadManifest().then((manifest) => {
    for (const { src } of resolveClips(parts, manifest) ?? []) {
      void fetch(src).catch(() => {
        /* the element will fetch it when it is due */
      });
    }
  });
}

/**
 * The file did not come, or is not sound: the device's voice says that
 * sentence and the rest. It was silence in the middle of an answer — the
 * visitor offline since the page loaded, or a file missing from a deploy.
 */
function clipFailed(clip: Clip) {
  if (playing !== clip) return;
  playing = null;
  const rest = [clip, ...queue];
  queue = [];
  clearGap();
  void speakFallback(rest, generation);
}

function playNext() {
  const next = queue.shift();
  if (!next || !audio) {
    playing = null;
    update({ speaking: false });
    return;
  }
  playing = next;
  // This is a real sentence, so the element is audible and it is no longer the
  // primer's. Both matter: the unlock below borrows this same element and
  // silences it while it works, and its clean-up runs whenever the browser
  // gets round to it — which can be after this line.
  endPriming();
  audio.muted = false;
  // Per clip, not once per utterance: the whole point is that two sentences
  // rendered at different levels are heard at the same one.
  audio.volume = next.volume;
  audio.src = next.src;
  const started = audio.play();
  // The same older browsers that return undefined from play() instead of a
  // promise, on the line that actually plays her. `.catch` on undefined is a
  // TypeError thrown out of the middle of playback — she stops, and the module
  // still thinks she is speaking. Nothing to attach to means nothing to
  // handle: the clip either plays or it does not.
  if (started && typeof started.catch === "function") {
    started.catch((e: unknown) => {
      if (playing !== next) return;
      // The browser wants a tap first, and would refuse the device's voice too.
      if ((e as { name?: string } | null)?.name === "NotAllowedError") {
        playing = null;
        queue = [];
        clearGap();
        update({ speaking: false });
        return;
      }
      clipFailed(next);
    });
  }
}

/**
 * Unlock audio while a user gesture is still on the stack.
 *
 * iOS Safari will only let an <audio> element or speechSynthesis start from
 * inside a user gesture — and "inside" means the same task, not merely "some
 * time after a tap". Everything this module speaks goes through speak(),
 * which awaits the clip manifest first, so by the time it plays, the gesture
 * is long over and iOS refuses.
 *
 * That was survivable while the only entry point was the voice toggle, whose
 * greeting was itself the unlock. وين AI deliberately skips the greeting — it
 * is about to navigate to an answer that speaks for itself — which left the
 * assistant silent on iPhones. So the gesture handler calls this instead: a
 * muted zero-length play and an empty utterance, both synchronous, purely to
 * spend the gesture's permission before it expires.
 *
 * ## Why the clean-up is guarded
 *
 * The element is muted for the unlock — it usually still holds the last clip
 * it played, and an unmuted silent play would replay that out loud — and the
 * mute has to come off again afterwards. Restoring it in the play() promise's
 * handlers put شوق's volume in the hands of a promise, and lost it twice:
 *
 *   - `play()` returns undefined on older Safari, which the code said and then
 *     did nothing about: `p?.then(...)` on undefined is a no-op, so the mute
 *     was never lifted and every clip after it played SILENTLY, for ever.
 *     Measured in the harness — the real clip played with `muted === true`.
 *   - When it does return a promise, that promise settles whenever the browser
 *     is ready, which can be after speak() has given the element a real clip.
 *     The success handler then calls pause() on a sentence in progress.
 *     Measured too: one pause before the stale prime settled, two after.
 *
 * So the clean-up runs once, runs even when there is no promise to hang it on,
 * and checks it is still the primer's turn before touching anything.
 */
let priming = false;

function endPriming() {
  priming = false;
}

/** The element's half of it: a muted play of nothing, inside the tap. */
function unlockElement() {
  try {
    const el = ensureAudio();
    priming = true;
    el.muted = true;
    const done = () => {
      // playNext already took the element for a real sentence: leave it alone.
      if (!priming) return;
      endPriming();
      try {
        el.pause();
      } catch {
        /* nothing was playing */
      }
      el.muted = false;
    };
    const p = el.play();
    // Older Safari returns undefined rather than a promise. That is the whole
    // reason this is a named function and not two inline arrows: with no
    // promise there is nothing to attach to, and the mute has to come off now.
    if (p && typeof p.then === "function") p.then(done, done);
    else done();
  } catch {
    /* nothing to unlock */
    endPriming();
  }
}

export function primeAudio() {
  if (typeof window === "undefined") return;
  // Start the manifest fetch on the gesture instead of leaving it to speak(),
  // which awaits it. The first answer of a session paid a round trip AFTER the
  // tap and before any sound — silence exactly where the visitor is waiting to
  // find out whether the thing works. It is memoised, so only the first
  // utterance was ever slow; this makes that one overlap the gesture.
  void loadManifest();
  // Asking for the voice list is what makes Chrome start loading it, and the
  // gesture is the earliest moment there is. By the time an answer needs a
  // voice, the list has usually arrived and readyVoices() does not wait.
  cacheVoices();
  unlockElement();
  // And the shared AudioContext the call's ring-back and connect tones play
  // through. It used to be created on the first tone, after the tap had been
  // spent, so on an iPhone it stayed suspended and the call rang in silence.
  audioContext();
  try {
    // Same trick for the synthetic path: an empty utterance is inaudible but
    // still counts as the gesture-initiated first speak() Safari waits for.
    const synth = window.speechSynthesis;
    if (synth) synth.speak(new SpeechSynthesisUtterance(""));
  } catch {
    /* no speech synthesis */
  }
}

function ensureAudio(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.preload = "auto";
    audio.onended = () => {
      playing = null;
      // Last sentence — end the utterance now rather than after a pause
      // nobody is waiting through.
      if (queue.length === 0) {
        update({ speaking: false });
        return;
      }
      // The beat. Pinned to this generation so a stop() during the pause
      // cannot be resumed out of by a timer that was already scheduled.
      const mine = generation;
      clearGap();
      gapTimer = setTimeout(() => {
        gapTimer = null;
        if (mine === generation) playNext();
      }, SENTENCE_GAP_MS);
    };
    audio.onerror = () => {
      if (playing) clipFailed(playing);
    };
  }
  return audio;
}

/**
 * How long to wait for the browser to admit which voices it has.
 *
 * Chrome returns an empty array from getVoices() until the list has loaded
 * asynchronously, and only then fires `voiceschanged`. The picker was called
 * synchronously, so on the FIRST utterance of a page load it chose from
 * nothing — and an utterance with no voice is read by the engine's default,
 * which on an Arabic string is English phonetics applied to Arabic letters.
 * Measured in the harness: first utterance no voice, second one «Kuwaiti».
 *
 * That is the worst clarity failure available, and it lands on the first
 * thing she ever says — the answer to the visitor's first search, which is
 * what decides whether they think the feature works at all.
 *
 * 400ms because the list is local and arrives in tens of milliseconds when it
 * arrives; a browser that never fires the event must not leave her silent, so
 * this is a bound rather than a wait.
 */
const VOICE_LIST_MS = 400;

let voices: SpeechSynthesisVoice[] = [];

function cacheVoices() {
  try {
    voices = window.speechSynthesis?.getVoices() ?? [];
  } catch {
    voices = [];
  }
}

if (typeof window !== "undefined") {
  // Asking is also what starts Chrome loading the list, so this is both a read
  // and a nudge. The listener stays for the life of the page: a voice pack
  // installed or a network voice appearing later fires it again.
  cacheVoices();
  window.speechSynthesis?.addEventListener?.("voiceschanged", cacheVoices);
}

/** The list, once the browser has one — or once it has had long enough. */
async function readyVoices(): Promise<SpeechSynthesisVoice[]> {
  cacheVoices();
  if (voices.length > 0) return voices;
  const synth = window.speechSynthesis;
  if (!synth?.addEventListener) return voices;
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      synth.removeEventListener("voiceschanged", finish);
      resolve();
    };
    synth.addEventListener("voiceschanged", finish);
    setTimeout(finish, VOICE_LIST_MS);
  });
  cacheVoices();
  return voices;
}

/** Gulf Arabic, which is what a Kuwaiti sentence should be read in. */
const GULF = ["ar-kw", "ar-sa", "ar-ae", "ar-bh", "ar-qa", "ar-om"];

/** The women among the platforms' own Arabic voices, by the names they go by.
 *  Windows has a Kuwaiti woman and a Kuwaiti man, and سالم's replies were read by
 *  whichever of the two it listed first. */
const HERS =
  /noura|zariyah|laila|layla|salma|hoda|amina|rana|sana|iman|mouna|aysha|amal|amany|reem|mar[iy]am|fatima|female/i;

/**
 * How well a voice suits a Kuwaiti sentence. Below zero means «not Arabic at
 * all», and those are never chosen — the engine's own default is no worse and
 * this module has no business forcing an English voice onto Arabic text.
 *
 * Ranked rather than taken in list order, which is what `find` did. The order
 * getVoices() returns is the platform's, not a quality ranking, so which voice
 * she got came down to how the device happened to enumerate them: a Kuwaiti
 * sentence read in Maghrebi is markedly harder for a Kuwaiti ear than the same
 * sentence in Gulf or in MSA, and nothing was choosing.
 */
function voiceScore(v: SpeechSynthesisVoice): number {
  const lang = (v.lang ?? "").toLowerCase().replace("_", "-");
  if (!lang.startsWith("ar")) return -1;
  // eSpeak's Arabic is a formant synthesiser — intelligible in the sense that
  // a fax machine is — and it is the shipped fallback on desktop Linux and
  // some Android builds. Last among Arabic voices, but still ahead of letting
  // an English voice have a go at Arabic.
  if (/espeak/i.test(v.name ?? "")) return 0;
  // Between two voices of one dialect, the one that could be the speaker.
  const theirs = HERS.test(v.name ?? "") === (voiceOf() === "shouq") ? 0.5 : 0;
  if (lang.startsWith("ar-kw")) return 4 + theirs;
  if (GULF.some((g) => lang.startsWith(g))) return 3 + theirs;
  return 2 + theirs;
}

function pickArabicVoice(): SpeechSynthesisVoice | undefined {
  let best: SpeechSynthesisVoice | undefined;
  // -1 is «not Arabic», so a voice scoring 0 — eSpeak — still beats picking
  // nothing, while a non-Arabic voice can never win.
  let bestScore = -1;
  for (const v of voices) {
    const score = voiceScore(v);
    // Strictly greater, so the platform's own order still breaks ties.
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}

/**
 * The browser's own voice — one utterance per sentence, not one per answer.
 *
 * سالم's replies, and an answer of شوق's whose files did not come. Until her
 * lines were recorded (22 December) it was every visitor's, and it was handed
 * the entire answer as a single string. Measured across all 44 places
 * in both seasons: 170 characters on average and 227 at the longest, which at
 * the pace the recorded clips are spoken — 7.5 characters a second, measured
 * off the fixtures — is 23 seconds of speech in one utterance and 30 at the
 * worst. Chrome stops a single utterance at around fifteen. The cut lands in
 * «أحلى وقت» or the summer warning: the half that answers the question.
 *
 * Splitting is the recommended fix for that ceiling, and it is the right shape
 * regardless of it. The parts already are sentences — that is what a
 * SpeechPart is — so each becomes its own utterance and the engine puts its
 * own boundary between them, which is the same beat SENTENCE_GAP_MS gives the
 * recorded path.
 *
 * They are queued all at once rather than chained on `onend`. The engine keeps
 * the order, and a chain would put the rest of the answer behind an event that
 * some engines do not fire reliably — a stalled chain is silence in the middle
 * of a sentence, which is worse than the ceiling this exists to avoid.
 */
/**
 * The answer's utterances, held until it has finished. Safari keeps a queued
 * utterance's object but not its JavaScript wrapper, and an `onend` set as a
 * property is held weakly: a garbage collection while the first sentence is
 * read loses the last one's end, and the button stays on «وقّف الصوت» (WebKit,
 * SpeechSynthesisUtterance; 8 October, read in the source).
 */
let held: SpeechSynthesisUtterance[] = [];

async function speakFallback(parts: SpeechPart[], mine: number) {
  const synth = window.speechSynthesis;
  if (!synth) return;
  const lines = parts.map((p) => forSpeech(p.say ?? p.text)).filter((t) => t.length > 0);
  if (lines.length === 0) return;

  // Before anything is said, not while it is being said: an utterance handed
  // to the engine without a voice is already being read in the wrong language
  // by the time a better one arrives.
  await readyVoices();
  if (mine !== generation) return;

  // Picked once for the whole answer. Guarded because the failure mode is
  // total silence, not merely the wrong accent: this assignment throws if the
  // engine rejects the voice object — a stale entry from a getVoices() list
  // the browser has since replaced is the realistic way that happens — and an
  // exception here means she says nothing at all. Better her default voice
  // than no voice.
  let voice: SpeechSynthesisVoice | undefined;
  try {
    voice = pickArabicVoice();
  } catch {
    /* the engine keeps its default */
  }

  update({ speaking: true });
  // Only the last sentence ending means she has finished. Both handlers are
  // pinned to this generation because cancel() fires `error` on every pending
  // utterance, and a newer answer is already speaking by then.
  const done = () => {
    if (mine !== generation) return;
    held = [];
    update({ speaking: false });
  };
  held = [];
  lines.forEach((line, i) => {
    const utterance = new SpeechSynthesisUtterance(line);
    utterance.lang = "ar-KW";
    try {
      if (voice) utterance.voice = voice;
    } catch {
      /* the engine keeps its default */
    }
    // 1.02 rather than the 1.0 default: the browser voices read Arabic a shade
    // slower than a Kuwaiti speaker does. Small on purpose — past about 1.1 the
    // connecting strokes slur and the dialect words are the first to go.
    utterance.rate = 1.02;
    if (i === lines.length - 1) utterance.onend = done;
    utterance.onerror = done;
    held.push(utterance);
    synth.speak(utterance);
  });
  // An iPhone drops a speak() it will not allow without an error or an end
  // (see unlockSpeech below), so `speaking` stayed true and «اسمعها» read
  // «وقّف الصوت» over silence until it was pressed twice. An engine that took
  // the answer is speaking it, or still holding it, a moment later.
  window.setTimeout(() => {
    if (!synth.speaking && !synth.pending) done();
  }, 250);
}

/** The object URL of the last live render, so it can be revoked. One at a
 *  time is all this ever holds: a new utterance stops the previous one. */
/** The object URLs of the last live answer, so they can be revoked. One
 *  answer at a time is all this ever holds: a new utterance stops the last. */
let liveUrls: string[] = [];
function releaseLive() {
  for (const u of liveUrls) URL.revokeObjectURL(u);
  liveUrls = [];
}

/** One sentence through the bridge, or null for every reason a caller would
 *  do the same thing about — unconfigured, offline, slow, non-2xx, or a body
 *  that is not audio. */
async function renderLive(text: string): Promise<Blob | null> {
  try {
    const res = await deadlineFetch(TTS_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // forSpeech here for the same reason gen-voice.mjs calls it before
      // recording: what is synthesised has to be the string the fallback would
      // have uttered, digits and dashes included, or the two paths say
      // different things.
      body: JSON.stringify({ persona: voiceOf(), text: forSpeech(text) }),
      signal: AbortSignal.timeout(TTS_DEADLINE_MS),
    });
    if (!res.ok) {
      // See bridgeOff: these three cannot change while this page is open, so
      // asking again only delays every later sentence by a round trip.
      if (res.status === 404 || res.status === 503 || res.status === 403) bridgeOff = true;
      return null;
    }
    const blob = await res.blob();
    // A zero-length or non-audio body plays as silence, and silence is
    // indistinguishable from a working call — the visitor just thinks she
    // ignored them. An error page returned with a 200 is the realistic way
    // that happens.
    if (blob.size < 512 || !blob.type.startsWith("audio/")) return null;
    return blob;
  } catch {
    return null;
  }
}

/**
 * Speak an answer through the bridge, A SENTENCE PER REQUEST.
 *
 * It used to be one render of the whole answer, joined. That made every answer
 * its own cache entry, and every answer opened with the visitor's own words
 * echoed back — so nearly every listen was a new, paid render, which is the
 * one thing a cache in front of a metered voice exists to prevent. A sentence
 * per request turns the cache into a recorded library built on demand: «مقاهي
 * المباركية، في مدينة الكويت…» is the same text for every visitor who gets it,
 * so it is paid for once, and a cache hit is served before the rate limit and
 * the daily budget are even counted.
 *
 * The echo (`optional`) is skipped, the same rule the recorded path applies:
 * it is the one sentence nobody else will ever ask for, and it is on screen.
 *
 * All or nothing, like the recorded path: the sentences are fetched together,
 * and if any one fails the whole answer goes to the device voice. Half an
 * answer in her voice and half in the robot's is the speaker changing
 * mid-sentence.
 */
async function speakLive(parts: SpeechPart[], mine: number): Promise<boolean> {
  if (!TTS_URL || bridgeOff) return false;
  const lines = parts.filter((p) => !p.optional).map((p) => p.say ?? p.text);
  if (lines.length === 0) return false;
  releaseLive();
  const blobs = await Promise.all(lines.map(renderLive));
  // The visitor moved on while these were in flight.
  if (mine !== generation) return false;
  if (blobs.some((b) => b === null)) return false;
  liveUrls = (blobs as Blob[]).map((b) => URL.createObjectURL(b));
  update({ speaking: true });
  // Full volume, which also undoes any trim the last recorded clip left on the
  // shared element; SENTENCE_GAP_MS between them, as between clips.
  queue = liveUrls.map((src, i) => ({ src, volume: 1, text: lines[i] }));
  ensureAudio();
  playNext();
  return true;
}

/**
 * Who is speaking this utterance. The chosen persona, unless the caller names
 * one: سالم's chat reads his replies in his voice whatever the visitor picked
 * for /search, because a reply from him in her voice is the speaker changing
 * between the bubble and the sound. Per utterance, never written to the
 * preference.
 */
let speakingAs: PersonaId | null = null;
/** The one answer a key asked for is شوق's: it is her pad that was pressed,
 *  whoever the visitor has read their searches (sayNextAnswer). */
const voiceOf = (): PersonaId => speakingAs ?? (snapshot.once ? "shouq" : snapshot.persona);

export function speak(parts: SpeechPart[], opts?: { persona?: PersonaId }) {
  if (typeof window === "undefined" || parts.length === 0) return;
  stop();
  spendTap();
  speakingAs = opts?.persona ?? null;
  const mine = ++generation;
  void loadManifest().then((manifest) => {
    if (mine !== generation) return;
    const clips = resolveClips(parts, manifest);
    if (clips) {
      update({ speaking: true });
      queue = clips;
      // Before the first play, not after: the whole point is that the later
      // clips are already in the cache by the time the first one ends.
      prefetch(clips);
      ensureAudio();
      playNext();
      return;
    }
    // No clip for some sentence of it. Her real voice if the bridge can
    // produce every sentence, the device's if it cannot — a sentence at a time
    // either way.
    void speakLive(parts, mine).then((spoke) => {
      if (mine !== generation || spoke) return;
      void speakFallback(parts, mine);
    });
  });
}

export function stop() {
  if (typeof window === "undefined") return;
  generation++;
  queue = [];
  playing = null;
  // A pause between two sentences is still an utterance in progress: without
  // this, stopping during the beat let the next clip start 200ms later.
  clearGap();
  if (audio && !audio.paused) audio.pause();
  // A blob URL is a document-lifetime reference to the whole MP3 in memory.
  // Nothing else drops it, and «اسمع الاقتراح» on a place page is a button
  // people press repeatedly.
  releaseLive();
  window.speechSynthesis?.cancel();
  held = [];
  if (snapshot.speaking) update({ speaking: false });
}

/**
 * An iPhone lets a page make sound only from inside a tap, for each way of
 * making it: speechSynthesis once a speak() has run in one, and an <audio>
 * element once its play() has. Every other try is dropped, the first without an
 * error or an end (WebKit, SpeechSynthesis.cpp). Nothing here says anything
 * inside the tap itself — the manifest is waited for first — so «اسمعها» on a
 * fresh page said nothing until it was pressed twice, and with the voice
 * remembered as on, the answer read out after a search comes from a timer (8
 * October; the element's half on 22 December, when the recordings went in).
 *
 * So a tap is spent before anything is awaited: on the tap that asks for the
 * answer, and, while the voice is on, on the first tap or key of the page. The
 * utterance is empty and inaudible. It is Apple's engine only: elsewhere there
 * is no such rule, and an empty utterance can take the audio focus from the
 * visitor's music.
 */
const APPLE = typeof navigator !== "undefined" && /Apple/.test(navigator.vendor ?? "");
let tapSpent = false;
function spendTap() {
  if (tapSpent || !window.event?.isTrusted) return;
  tapSpent = true;
  unlockElement();
  if (!APPLE) return;
  try {
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
  } catch {
    /* no speech synthesis */
  }
}

if (APPLE) {
  const events = ["touchend", "click", "keydown"] as const;
  const first = () => {
    if (!snapshot.enabled) return;
    spendTap();
    for (const t of events) window.removeEventListener(t, first, true);
  };
  for (const t of events) window.addEventListener(t, first, true);
}

// --- Preferences -----------------------------------------------------------

export function setEnabled(enabled: boolean, opts?: { greet?: boolean }) {
  writePref(PREF_ENABLED, enabled ? "1" : "0");
  // A choice, so it outlives the one answer a key may have asked for.
  update({ enabled, once: false });
  if (enabled) {
    // The greeting doubles as the audio unlock (we're inside a click) and as
    // a preview of the chosen voice. وين AI passes greet:false — it is about
    // to navigate to an answer that speaks for itself, and the greeting would
    // be cut off mid-word by that answer's own stop().
    if (opts?.greet !== false) speak(helloParts(snapshot.persona));
  } else {
    stop();
  }
}

export function setPersona(persona: PersonaId) {
  if (persona === snapshot.persona) return;
  writePref(PREF_PERSONA, persona);
  update({ persona });
  if (snapshot.enabled) speak(helloParts(persona));
}

/** How long an answer asked for by a key may take to start. */
const ONCE_MS = 20_000;
let onceTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Read the next answer aloud, and leave the switch where it was.
 *
 * A key of her call centre's pad (CallKeys) asks without talking and is answered
 * the way a call is, out loud. A call switches «اقرا لي الجواب» on for good:
 * setEnabled writes it down. Someone who pressed «١» asked to hear one answer,
 * not every search they ever make after it. So the switch goes on in memory
 * alone, and off again once she has said it (`update`), or after ONCE_MS when
 * nothing was said: the page never came, or was left first. It is her answer
 * in her voice, even for a visitor who has سالم read their searches (voiceOf).
 */
export function sayNextAnswer(): void {
  if (typeof window === "undefined" || (snapshot.enabled && !snapshot.once)) return;
  clearTimeout(onceTimer);
  onceTimer = setTimeout(() => {
    if (snapshot.once && !snapshot.speaking) update({ enabled: false, once: false });
  }, ONCE_MS);
  update({ enabled: true, once: true });
}
