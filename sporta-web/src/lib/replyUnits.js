// REPLY 1218: how an answer of the assistant is cut into the pieces that are uncovered one after another, and when
// each piece starts. Plain functions with no React and no DOM in them, so a Node test can call them directly
// (scripts/assistant-reply-test.mjs does) and the component only draws what they return.

// TYPING 1222 (owner, 2026-12-22: "make sporta ai with typing .."): twice the time it had (9ms a character, 1.4s at
// most), which was over before most eyes had found it. Still faster than anyone reads, and a tap shows it all.
export const REVEAL_PER_CHAR = 18  // ms for each character of the answer
export const REVEAL_MIN = 450      // ms: the shortest answer that is uncovered at all still takes this long
export const REVEAL_MAX = 2600     // ms: the last piece of the longest answer has STARTED by then
export const WORD_FADE = 160       // ms: one piece going from hidden to shown
export const MAX_UNITS = 72        // more pieces than this are joined into groups: 72 fades are plenty for the eye
export const MIN_UNITS = 4         // an answer of fewer pieces is simply shown ("Yes." has nothing to uncover)

// A letter of the Arabic script (not its digits and not its punctuation).
const ARABIC_LETTER = /[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFC]/

// THE PIECES. Three rules, each from a measurement on real answers (Chromium, the shop's fonts, 320 to 1280px):
//
//   1. A piece is cut ONLY at white space: a word with the punctuation glued to it and the spaces after it. A cut
//      inside a word breaks Arabic joining (the lam-alef is ONE glyph, and it belongs to the first of two spans), and
//      a word-boundary library cuts "د.ك" into three pieces, "+965 22091914" into four and a link into twenty.
//   2. Words of the OTHER script that stand next to each other are one piece: Latin words, numbers and marks inside
//      an Arabic answer (a phone number, the size list "S, M, L, XL", a link, a product name), and Arabic words inside
//      an English one. The browser draws such a run in its own direction, so its first word is at the FAR end of the
//      run: uncovered word by word it appears from the wrong side with a hole behind it. A run ends at a line break.
//   3. No more than MAX_UNITS pieces: neighbours are joined in equal groups.
//
// The pieces joined back together are the answer, character for character.
export function unitsOf(text, rtl) {
  const whole = String(text ?? '')
  const tokens = whole.match(/^\s+|\S+\s*/gu) ?? []
  const out = []
  let run = ''
  const flush = () => { if (run) { out.push(run); run = '' } }
  for (const tk of tokens) {
    const foreign = /\S/.test(tk) && ARABIC_LETTER.test(tk) !== !!rtl
    if (!foreign) { flush(); out.push(tk); continue }
    run += tk
    if (/[\n\r]/.test(tk)) flush()
  }
  flush()
  if (out.length <= MAX_UNITS) return out
  const group = Math.ceil(out.length / MAX_UNITS)
  const joined = []
  for (let i = 0; i < out.length; i += group) joined.push(out.slice(i, i + group).join(''))
  return joined
}

// WHEN EACH PIECE STARTS. The whole answer takes REVEAL_PER_CHAR for each character, never less than REVEAL_MIN and
// never more than REVEAL_MAX; a piece starts when the characters before it have had their share of that time, so a
// long word takes longer than "a" and the pace reads as writing. `total` is the start of the last piece plus its fade:
// the moment every word can be read.
export function revealPlan(units) {
  const chars = units.reduce((n, u) => n + u.length, 0)
  const span = Math.max(REVEAL_MIN, Math.min(REVEAL_MAX, chars * REVEAL_PER_CHAR))
  let before = 0
  const delays = units.map((u) => {
    const at = chars ? Math.round((span * before) / chars) : 0
    before += u.length
    return at
  })
  const last = delays.length ? delays[delays.length - 1] : 0
  return { delays, total: last + WORD_FADE }
}
