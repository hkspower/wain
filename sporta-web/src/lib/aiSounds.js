// SOUNDS 1222 (owner, 2026-12-22: "make sporta ai sound effects"). What سبورتا AI sounds like: a short rising note when a
// question is sent, a very soft tap for the words as they are typed, two notes when the answer is complete, two falling
// ones when the shop could not be reached.
//
// Every sound is CALCULATED here from a few notes: there is no file, no request and nothing licensed. renderSound() is
// plain arithmetic with no browser in it, so the phone app's files are made from the same recipe
// (scripts/make-ai-sounds.mjs) and a Node test can measure them (scripts/assistant-sounds-test.mjs).
//
// Three rules:
//   Only after the shopper's own tap or key. The first call is wake(), from the handler that sends the question: a browser
//   does not let a page make a sound before that, and a shop should not either.
//   Quiet, and off in one tap. The loudest is a fifth of full volume; the button beside the answer turns all of them off
//   and the choice is remembered in this browser (localStorage.sporta_ai_sound).
//   Never over a voice. A question asked aloud is answered aloud: that exchange has no effects at all.
export const SOUND_KEY = 'sporta_ai_sound'
export const SOUND_NAMES = ['sent', 'tick', 'answer', 'failed']
export const TICK_GAP = 85    // ms: two taps are never closer than this, however fast the words come (a rattle otherwise)

// One note: a sine that may slide from `hz` to `to`, with a quiet octave above it, that starts softly and dies away.
function note(out, rate, { at, ms, hz, to = hz, level, octave = 0.18, attack = 6, fall = 3.2 }) {
  const from = Math.round((at / 1000) * rate)
  const n = Math.round((ms / 1000) * rate)
  let turn = 0
  for (let i = 0; i < n && from + i < out.length; i += 1) {
    const p = i / n
    turn += (2 * Math.PI * (hz + (to - hz) * p)) / rate
    const rise = Math.min(1, i / ((attack / 1000) * rate))
    // the tail is brought to exactly nothing: a note that is cut off is heard as a click
    const shape = rise * Math.exp(-fall * p) * (1 - p)
    out[from + i] += level * shape * (Math.sin(turn) + octave * Math.sin(2 * turn))
  }
}

const RECIPES = {
  sent: { ms: 130, make: (o, r) => note(o, r, { at: 0, ms: 130, hz: 440, to: 780, level: 0.2, fall: 2.2 }) },
  answer: {
    ms: 460,
    make: (o, r) => {
      note(o, r, { at: 0, ms: 200, hz: 659.25, level: 0.16 })
      note(o, r, { at: 95, ms: 365, hz: 987.77, level: 0.15, fall: 3.8 })
    },
  },
  failed: {
    ms: 360,
    make: (o, r) => {
      note(o, r, { at: 0, ms: 190, hz: 392, level: 0.16 })
      note(o, r, { at: 130, ms: 230, hz: 293.66, level: 0.16 })
    },
  },
  // A key pressed down softly: 14ms of a low thud. No noise in it, so it is the same every time it is made.
  tick: {
    ms: 22,
    make: (o, r) => {
      note(o, r, { at: 0, ms: 22, hz: 1250, to: 700, level: 0.05, attack: 1.2, fall: 5, octave: 0.4 })
      note(o, r, { at: 0, ms: 22, hz: 210, level: 0.05, attack: 1.2, fall: 4, octave: 0 })
    },
  },
}

export function renderSound(name, rate = 44100) {
  const R = RECIPES[name]
  const out = new Float32Array(R ? Math.ceil((R.ms / 1000) * rate) : 0)
  if (R) R.make(out, rate)
  return out
}

// When the taps fall: with the words, but never closer together than TICK_GAP. The last piece has no tap (the two notes
// that end the answer follow it).
export function ticksOf(delays, gap = TICK_GAP) {
  const at = []
  for (const d of delays.slice(0, -1)) if (!at.length || d - at[at.length - 1] >= gap) at.push(d)
  return at
}

// ---------------------------------------------------------------- the browser

let ctx = null
let made = {}
let quiet = 0
const playing = new Set()

export function soundsOn() {
  try { return localStorage.getItem(SOUND_KEY) !== 'off' } catch { return true }
}

export function setSounds(on) {
  try { if (on) localStorage.removeItem(SOUND_KEY); else localStorage.setItem(SOUND_KEY, 'off') } catch { /* this visit only */ }
  if (!on) hush()
}

// Called from the tap or key that sends a question. Nothing else may start the sound.
export function wake() {
  clearTimeout(quiet)
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    // iPhone: these are effects beside whatever the shopper is listening to. They mix with it, and the silent switch
    // silences them.
    if (navigator.audioSession) navigator.audioSession.type = 'ambient'
    ctx ||= new Ctx()
    if (ctx.state === 'suspended') ctx.resume()?.catch?.(() => {})
  } catch { ctx = null }
}

// `after` ms from now. `pitch` 1 is the sound as it was made.
export function play(name, { after = 0, pitch = 1 } = {}) {
  if (!ctx || (typeof document !== 'undefined' && document.hidden)) return null
  try {
    if (!made[name]) {
      const data = renderSound(name, ctx.sampleRate)
      if (!data.length) return null
      const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
      buffer.getChannelData(0).set(data)
      made[name] = buffer
    }
    const src = ctx.createBufferSource()
    src.buffer = made[name]
    src.playbackRate.value = pitch
    src.connect(ctx.destination)
    playing.add(src)
    src.onended = () => playing.delete(src)
    src.start(ctx.currentTime + after / 1000)
    return src
  } catch { return null }
}

// The taps of one answer. They are put on the sound's own clock in one go, so they keep time while the page is busy; the
// function that comes back takes away the ones that have not been heard yet (a tap that shows the whole answer, a new question).
export function typeSounds(delays) {
  // three pitches in turn, so it sounds like keys and not like one machine
  const mine = ticksOf(delays).map((at, i) => play('tick', { after: at, pitch: [1, 1.07, 0.94][i % 3] })).filter(Boolean)
  return () => { for (const s of mine) { try { s.stop() } catch { /* already over */ } playing.delete(s) } }
}

export function hush() {
  for (const s of playing) { try { s.stop() } catch { /* already over */ } }
  playing.clear()
}

// The exchange is over: the audio hardware is let go a moment after the last note.
export function rest() {
  clearTimeout(quiet)
  quiet = setTimeout(() => { try { ctx?.suspend?.()?.catch?.(() => {}) } catch { /* nothing to let go */ } }, 1500)
}

// A spoken exchange: hand the phone's sound back to the voice.
export function giveWay() {
  hush()
  try { if (navigator.audioSession) navigator.audioSession.type = 'auto' } catch { /* not this browser */ }
}
