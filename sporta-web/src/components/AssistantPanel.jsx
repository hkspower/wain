import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { translations } from '../i18n/translations'
import { useCart } from '../lib/cart'
import { phpBase } from '../lib/backend'
import { formatKWD } from '../lib/format'
import { photoFit } from '../lib/productImage'
import OrderSheet, { cleanLines } from './AssistantOrder'
import { IconArrowUp, IconClose, IconGlobe, IconMic, IconRetry, IconStop, IconVolume, IconVolumeOff, IconWhatsApp, IconBack } from './icons'
import { MIN_UNITS, revealPlan, unitsOf } from '../lib/replyUnits'
import { giveWay, hush, play, rest, setSounds, soundsOn, typeSounds, wake } from '../lib/aiSounds'

// REPLY 1218 (owner, 2026-12-16: "make typing effects use .... and make thinking focus then reply"). An answer now
// arrives in three steps, in this order, and each one is a state the shopper can see:
//
//   1. THINKING. The question is sent and a row with one word and four dots stands where the answer will be, brought
//      into view inside the conversation. The dots light one after another and stay lit, the way "...." is typed, and a
//      light runs over the word. THINKING 1222 (owner, 2026-12-22: "make sporta ai with typing .. and thinking behavior"):
//      the row now has TWO steps, and both are true. "Thinking" while the question is with the shop, then what the shop
//      really looked at to answer it, read from the answer itself: "Looking in the shop" when products came back,
//      "Checking your order" when an order did, "Checking the shop's details" for everything else (STEP_AT). The row is
//      held for at least THINK_MIN in all: the shop answers in a few milliseconds, and a state that lasts one frame is a
//      flash, not a state. A slow answer is not held any longer than it took, and a failure has no second step (nothing
//      was looked up). After STILL_AFTER the word says it is still thinking, and after TIMEOUT the question is given up
//      with a sentence and "Try again": before this a request that never came back showed its dots for ever.
//   2. TYPING. The answer is put into its bubble WHOLE, with every word still transparent, so the bubble has its final
//      size from the first frame: nothing under it moves and the conversation does not creep while the words appear.
//      The words then come in one after another, each at its own delay, with "...." standing ahead of them, still being
//      typed. What stands under the answer (the order, the products, the "helpful?" row) has its place from the first
//      frame and fades in when the last word is in. A tap on the bubble, a new question, a hidden tab, a change of size
//      or "reduce motion" ends it at once. Nothing is
//      written to the page while it runs: the delays are in the stylesheet's hands, so an answer cannot be left half
//      shown by a slow or stopped script.
//   3. The plain answer, the same markup as before this change.
//
// What a screen reader hears is kept APART from what is drawn: one hidden status line gets the thinking word and then
// the complete answer, once each. The drawn conversation is not a live region any more, so the dots and the
// uncovering of words are never read out.
const THINK_MIN = 1400         // ms: the least the thinking row is shown after a typed question, both steps together
const STEP_AT = 650            // ms: when the second step takes over from "Thinking" (all four dots are lit by then)
const STEP_MIN = 350           // ms: with less time than this left the second step is not shown (it would be a flash)
const THINK_MIN_SHORT = 700    // ms: the same for a failure, and with "reduce motion" (one step)
const THINK_MIN_SPOKEN = 250   // ms: after a spoken one (its answer is read aloud; not 0, which is a one-frame flash)
const STILL_AFTER = 4000       // ms: the word becomes "Still thinking"
const TIMEOUT = 25000          // ms: the question is given up
const SAID_FOR = 4000          // ms: how long the status line keeps what it said
const MARK = '/favicon-192.png'   // the Sporta mark: the panel header and the assistant's rows

// PADDING 1218 (owner, 2026-12-16: "make padding"). ONE side gutter for everything in the panel, so the mark in the
// header, the bubbles, the tray buttons, the starter questions and the question box all start on the same line: 12px
// on a very small phone (the box must keep room beside Mic and Send), 16px from 360px (the order sheet's own padding),
// 20px from 640px. The header used to be 16px and the conversation 12px, so the two edges did not meet.
// Whole class strings, not built ones: Tailwind only keeps a class it can read in the source.
const GUTTER = 'px-4 sm:px-5'
// AI FULL SCREEN 1222: on a wide screen the chat is the whole window, and what is read stands in one column in the middle of it
// (the conversation, the order button, the starters and the question box share these two classes, so their edges are one line).
const COLUMN = `mx-auto w-full max-w-3xl ${GUTTER}`

// Is some of the text inside `el` selected right now? (A drag across an answer ends with a click on it: that click is
// the end of a selection, not a tap to show the answer.)
const selectedIn = (el) => {
  const sel = typeof window !== 'undefined' && typeof window.getSelection === 'function' ? window.getSelection() : null
  return !!sel && !sel.isCollapsed && !!sel.anchorNode && !!el && el.contains(sel.anchorNode)
}
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now())
const media = (q) => typeof window !== 'undefined' && !!window.matchMedia?.(q)?.matches
const calm = () => media('(prefers-reduced-motion: reduce)')
// A mouse or a trackpad is the pointer (a phone or a tablet answers no).
const fine = () => media('(hover: hover) and (pointer: fine)')
// The on-screen keyboard is up: the part of the page that can be seen is much shorter than the window. Where the
// browser cannot say, a finger as the pointer is taken as "yes".
const keyboardUp = () => {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  return vv ? window.innerHeight - vv.height > 120 : media('(pointer: coarse)')
}

// سبورتا AI — the conversation itself.
//
// LAZY BY DESIGN, and the budget is the reason rather than tidiness. The home
// page measures 172 kB of images against a 175 kB budget on a phone, and the
// JavaScript is at its own limit; a chat panel loaded by every visitor whether
// or not they open it would spend that headroom on a feature most of them
// never touch. Only the launcher button ships in the main bundle. This file
// arrives on the first click and never before it.
//
// WHAT IT WILL NOT DO
// It renders what the server said and nothing else. There is no client-side
// cleverness about order states, no cached "last known status", no optimistic
// text — the answer to "where is my order" comes from one place, the database,
// and passing it through a second opinion in the browser is how two different
// answers to the same question start existing.
// `page` = the full-page version at /ai: the same conversation, laid out in the page instead of floating over it. There is
// no close control or Escape there (nothing to close; the page is the whole screen), and the header says the same title.
export default function AssistantPanel({ onClose = () => {}, page = false }) {
  const { t, lang, toggle } = useLang()
  const T = t.assistant
  const ar = lang === 'ar'
  // AN ANSWER IS IN THE LANGUAGE OF THE QUESTION (assistant-manners.php): the shop opens in Arabic, and "where is my order" typed
  // there is answered in English. Its bubble, its cards and what it offers next follow the answer; the panel keeps the page's.
  const words = (m) => (m.lang === 'ar' || m.lang === 'en' ? translations[m.lang].assistant : T)
  const rtl = (m) => (m.lang ? m.lang === 'ar' : ar)
  const cart = useCart()
  const navigate = useNavigate()
  // Every line of the conversation has an id of its own: it is the React key, and it is how the one answer that is
  // being uncovered is named (`revealing`).
  const nextId = useRef(1)
  const line = (m) => ({ id: nextId.current++, ...m })
  const [log, setLog] = useState(() => [{ id: 0, from: 'ai', text: T.greeting }])
  const [draft, setDraft] = useState('')
  // `busy` is the THINKING step: the question is with the shop (or the least time of that step has not passed yet).
  // `slow` is the same step after STILL_AFTER: the word beside the dots says the shop is still being asked.
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  // The second step of the thinking row: 'products', 'order' or 'info', or null while the question is with the shop.
  const [step, setStep] = useState(null)
  // The id of the answer whose words are being uncovered, or null. One at a time: a new question ends it.
  const [revealing, setRevealing] = useState(null)
  // What a screen reader is told, and how many times it has been told something (the count is the key of the node, so
  // the same sentence said twice is two announcements and not one). The line is emptied a few seconds after each
  // announcement: it is the last thing in the panel, and a reader walking the panel must not find an old answer there.
  const [said, setSaid] = useState({ n: 0, text: '', lang: undefined })
  // WHAT THE LAST ANSWER WAS ABOUT, as the shop wrote it down (assistant-mind.php): handed back with the next question, so "in
  // black?", "the second one" and "what is it made of?" are read together with it. The shop keeps no conversation: this note is
  // all there is of one, it lives in this tab, and the shop cleans it like any other message. `g: 1` says that a welcome is on the
  // screen already, so "hi" is answered with a hello and not with a second introduction.
  const about = useRef({ g: 1 })
  const alive = useRef(true)
  const saidTimer = useRef(0)
  const request = useRef(null)
  const say = (text, inLang) => {
    setSaid((s) => ({ n: s.n + 1, text, lang: inLang }))
    clearTimeout(saidTimer.current)
    saidTimer.current = setTimeout(() => { if (alive.current) setSaid((s) => ({ n: s.n, text: '' })) }, SAID_FOR)
  }
  // Leaving the panel (another page, the close button) ends what is in the air: the question is withdrawn and no
  // timer of ours is left to write into a panel that is gone.
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTimeout(saidTimer.current)
      try { request.current?.abort() } catch { /* already over */ }
    }
  }, [])
  // SOUNDS 1222 (lib/aiSounds.js): a note when a question is sent, soft taps while the answer is typed, two notes when it
  // is complete. On until the shopper turns them off, and that is remembered. This is the one place that asks.
  const [sound, setSound] = useState(soundsOn)
  const loud = useRef(sound)
  loud.current = sound
  const fx = (name) => { if (loud.current) play(name) }
  const flipSound = () => {
    const on = !sound
    setSound(on)
    setSounds(on)
    if (on) { wake(); play('answer'); rest() }
  }
  useEffect(() => () => { hush(); rest() }, [])
  // Hands-free: the reply is READ ALOUD when the question was ASKED ALOUD.
  // It is deliberately not a setting the visitor has to find and turn on —
  // speaking to a shop and being answered in silent text is the wrong shape,
  // and typing to it and being shouted at in an open-plan office is the other
  // wrong shape. The way the question arrived decides.
  const [handsFree, setHandsFree] = useState(false)
  // THE ORDER BEING TAKEN. Lines are { slug, name, image, size, qty }: which piece, which size, how many. No price and no
  // personal detail is kept here (the sheet asks for those, and the server quotes the total). It survives closing the panel
  // in this tab, so a shopper who closes the chat to look at a product does not lose the order.
  const [lines, setLines] = useState(() => readOrderDraft())
  const [reviewing, setReviewing] = useState(false)
  // Focus goes back to the tray button when the sheet closes; the tray is the control the shopper just used.
  const trayRef = useRef(null)
  const wasReviewing = useRef(false)
  useEffect(() => {
    if (wasReviewing.current && !reviewing) trayRef.current?.focus()
    wasReviewing.current = reviewing
  }, [reviewing])
  useEffect(() => { writeOrderDraft(lines) }, [lines])
  // The sheet takes the conversation off the page, and a reveal that is cut off by that would start again, from the
  // first word, when the shopper comes back to an answer they have long read. Opening the sheet shows it whole.
  useEffect(() => { if (reviewing) setRevealing(null) }, [reviewing])
  const addLine = (p, size, qty) => setLines((ls) => {
    const at = ls.findIndex((l) => l.slug === p.slug && (l.size ?? null) === (size ?? null))
    if (at >= 0) return ls.map((l, k) => (k === at ? { ...l, qty: Math.min(10, l.qty + qty) } : l))
    return cleanLines([...ls, { slug: p.slug, name_en: p.name_en ?? p.name, name_ar: p.name_ar ?? p.name, image: p.image, size, qty }])
  })
  const setQty = (line, qty) => setLines((ls) => ls.map((l) => (l === line ? { ...l, qty: Math.max(1, Math.min(10, qty)) } : l)))
  const removeLine = (line) => setLines((ls) => ls.filter((l) => l !== line))
  const listRef = useRef(null)
  const rowsRef = useRef(null)
  const inputRef = useRef(null)
  const panelRef = useRef(null)

  // The question box has the caret when the panel opens, but only where a mouse is the pointer: on a phone a focused
  // box opens the keyboard over the greeting and the four starter questions, and the browser scrolls the page to show
  // it (measured on a 390x500 screen: the page opened 296px down, the shop's header out of sight). `preventScroll`
  // for the same reason on a small laptop window.
  useEffect(() => { if (fine()) inputRef.current?.focus({ preventScroll: true }) }, [])

  // ON ITS OWN PAGE (/ai) THE CHAT IS THE WHOLE SCREEN (owner, 2026-12-18: "make sporta ai layout full mobile"; 2026-12-22:
  // "make sporta ai full screen"), at every size. Its height is the part of the window the shopper can see (--ai-h), which is
  // the visual viewport: an on-screen keyboard, of a phone or a tablet, takes the bottom of it, so the question box stays above
  // the keyboard instead of under it. A pinch zoom makes the visual viewport small as well and must not squeeze the chat: while
  // the page is zoomed the last height stands. The page does not scroll behind it unless the floor needs the room.
  useLayoutEffect(() => {
    const el = panelRef.current
    if (!page || !el) return undefined
    const vv = window.visualViewport
    const fit = () => {
      if (vv && vv.scale > 1.01) return
      const seen = vv ? vv.offsetTop + vv.height : window.innerHeight
      el.style.setProperty('--ai-h', `${Math.max(0, Math.round(seen - el.getBoundingClientRect().top - (window.scrollY < 0 ? window.scrollY : 0)))}px`)
    }
    fit()
    window.addEventListener('resize', fit)
    vv?.addEventListener('resize', fit)
    vv?.addEventListener('scroll', fit)
    return () => {
      window.removeEventListener('resize', fit)
      vv?.removeEventListener('resize', fit)
      vv?.removeEventListener('scroll', fit)
    }
  }, [page])

  // WHERE THE CONVERSATION IS HELD after it changes. The scroller's own scrollTop is written and nothing else: the
  // earlier scrollIntoView also scrolled every ancestor that can scroll, and on the floating panel that is the
  // storefront page behind it.
  //   'end'  my own question, the thinking row and an answer that fits: the last row sits at the bottom edge.
  //   'top'  an answer TALLER than the part of the conversation that can be seen (a long text, product cards) is held
  //          by its first line, so the shopper starts reading at the start instead of landing on the last card and
  //          scrolling back.
  // "Can be seen" is not the scroller's own height on a short screen or with the keyboard up: its top can be above
  // the screen and its foot under the keyboard, so the band between the two is measured (the browser's visual viewport
  // where it has one).
  // THE MOVE IS A GLIDE, NOT A JUMP. The final scrollTop is written first, in the layout pass, so every measurement
  // after it is already true; then the rows are drawn from where they WERE and slide to where they are, as one
  // transform. Not a native smooth scroll: a second write during one cannot be relied on to land (and "reduce
  // motion" does not stop a scripted one). No glide for a conversation that has only just been put on the page.
  const stick = useRef('end')
  // Is the shopper at the end of the conversation (within a finger's width of it)? Kept from the scroller's own scroll
  // events, so a conversation the shopper scrolled up to re-read is not pulled back to the end by a keystroke, the
  // keyboard opening or a font arriving. Writes of our own count too: they end at the end, or at a held first line.
  const nearEnd = useRef(true)
  const watchEnd = (e) => {
    const sc = e.currentTarget
    nearEnd.current = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 48
  }
  const glide = useRef(null)
  const drawn = useRef(null)
  // A group that cannot scroll is not a place for the Tab key to stop (the greeting alone, before any question). It is
  // focusable by script always (-1: a removed chip or "Try again" hands the focus to it) and by Tab only while there is
  // something to scroll back to (0: the arrow keys then move it). Set on the element, not in the markup, so React
  // leaves it alone.
  const markFocusable = () => {
    const sc = listRef.current
    if (sc) sc.tabIndex = sc.scrollHeight > sc.clientHeight + 1 ? 0 : -1
  }
  const pin = () => {
    const sc = listRef.current
    const rows = rowsRef.current
    if (!sc || !rows) return
    const fresh = drawn.current !== sc
    drawn.current = sc
    const before = sc.scrollTop
    const all = rows.querySelectorAll('[data-ai-row]')
    const last = all[all.length - 1]
    const r = sc.getBoundingClientRect()
    const vv = window.visualViewport
    const seenTop = Math.max(r.top, vv ? vv.offsetTop : 0, 0)
    const seenFoot = Math.min(r.bottom, vv ? vv.offsetTop + vv.height : window.innerHeight)
    const seen = seenFoot - seenTop > 48 ? seenFoot - seenTop : sc.clientHeight
    const tall = last && last.getAttribute('data-ai-row') === 'ai' && all.length > 1 && !busy
      && last.offsetHeight > seen - 24
    if (tall) {
      stick.current = 'top'
      // The rows' box is `relative`, so a row's offsetTop is measured from it, and its own from the scroller. 12px of
      // the row before stays in sight as context; the last term is how far the scroller's top is above the screen.
      const lift = seenFoot - seenTop > 48 ? Math.max(0, seenTop - r.top) : 0
      sc.scrollTop = Math.max(0, rows.offsetTop + last.offsetTop - 12 - lift)
    } else if (all.length === 1) {
      // only the greeting: read it from its first line (an 'end' hold cut its top when the room was short)
      stick.current = 'top'
      sc.scrollTop = 0
    } else {
      stick.current = 'end'
      sc.scrollTop = sc.scrollHeight
    }
    markFocusable()
    const moved = sc.scrollTop - before
    try { glide.current?.cancel() } catch { /* already over */ }
    glide.current = null
    if (fresh || moved <= 1 || calm() || document.hidden || typeof rows.animate !== 'function') return
    const from = Math.min(moved, sc.clientHeight)
    glide.current = rows.animate(
      [{ transform: `translateY(${from}px)` }, { transform: 'none' }],
      { duration: Math.min(320, 160 + 0.3 * from), easing: 'cubic-bezier(.2,.8,.2,1)' },
    )
  }
  // In the layout pass, so the first frame of a new row is already where it will stay.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(pin, [log, busy, reviewing])

  // TYPING 1217: the box grows with the question instead of scrolling it out of
  // sight. Measured on a 390px phone before this: a real 153-character question
  // ("I ordered a hoodie … order number SP… can I change the size to large")
  // was 1123px of text inside a 219px box, so the shopper could read back a
  // fifth of what they had written and could not check their own order number.
  // It grows to MAX_BOX and scrolls after that, so the conversation above it is
  // never pushed off the screen.
  const MAX_BOX = 120
  const fitBox = () => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    // `height` sets the BORDER box (Tailwind's preflight makes everything
    // border-box) while `scrollHeight` counts only the content and padding, so
    // writing scrollHeight straight into height leaves the box 2px short of its
    // own text: measured client 44 / scroll 46 on a phone and 46 / 48 on a
    // desktop, i.e. always one scroll step away from its own last line. That is
    // a scrollbar drawn inside a one-line question box on Windows, clipped
    // descenders, and a 2px jump while typing. `chrome` is the border the
    // height has to carry as well (2px here, 0 if the border class ever goes).
    const chrome = el.offsetHeight - el.clientHeight
    el.style.height = `${Math.min(el.scrollHeight + chrome, MAX_BOX)}px`
    // Growing the box eats into the conversation above it, so the answer being
    // asked about slid out of view as the question got longer. Re-pin in the
    // same layout pass as the growth, not a frame later (and without the glide:
    // a keystroke must not set the conversation moving). Only while the
    // conversation is held by its end AND the shopper is there: a tall answer that is being read from its first
    // line, or an earlier answer scrolled back to, stays where the shopper left it.
    const sc = listRef.current
    if (sc && stick.current === 'end' && nearEnd.current) sc.scrollTop = sc.scrollHeight
    markFocusable()
  }
  // `reviewing` too: the question box is a new element each time the order sheet closes, and its height was lost
  // (a three-line draft came back as one clipped line until the next keystroke).
  useLayoutEffect(fitBox, [draft, reviewing])

  // THE PANEL'S FLOOR (page variant). The panel is as tall as the screen, and everything that is not the conversation (its
  // bar, the bag and order buttons, the starter questions, the question box and its counter) is fixed in height, so on a short screen the conversation was what was squeezed: a landscape phone, or a
  // small phone with something in the bag, left it 0-40px high and the panel (which clips) cut the question box off,
  // where no scrolling can reach it. The panel now never gets shorter than that chrome plus a readable conversation
  // (9rem): on a screen that is too short the PAGE scrolls instead. Measured from the elements, not guessed, because
  // the chrome changes with the bag, the order tray, the starters and the counter.
  const fitFloor = () => {
    const panel = panelRef.current
    const log = listRef.current
    if (!page || !panel) return
    if (!log) { panel.style.setProperty('--ai-floor', '0px'); return }
    let chrome = 0
    for (const el of panel.children) {
      if (el === log) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.position === 'absolute') continue
      chrome += el.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0)
    }
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    panel.style.setProperty('--ai-floor', `${Math.ceil(chrome + 9 * rem)}px`)
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(fitFloor, [log.length, busy, reviewing, lines.length, cart.count, draft.length >= 450])
  useEffect(() => {
    window.addEventListener('resize', fitFloor)
    document.fonts?.ready?.then(fitFloor).catch(() => {})
    return () => window.removeEventListener('resize', fitFloor)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // The first measurement is taken with whatever font is on screen at that
  // moment. The shop's Arabic and Latin faces arrive later, and the box kept
  // the old number: measured 64px at rest on a phone where one line is 48.
  // Re-measure when the fonts land and when the window changes shape (the
  // on-screen keyboard coming up changes the visual viewport, not the window).
  useEffect(() => {
    document.fonts?.ready?.then(fitBox).catch(() => {})
    window.addEventListener('resize', fitBox)
    window.visualViewport?.addEventListener('resize', fitBox)
    return () => {
      window.removeEventListener('resize', fitBox)
      window.visualViewport?.removeEventListener('resize', fitBox)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Escape closes it, and focus goes back where it came from — the panel is a
  // dialog, and a dialog you cannot leave by keyboard is a trap.
  useEffect(() => {
    if (page) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose({ focus: true }) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, page])

  // WHERE THE CARET GOES when a question is sent. `from` is the control that sent it: 'enter' (the key in the box),
  // 'button' (Send), 'chip' (a starter question), 'retry' (Try again) or 'voice' (the microphone).
  //   A mouse: back to the box, so a second question is one keystroke away.
  //   A finger: never back to the box (that re-opens the keyboard over the answer that was just asked for). If the
  //   keyboard is up it is put away (the focus goes to the conversation), so the thinking row and the answer are not
  //   behind it. A starter question and
  //   "Try again" are removed from the page by the send, and a control that disappears while it has the focus drops
  //   the focus on the page's body, which is where a screen reader's cursor is lost: the conversation takes it.
  // The focus is never put on the thinking row or on an answer: "thinking in focus" is the row brought into view
  // and one announcement, not the caret.
  const refocus = (from) => {
    if (from === 'voice') return
    if (fine()) { inputRef.current?.focus({ preventScroll: true }); return }
    if (from === 'chip' || from === 'retry') { listRef.current?.focus({ preventScroll: true }); return }
    // Moving the focus off the box is what puts the keyboard away; the conversation takes it, as it does for a removed
    // chip, so a screen reader's cursor is never left on the page's body.
    if (document.activeElement === inputRef.current && keyboardUp()) listRef.current?.focus({ preventScroll: true })
  }

  // `spoken` says the question arrived by microphone, which decides two things:
  // whether the answer is read back, and — the part browsers care about —
  // whether it is ALLOWED to be. Autoplay is gated on a user gesture, and the
  // mic tap is that gesture; a reply to a typed question has none, so it would
  // be silently blocked and look broken.
  // `again` = the "Try again" button under an answer that said the shop could not be reached: the same question goes
  // out once more. The question is already in the conversation, so it is not written a second time, and the sentence
  // that reported the failure is taken away (its replacement is on the way).
  // ONE question in the air, decided by a ref that is written in the same breath as the send (the `busy` state is a
  // render behind: the microphone's callback holds the send of the render in which it was tapped, and a question
  // typed after that tap went out beside the spoken one).
  const flying = useRef(false)
  async function send(text, opts) {
    const msg = (text ?? draft).trim()
    if (!msg) return
    // One question at a time, and the shopper is told so: Enter and Send do nothing visible while the first one is
    // being answered, which is a key press that was received and refused with no word to say so. The draft stays.
    if (flying.current) {
      // A spoken question has no box to stay in: its words are put into the box (after what is there), so the sentence
      // below is true for it too and the shopper can send them when the answer is in.
      if (opts?.from === 'voice') setDraft((d) => (d ? `${d} ${msg}` : msg).slice(0, 500))
      say(T.stillAnswering)
      return
    }
    flying.current = true
    nearEnd.current = true
    // In the handler of the tap or key itself: that is the only place a browser lets a page start its sound. A question
    // asked aloud is answered aloud, and nothing of ours plays over the voice.
    if (opts?.spoken) giveWay()
    else if (loud.current) { wake(); play('sent') }
    try { await ask(msg, opts) } finally { flying.current = false }
  }
  // the newest send, for callers that outlive a render (the speech recogniser)
  const sendNow = useRef(send)
  sendNow.current = send
  async function ask(msg, { spoken = false, again = false, from = 'enter' } = {}) {
    if (spoken) setHandsFree(true)
    // "Try again" leaves the box alone: the shopper may already be typing the next question in it.
    if (!again) setDraft('')
    refocus(from)
    // An answer still being uncovered is shown in full the moment the next question goes out.
    setRevealing(null)
    const mine = again ? null : line({ from: 'me', text: msg })
    setLog((l) => {
      const kept = again && l.length && l[l.length - 1].retry ? l.slice(0, -1) : l
      return mine ? [...kept, mine] : kept
    })
    setSlow(false)
    setStep(null)
    setBusy(true)
    say(T.thinking)
    const asked = nowMs()
    // ONE question in the air, and it can be withdrawn: by leaving the panel, or by the clock when the shop does not
    // come back at all (the failure sentence then, with "Try again").
    const going = typeof AbortController === 'function' ? new AbortController() : null
    request.current = going
    const giveUp = setTimeout(() => { try { going?.abort() } catch { /* already over */ } }, TIMEOUT)
    const still = setTimeout(() => { if (alive.current) { setSlow(true); say(T.stillThinking) } }, STILL_AFTER)
    // The reading of the shop's answer. Every branch ends in ONE line for the conversation; `retry` marks the ones
    // the same question can simply be asked again for.
    let answer
    try {
      const res = await fetch(`${phpBase()}/api.php?r=assistant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, lang, about: about.current }),
        signal: going?.signal,
      })
      // A body that is not JSON (an error page from the host) reads as null,
      // so a 5xx is still recognised by its status below.
      const d = await res.json().catch(() => null)
      // A 429 is the throttle, and it deserves its own sentence rather than
      // the generic failure — the shop is fine, the visitor is just fast.
      if (res.status === 429) answer = { text: T.tooFast, retry: msg }
      // A 5xx is the shop's own trouble: say so, and say what to do (wait, or call).
      else if (res.status >= 500) answer = { text: T.serverBusy, retry: msg }
      else if (!d?.reply) answer = { text: T.failed, retry: msg }
      // `auto` is consumed once, by the Speaker that renders for this message.
      // It is stamped on the message rather than read from state at play time
      // so that turning hands-free off does not retroactively silence a reply
      // that is already mid-sentence.
      // `q` is the question this answers: what a "not helpful" vote sends back (Rate below). `next` is what people usually ask
      // after an answer like this one (Next below).
      else {
        answer = { text: String(d.reply), data: d.data, speak: d.speak, auto: spoken || handsFree, q: msg, next: nextOf(d.next),
          lang: d.lang === 'ar' || d.lang === 'en' ? d.lang : lang, asked: lang, person: personOf(d, msg) }
        about.current = d.about && typeof d.about === 'object' ? d.about : { g: 1 }
      }
    } catch {
      // No connection on the device: the visitor can fix that, so say so
      // first. Otherwise /api is not reachable (or it never answered and the
      // clock withdrew the question): say so, and point at a human — the one
      // thing worse than no answer is a spinner that never resolves.
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      answer = { text: offline ? T.offline : T.failed, retry: msg }
    }
    clearTimeout(giveUp)
    clearTimeout(still)
    if (!alive.current) return
    // The thinking row is held for its least time, counted from the send (a slow answer is not held any longer).
    // THIS question's own `spoken`, not the hands-free state: that one never goes back to off, so one use of the
    // microphone would take the thinking step away from every typed question after it.
    const steps = !spoken && !answer.retry && !calm()
    const least = spoken ? THINK_MIN_SPOKEN : steps ? THINK_MIN : THINK_MIN_SHORT
    const wait = (until) => { const ms = until - (nowMs() - asked); return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : null }
    if (steps && nowMs() - asked < THINK_MIN - STEP_MIN) {
      await wait(STEP_AT)
      if (!alive.current) return
      // named after what came back, never guessed from the question
      const kind = answer.data?.kind
      setStep(kind === 'products' || kind === 'order' ? kind : 'info')
    }
    await wait(least)
    if (!alive.current) return
    const reply = line({ from: 'ai', ...answer })
    setLog((l) => [...l, reply])
    // The words are uncovered only where that helps. Not with "reduce motion"; not in a tab nobody is looking at;
    // not for a sentence that reports a failure (it is short, and it is news: it arrives whole with its button);
    // not after a spoken question (the answer is being read aloud).
    const hidden = typeof document !== 'undefined' && document.hidden
    setRevealing(calm() || hidden || answer.retry || spoken ? null : reply.id)
    setSlow(false)
    setStep(null)
    setBusy(false)
    // An answer that is typed has its taps and its last two notes from Reveal and finish(); the others get theirs here.
    if (answer.retry) { fx('failed'); rest() } else if (!spoken && calm()) { fx('answer'); rest() }
    // Heard once: the answer, and what stands under it. An answer that the shop's own voice is about to read is not
    // also handed to the screen reader (two voices at once); if that voice cannot play, the Speaker hands it over.
    if (!(answer.auto && answer.speak)) say(heardOf(reply), reply.lang)
  }
  const heardOf = (m) => {
    const cards = m.data?.kind === 'products' && Array.isArray(m.data.items) ? m.data.items.length : 0
    if (cards) return `${m.text} ${words(m).productsBelow(cards)}`
    if (m.data?.kind === 'order') return `${m.text} ${words(m).orderBelow}`
    return m.text
  }
  // The same for a line the panel says by itself (the microphone was refused): it is drawn and it is read out.
  const tell = (text) => { const m = line({ from: 'ai', text }); setLog((l) => [...l, m]); say(text) }
  // The answer is complete: its last word is in, or the shopper tapped it to see all of it.
  const finish = () => { setRevealing(null); fx('answer'); rest() }
  const typeAloud = (delays) => (loud.current ? typeSounds(delays) : null)
  // One vote on an answer: counted, and a "not helpful" one keeps the question for the owner. Fire and forget: a vote that
  // does not arrive is not worth an error in the conversation.
  const rate = (m, helpful) => {
    setLog((l) => l.map((x) => (x.id === m.id ? { ...x, rated: helpful } : x)))
    say(helpful ? T.rate.thanks : `${T.rate.sorry} ${T.rate.thanks}`)
    // The two buttons go; a keyboard that stood on one stays in the conversation.
    listRef.current?.focus({ preventScroll: true })
    fetch(`${phpBase()}/api.php?r=assistant_feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ helpful, question: m.q, answer: m.text, lang: m.lang ?? lang }),
      keepalive: true,
    }).catch(() => {})
  }
  const idle = !draft.trim()
  // LAYOUT 1222 (owner, 2026-12-22: "improve sporta ai layout"). Before the first question the panel is a welcome: the
  // mark, one line and the greeting in the middle of the room, the starter questions and the box under them. The same row
  // of the conversation, drawn differently; it becomes an ordinary answer bubble when a question goes out.
  const fresh = log.length < 2 && !busy
  // The first answer that came in another language than the page it was ASKED on. (Against the page's language of now, an
  // Arabic answer offered to switch the shop back to Arabic the moment the shopper had switched it to English.)
  const otherAt = log.find((m) => m.from === 'ai' && m.lang && m.lang !== lang && m.lang !== m.asked)?.id
  // Back to where the shopper came from when that was a page of this shop (the router keeps count in the history), else home.
  const goBack = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !(window.history.state?.idx > 0)) return
    e.preventDefault()
    navigate(-1)
  }
  // A tap on "Add to order" changes only the words on the button and the tray: it is said as well.
  const add = (p, size, qty) => {
    const had = lines.filter((l) => l.slug === p.slug).reduce((n, l) => n + l.qty, 0)
    addLine(p, size, qty)
    if (loud.current) { wake(); play('sent'); rest() }
    say(`${p.name}. ${T.order.inOrder(had + qty)}`)
  }

  return (
    <div
      ref={panelRef}
      role={page ? 'region' : 'dialog'}
      aria-modal={page ? undefined : 'false'}
      // The NAME, not the title: in English the title is written in Arabic script (it is the shop's name), and an
      // English voice cannot say it.
      aria-label={T.name}
      // On its own page the floor is low on purpose: with a tall one (28rem) the question box was pushed under the
      // fold of a 568px screen, and far under it on a phone held sideways.
      data-ai-page={page ? '' : undefined}
      className={page
        ? 'flex h-dvh min-h-[max(16rem,var(--ai-floor,0px))] w-full flex-col overflow-hidden bg-white dark:bg-slate-900'
        : 'fixed bottom-24 z-50 flex max-h-[70vh] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl end-4 dark:border-slate-700 dark:bg-slate-900'}
    >
      {/* THE BAR. On its own page it is all there is above the conversation: the way back to the shop, who is answering and
          what it is doing, the sound and the language. The sides of the bar follow the screen, not the column under it. */}
      <header className="ai-bar shrink-0 border-b border-slate-200 bg-ink dark:border-slate-700">
        <div className={`flex min-h-14 items-center gap-1 ${page ? 'px-2 sm:px-3' : GUTTER}`}>
          {page && (
            <Link to="/" onClick={goBack} aria-label={T.back} title={T.back}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white hover:text-brand-bright">
              <IconBack size={24} />
            </Link>
          )}
          <img src={MARK} alt="" width="192" height="192" className={`h-8 w-8 shrink-0 rounded-lg ${page ? '' : '-ms-1'}`} />
          <span className="ms-2 min-w-0 flex-1">
            <span lang={ar ? undefined : 'ar'} className="block text-[0.9375rem] font-bold leading-tight text-white">{T.title}</span>
            {/* What it is doing, the way a chat app says it under a name; the status line at the end of the panel carries the
                same for a screen reader. */}
            <span data-ai-state className={`block truncate text-xs leading-snug ${busy || revealing !== null ? 'text-brand-bright' : 'text-white/60'}`}>
              {busy ? `${T.thinking}…` : revealing !== null ? `${T.typing}…` : T.subtitle}
            </span>
          </span>
          <SoundButton on={sound} flip={flipSound} T={T} />
          {page && (
            <button type="button" onClick={toggle} aria-label={t.a11y.switchLang}
              className="flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm font-bold text-white/80 hover:text-brand-bright">
              <IconGlobe size={18} /> {lang === 'en' ? 'AR' : 'EN'}
            </button>
          )}
          {!page && (
            <button type="button" onClick={() => onClose({ focus: true })} aria-label={T.close}
              className="-me-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white/70 hover:text-white">
              <IconClose size={20} />
            </button>
          )}
        </div>
      </header>

      {reviewing ? (
        <OrderSheet
          lines={lines}
          setQty={setQty}
          remove={removeLine}
          onBack={() => setReviewing(false)}
        />
      ) : (
      <>

      {/* The conversation. Not a live region (see the status line at the end of the panel). It can take the focus:
          a keyboard reaches it with Tab and scrolls it with the arrow keys, and it is where the focus goes when the
          control that sent a question is removed by the send. `relative`, so offsets are measured from it (see pin);
          `overscroll` so reaching its end does not start scrolling the page behind it; no scroll anchoring, because
          the panel sets scrollTop itself. */}
      <div ref={listRef} data-ai-log role="group" aria-label={T.conversation} onScroll={watchEnd}
        className="relative flex-1 overflow-y-auto overscroll-contain py-5 [overflow-anchor:none]">
        {/* The rows have a box of their own: it is what the glide moves (the scroller itself is never transformed), and it is
            the column. The scroller is as wide as the window, so a wheel works wherever the pointer is. */}
        <div ref={rowsRef} data-ai-rows className={`relative ${COLUMN} ${fresh ? 'flex min-h-full flex-col justify-end pb-3' : 'space-y-4'}`}>
        {log.map((m, i) => {
          const typing = m.id === revealing
          if (m.from === 'me') {
            return (
              <div key={m.id} data-ai-row="me" className="ai-in text-end">
                {/* Who is speaking, for a reader that cannot see which side the bubble is on. OUTSIDE the bubble:
                    measured, an English word at the start of an Arabic dir="auto" bubble turns the bubble ltr. */}
                <span className="sr-only">{T.you}: </span>
                {/* `whitespace-pre-wrap` because the box takes more than one
                    line: a question typed over three lines is shown as it was
                    written, not folded into one. `break-words` keeps an order
                    number or a link inside the bubble, and dir="auto" lets an
                    English order number in an Arabic conversation (and the reverse)
                    align by its own text rather than by the page. The fill is the
                    logo's own orange (bg-brand-bright is the older, darker one). */}
                <div dir="auto" data-ai-mine className="inline-block max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-ee-md bg-brand-bright px-4 py-3 text-start text-[0.9375rem] leading-relaxed text-ink sm:max-w-[min(75%,36rem)]">
                  {m.text}
                </div>
              </div>
            )
          }
          if (fresh) {
            return (
              <div key={m.id} data-ai-row="ai" data-ai-welcome className="flex flex-col items-center text-center">
                {/* The mark goes first when the room is short: the words are what must be read. */}
                <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-ink ring-1 ring-white/10 [@media(max-height:640px)]:hidden">
                  <img src={MARK} alt="" width="192" height="192" className="h-14 w-14" />
                </span>
                <p className="text-2xl font-black leading-tight text-slate-900 sm:text-3xl dark:text-white">{T.welcome}</p>
                <span className="sr-only">{T.name}: </span>
                <div dir={ar ? 'rtl' : 'ltr'} data-ai-bubble className="mt-2 max-w-[26rem] text-[0.9375rem] leading-relaxed text-slate-600 dark:text-slate-300">
                  {T.greeting}
                </div>
              </div>
            )
          }
          return (
            <div key={m.id} data-ai-row="ai">
              <div className="flex items-end gap-2">
                <Mark />
                <div className="min-w-0 flex-1">
                  <span className="sr-only">{T.name}: </span>
                  {/* The direction of the ANSWER'S language, not dir="auto": an Arabic answer that begins with an order
                      number or "KNET" would be laid out left to right with its full stop at the wrong end. While its words are being uncovered a tap on the answer shows
                      all of it at once. From 640px the line is capped at 36rem: on a wide screen an uncapped bubble
                      was 110 characters a line. */}
                  <div dir={rtl(m) ? 'rtl' : 'ltr'} lang={m.lang} data-ai-bubble onClick={typing ? (e) => { if (!selectedIn(e.currentTarget)) finish() } : undefined}
                    className="inline-block max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-es-md bg-slate-100 px-4 py-3 text-start text-[0.9375rem] leading-relaxed text-slate-800 sm:max-w-[min(75%,36rem)] dark:bg-slate-800 dark:text-slate-100">
                    {typing ? <Reveal text={m.text} rtl={rtl(m)} onDone={finish} onType={typeAloud} /> : m.text}
                  </div>
                </div>
              </div>
              {/* Text and the order card keep the answer's 36rem line; product cards take the width, two to a row. */}
              <div data-ai-under className={`${m.data?.kind === 'products' ? 'sm:ms-9' : 'sm:ms-9 sm:max-w-[min(100%,36rem)]'}${typing ? ' ai-after' : ''}`}
                style={typing ? { '--after': `${revealPlan(unitsOf(m.text, rtl(m))).total}ms` } : undefined}>
                {m.speak && <Speaker text={m.text} sig={m.speak} lang={m.lang ?? lang} T={T} auto={m.auto} onSilent={() => say(heardOf(m), m.lang)}
                  onAutoUsed={() => setLog((l) => l.map((x) => (x.id === m.id && x.auto ? { ...x, auto: false } : x)))} />}
                {/* Only under the LAST line, and never while a question is on its way: an old failure is not something
                    to ask again about, and two questions in the air would answer each other. */}
                {m.retry && i === log.length - 1 && !busy && (
                  <div>
                    <button type="button" data-ai-retry onClick={() => send(m.retry, { again: true, from: 'retry' })}
                      className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800 hover:border-brand-bright dark:border-slate-600 dark:text-slate-100">
                      <IconRetry size={16} />
                      {T.retry}
                    </button>
                  </div>
                )}
                {(m.data?.kind === 'order' || m.data?.kind === 'products') && (
                  <div dir={rtl(m) ? 'rtl' : 'ltr'} lang={m.lang}>
                    {m.data.kind === 'order' ? <OrderCard d={m.data} T={words(m)} ar={rtl(m)} />
                      : <ProductRow items={m.data.items} T={words(m)} ar={rtl(m)} lines={lines} onAdd={add} />}
                  </div>
                )}
                {/* The answer sends the shopper to a person: the way there is a tap, not a number to copy. */}
                {m.person && (
                  <a data-ai-person href={m.person} target="_blank" rel="noopener noreferrer" lang={m.lang} dir={rtl(m) ? 'rtl' : 'ltr'}
                    className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-bright px-4 py-2 text-sm font-bold text-ink">
                    <IconWhatsApp size={18} />
                    {words(m).rate.whatsapp}
                  </a>
                )}
                {/* Only under the latest answer. Their place is held while the words are being uncovered (.ai-after), so showing
                    them moves nothing: drawn after them they pushed the end of the answer under the question box. */}
                {i === log.length - 1 && !busy && m.next?.length > 0 && <Next asks={m.next} T={T} lang={m.lang} rtl={rtl(m)} onAsk={(q) => send(q, { from: 'chip' })} />}
                {/* The shopper writes in the other language: the whole shop can follow, once offered. */}
                {m.id === otherAt && i === log.length - 1 && !busy && (
                  <button type="button" data-ai-switch lang={m.lang} dir={rtl(m) ? 'rtl' : 'ltr'} onClick={() => { toggle(); listRef.current?.focus({ preventScroll: true }) }}
                    className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-1 text-[0.8125rem] font-semibold text-brand-bright underline underline-offset-4">
                    <IconGlobe size={16} />
                    {words(m).showIn}
                  </button>
                )}
                {m.q && i === log.length - 1 && !busy && <Rate m={m} T={T} onRate={rate} />}
              </div>
            </div>
          )
        })}
        {/* THINKING, in the place the answer will take: the word, and the four dots lighting one after another. The
            row is for the eye (the word for a screen reader is in the status line). No dir of its own: an element
            with dir="auto" and no text resolves left to right, and this one follows the page. Without motion the
            four dots simply stand there, which is still a visible "it is working". */}
        {busy && (
          <div data-ai-thinking aria-hidden="true" className="ai-in flex items-end gap-2">
            <Mark />
            <div className="ai-think inline-flex min-h-11 items-center rounded-2xl rounded-es-md bg-slate-100 px-4 py-3 text-[0.9375rem] font-semibold leading-relaxed text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {/* the dots stand on the line of the word, the way "...." is written after it */}
              <span className="inline-flex items-baseline gap-1.5">
                <span key={slow ? 'still' : step ?? 'think'} data-ai-thinking-word className="ai-think-word">
                  {slow ? T.stillThinking : step ? T.steps[step] : T.thinking}
                </span>
                <Dots />
              </span>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* The bag bar — the AI's route to a completed order. It fills the REAL
          cart (same store the whole shop uses) and hands off to the normal,
          fully-validated checkout, where the server prices every line and
          collects the address and payment. This tray is the bag route; the
          order sheet (AssistantOrder) is the other route, and it sends the
          order only through startCheckout() with the total the shopper saw.
          The server prices every line itself either way. */}
      {lines.length > 0 && (
        <div className={`py-1.5 ${COLUMN}`}>
          <button ref={trayRef} type="button" onClick={() => setReviewing(true)}
            className="btn btn-primary flex min-h-[44px] w-full items-center justify-center gap-2 py-2 text-sm">
            {t.assistant.order.review} · {lines.reduce((n, l) => n + l.qty, 0)}
          </button>
        </div>
      )}

      {cart.count > 0 && (
        <div className={`py-1.5 ${COLUMN}`}>
          <button type="button" onClick={() => { onClose(); navigate('/checkout') }}
            className="btn btn-primary flex min-h-11 w-full items-center justify-center gap-2 py-2 text-sm">
            {T.reviewBag.replace('{n}', cart.count)}
          </button>
        </div>
      )}

      {/* The starters exist because an empty box invites nothing. They are the
          four questions the shop is actually asked. Two to a row on a phone, each
          as wide as its half and 44px tall, so the four read as one block and none
          is a sliver beside a long one. */}
      {fresh && (
        <div className={`grid grid-cols-2 gap-2.5 pb-1 sm:grid-cols-4 ${COLUMN}`}>
          {(T.categories || []).map((c) => (
            <button key={c.label} type="button" onClick={() => send(c.q, { from: 'chip' })}
              className="inline-flex min-h-14 items-center justify-center rounded-2xl border-[1.5px] border-brand-bright bg-brand-bright/15 px-2 py-3 text-center text-sm font-extrabold leading-snug text-slate-900 transition-colors hover:bg-brand-bright hover:text-ink dark:text-slate-50">
              {c.label}
            </button>
          ))}
        </div>
      )}
      {fresh && (
        <div className={`grid grid-cols-2 auto-rows-fr gap-2.5 pb-1 sm:grid-cols-4 ${COLUMN}`}>
          {T.starters.map((s) => (
            <button key={s} type="button" onClick={() => send(s, { from: 'chip' })}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 px-3 py-2.5 text-center text-[0.8125rem] font-semibold leading-snug text-slate-800 transition-colors hover:border-brand-bright hover:text-brand-bright dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
              {s}
            </button>
          ))}
        </div>
      )}

      {/* ONE box: the question, the microphone and Send share a single frame, and the frame is what lights up when the
          caret is in it (index.css, AI COMPOSER 1222). It was three boxes side by side.
          The row is its own flex box and the character count sits UNDER it, not
          inside the box's flex child: while the count was in that child it made
          the child taller than the box, and `items-end` then dropped the Mic and
          Send buttons ~20px below the box they belong to, exactly when the
          shopper was at 450 characters and most likely to reach for Send. */}
      <form onSubmit={(e) => { e.preventDefault(); send(undefined, { from: 'button' }) }}
        className={`pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3 ${COLUMN}`}>
        <div data-ai-box className="flex items-end gap-1 rounded-2xl border border-slate-300 bg-white p-1 dark:border-slate-600 dark:bg-slate-800">
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            // Enter sends, because this is a conversation and not a form:
            // every chat the shopper already uses works this way. Shift+Enter
            // makes a new line for the rare long question; Ctrl/Cmd+Enter sends
            // as well, which is what those keys do in a chat (returning early on
            // them would make the key do nothing at all, since a textarea has no
            // default action for it).
            // `isComposing` is the guard a Japanese or Chinese keyboard needs:
            // Enter there CHOOSES a candidate word, and sending on it would cut
            // the sentence in half mid-word. WebKit fires `compositionend`
            // before that keydown, so the word is already in `value` by then and
            // nothing is lost; `keyCode === 229` is the conventional second
            // signal for the browsers that do not set `isComposing` in time.
            onKeyDown={(e) => {
              if (e.nativeEvent?.isComposing || e.nativeEvent?.keyCode === 229) return
              if (e.key !== 'Enter' || e.shiftKey) return
              e.preventDefault()
              send(undefined, { from: 'enter' })
            }}
            maxLength={500}
            // NOT a plain `dir="auto"`: HTML resolves auto-directionality on a
            // form control from its VALUE, and an EMPTY value falls back to ltr
            // rather than to the page. Measured in Chromium on the Arabic page:
            // `direction: ltr` with the attribute, `rtl` without it. So every
            // open of the panel in the shop's default language drew the Arabic
            // placeholder against the left edge with its ellipsis at the wrong
            // end and the caret on the left, then flipped on the first letter.
            // Follow the page while the box is empty, and hand over to `auto`
            // once there is text, which is the case it was added for: an English
            // question typed into the Arabic-default page (most of Kuwait's
            // market shops in English) still lays out as English.
            dir={draft ? 'auto' : (ar ? 'rtl' : 'ltr')}
            enterKeyHint="send"
            autoComplete="off"
            autoCapitalize="sentences"
            aria-describedby={draft.length >= 450 ? 'sporta-ai-left' : undefined}
            placeholder={T.placeholderShort || T.placeholder}
            aria-label={T.placeholder}
            // `resize-none` because the height is ours to decide (it follows
            // the text); 16px type, so iOS does not zoom the page on focus.
            // No min-height: `scrollHeight` counts it, so a 44px floor made
            // every empty box 44px + its own padding (measured 64px at rest on
            // a phone). One line of 16px type with py-3 is 46px on its own,
            // which is the tap target anyway. The px cap matches MAX_BOX
            // exactly; the page's rem scales with the viewport, so 7.5rem
            // would not. The placeholder is the panel's own muted grey: the
            // browser's half-transparent one read 4.4:1 here.
            className="block min-w-0 max-h-[120px] w-full flex-1 resize-none overflow-y-auto rounded-xl border-0 bg-white px-3 py-3 text-base leading-snug placeholder:text-[#9aa3ae] placeholder:opacity-100 dark:bg-slate-800 dark:text-white"
          />
        {/* Typing gives the text the whole width of the frame: the microphone is hidden (not unmounted, so a
            dictation in progress keeps its state) while the box holds something to send. The 'contents' display
            keeps the row exactly as it was when the box is empty. */}
        <div className={idle ? 'contents' : 'hidden'}>
          <Mic lang={lang} T={T} disabled={busy}
               onHeard={(heard) => sendNow.current(heard, { spoken: true, from: 'voice' })}
               onDenied={() => tell(T.micDenied)} />
        </div>
        {/* Send is a square with an arrow at every width, inside the frame; the word is its name. With nothing to send it
            is grey, not a half-faded orange.
            `aria-disabled`, never the `disabled` attribute: a button that is switched off while it has the focus
            drops the focus on the page's body (measured after a tap on Send), and that is where a screen reader's
            cursor is lost. It still looks off and still does nothing: send() returns early. */}
        <button type="submit" aria-disabled={busy || idle} aria-label={T.send}
          className="flex h-[2.875rem] w-[2.875rem] shrink-0 items-center justify-center rounded-xl bg-brand-bright text-ink transition-colors aria-disabled:cursor-default aria-disabled:bg-white/10 aria-disabled:text-slate-300">
          <IconArrowUp size={20} stroke={2.25} />
        </button>
        </div>
        {/* The cap was silent: at 500 characters the keyboard simply stopped
            working, with nothing on screen to say why. The count appears for
            the last 50 and is read out when focus is in the box. */}
        {draft.length >= 450 && (
          <p id="sporta-ai-left" className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {draft.length >= 500 ? T.charsFull : T.charsLeft(500 - draft.length)}
          </p>
        )}
      </form>
      </>
      )}

      {/* WHAT A SCREEN READER HEARS FROM THE CONVERSATION, and nothing in the conversation itself is a live region (the
          dots, the words coming in and the rows are not): the thinking word when a question goes out, then the complete
          answer, once each. The one other live thing in the panel is a product card's own quantity count, which says the
          new number when the shopper presses - or +. `polite`, not `assertive`: it must not interrupt
          someone mid-sentence. The line is always in the page and only its text is replaced (a live region that is
          itself new is not announced reliably); the text's node is new every time (its key is the count), so an
          answer that is word for word the one before it is still announced. LAST in the panel and emptied after a
          few seconds: a reader walking the panel from the top must not meet the last answer before the greeting. */}
      <div data-ai-status role="status" aria-live="polite" className="sr-only">
        {said.text ? <span key={said.n} lang={said.lang}>{said.text}</span> : null}
      </div>
    </div>
  )
}

// The Sporta mark beside the assistant's lines. From 640px only: on a phone 36px of every row is worth more as text.
// "Was this helpful?" under the latest answer. After a vote it says thank you, and a "not helpful" one offers a person.
function Rate({ m, T, onRate }) {
  const R = T.rate
  if (m.rated !== undefined) {
    return (
      <p data-ai-rate className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-slate-500 dark:text-slate-400">
        <span>{m.rated ? R.thanks : `${R.sorry} ${R.thanks}`}</span>
        {!m.rated && (
          <a href={`https://wa.me/96522091914?text=${encodeURIComponent(m.q)}`} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-semibold text-brand-bright underline">{R.whatsapp}</a>
        )}
      </p>
    )
  }
  const button = 'grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-brand-bright dark:text-slate-400 dark:hover:bg-slate-800'
  return (
    <div data-ai-rate className="mt-1 flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400">
      <span className="me-1">{R.ask}</span>
      <button type="button" aria-label={R.yes} onClick={() => onRate(m, true)} className={button}><Thumb /></button>
      <button type="button" aria-label={R.no} onClick={() => onRate(m, false)} className={button}><Thumb down /></button>
    </div>
  )
}

// WHATSAPP, WITH THE QUESTION ALREADY WRITTEN. An answer that ends with a person (a complaint, a cancellation, two questions in a row
// that were not understood) names the shop's number, and the number in the answer is the one the owner set.
const personOf = (d, q) => {
  const n = ['contact', 'cancel'].includes(d.intent) ? String(d.reply).match(/\+?965[\s-]?\d{4}[\s-]?\d{4}/)?.[0].replace(/\D/g, '') : null
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(q)}` : null
}

// The questions the shop says usually come next, as taps. Only text, short, and at most four: whatever arrives is a question the
// shopper could have typed, and it is sent the same way.
const nextOf = (v) => (Array.isArray(v) ? v.filter((q) => typeof q === 'string' && q.trim() && q.length <= 80).slice(0, 4) : [])
function Next({ asks, T, lang, rtl, onAsk }) {
  return (
    <div data-ai-next role="group" aria-label={T.next} dir={rtl ? 'rtl' : 'ltr'} className="mt-3 flex flex-wrap gap-2">
      {asks.map((q) => (
        <button key={q} type="button" lang={lang} onClick={() => onAsk(q)}
          className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-4 py-2 text-start text-[0.8125rem] font-semibold leading-snug text-slate-800 transition-colors hover:border-brand-bright hover:text-brand-bright dark:border-slate-700 dark:text-slate-100">
          {q}
        </button>
      ))}
    </div>
  )
}

// Sound effects on or off. A switch with one name: the crossed speaker and `aria-pressed` say which it is.
function SoundButton({ on, flip, T }) {
  return (
    <button type="button" data-ai-sound aria-pressed={on} aria-label={T.sound} title={T.sound} onClick={flip}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white/80 hover:text-brand-bright">
      {on ? <IconVolume size={20} /> : <IconVolumeOff size={20} />}
    </button>
  )
}

function Thumb({ down }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={down ? { transform: 'rotate(180deg)' } : undefined}>
      <path d="M7 10v10H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3Zm0 0 4-7a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.4l-1.4 7a2 2 0 0 1-2 1.6H7" />
    </svg>
  )
}

function Mark() {
  return <img src={MARK} alt="" width="192" height="192" className="hidden h-7 w-7 shrink-0 rounded-lg sm:block" />
}

// "....": four dots beside the word in the thinking row. They light one after another and STAY lit, the way a line
// of dots is typed, then go out in the same order and start again. Empty boxes, never the characters: a typed "...."
// (and one written by the stylesheet) is handed to a screen reader and lands in copied text. No direction of their
// own, so in Arabic the first to light is the right-most, next to the word. The movement is in the stylesheet
// (index.css, SPORTA AI REPLY 1218) and is off with "reduce motion".
function Dots() {
  return (
    <span aria-hidden="true" data-ai-dots className="ai-dots">
      {[0, 1, 2, 3].map((k) => <span key={k} className="ai-dot" style={{ '--k': k }} />)}
    </span>
  )
}

// THE ANSWER, UNCOVERED WORD BY WORD. Every piece is in the page from the first frame (so the bubble is as large as
// it will be and the text can be selected whole); each one is a plain inline span that is transparent until its own
// delay `--d` has passed, and that is all the stylesheet's doing: this component writes nothing to the page while the
// answer comes in. If the script stopped right after this was drawn, the words would still all arrive.
//
// The spans must stay PLAIN: no inline-block, no direction, no isolate, no transform. Each of those was measured to
// reorder mixed Arabic and Latin text (the size list reversed, the halves of the phone number swapped places).
//
// Two things are done once, before the first paint:
//   THE TWIN. Pieces in spans do not always wrap exactly like the same words in one piece of text (5 of 5,894
//   answer-and-width pairs measured a line taller, from sub-pixel differences). Taking the spans away at the end
//   would then make the bubble a line shorter and move everything under it. So the same words are laid out once as
//   plain text beside the bubble, and if the two do not have the same size the answer is simply shown.
//   THE TAIL. "...." stands ahead of the words: on the place of the next piece that is still hidden, never on a
//   piece that can already be read (it is hidden for a step where that cannot be had), never outside the bubble.
//   Every place is measured here and handed to ONE animation that steps through them at the pieces' own delays.
// `onDone` puts the plain answer back: when the last piece is in, when the tab is hidden, when the bubble changes
// size (the places measured for the tail are stale then), or at once when there is nothing to uncover.
// `onType` is handed the moments the pieces start (for the taps that go with them) and returns what stops them.
function Reveal({ text, rtl, onDone, onType }) {
  const units = useMemo(() => unitsOf(text, rtl), [text, rtl])
  const plan = useMemo(() => revealPlan(units), [units])
  const box = useRef(null)
  const tail = useRef(null)
  const done = useRef(onDone)
  done.current = onDone
  const type = useRef(onType)
  type.current = onType
  // The answer is shown in full by taking the effect off the words that are already in the page, not by swapping them
  // for one piece of text, while some of it is selected: a swap destroys the selection (and the place of a screen
  // reader's cursor inside it). The plain text comes back when the next question goes out or the bubble is tapped.
  const [settled, setSettled] = useState(false)

  useLayoutEffect(() => {
    const el = box.current
    const bubble = el?.closest('[data-ai-bubble]')
    const end = () => { if (bubble && selectedIn(bubble)) setSettled(true); else done.current?.() }
    if (!el || !bubble || units.length < MIN_UNITS) { end(); return undefined }

    const twin = bubble.cloneNode(false)
    twin.removeAttribute('data-ai-bubble')
    twin.setAttribute('aria-hidden', 'true')
    twin.style.visibility = 'hidden'
    twin.style.pointerEvents = 'none'
    twin.textContent = text
    bubble.parentNode.appendChild(twin)
    const same = Math.abs(twin.offsetHeight - bubble.offsetHeight) < 1
      && Math.abs(twin.offsetWidth - bubble.offsetWidth) < 1
    twin.remove()
    if (!same) { end(); return undefined }

    let steps = null
    try { steps = tailSteps(el, tail.current, plan.delays, rtl) } catch { /* no tail: the words still come in */ }
    const still = type.current?.(plan.delays)
    const timer = setTimeout(end, plan.total + 60)
    const onHide = () => { if (document.hidden) end() }
    document.addEventListener('visibilitychange', onHide)
    const w = bubble.offsetWidth
    const h = bubble.offsetHeight
    const watch = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
        if (Math.abs(bubble.offsetWidth - w) > 1 || Math.abs(bubble.offsetHeight - h) > 1) end()
      })
      : null
    watch?.observe(bubble)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onHide)
      watch?.disconnect()
      still?.()
      try { steps?.cancel() } catch { /* already over */ }
    }
  }, [units, plan, text, rtl])

  return (
    <span ref={box} data-ai-reveal className={settled ? 'ai-reveal ai-settled' : 'ai-reveal'}>
      {units.map((u, i) => <span key={i} className="ai-word" style={{ '--d': `${plan.delays[i]}ms` }}>{u}</span>)}
      <span ref={tail} aria-hidden="true" className="ai-tail"><i /><i /><i /><i /></span>
    </span>
  )
}

// Where "...." stands at each step, and the animation that takes it there. While piece i comes in, the dots are at the
// START of piece i+1: the left edge of its first line in an English answer, the right edge in an Arabic one (a piece
// that wraps has several boxes, and one that holds both scripts has them out of order, so the edge is read from the
// boxes on its first line, not from the first box). Kept inside the text; and if that place would put the dots over a
// piece that is already shown, they are hidden for that step. Returns the running animation, or null.
function tailSteps(el, dots, delays, rtl) {
  if (!dots || typeof dots.animate !== 'function') return null
  const words = [...el.querySelectorAll(':scope > .ai-word')]
  const n = words.length
  const span = delays[n - 1]
  if (n < 2 || !(span > 0)) return null
  const b = el.getBoundingClientRect()
  const boxes = words.map((s) => [...s.getClientRects()].filter((r) => r.width > 0 && r.height > 0))
  const w = dots.offsetWidth
  const frames = []
  let line = 0
  for (let i = 0; i < n - 1; i += 1) {
    const next = boxes[i + 1]
    let x = 0
    let y = 0
    let shown = next.length > 0
    if (shown) {
      const top = Math.min(...next.map((r) => r.top))
      const first = next.filter((r) => r.top - top < 3)
      const edge = rtl ? Math.max(...first.map((r) => r.right)) : Math.min(...first.map((r) => r.left))
      x = Math.max(0, Math.min(rtl ? edge - b.left - w : edge - b.left, b.width - w))
      y = top - b.top
      if (!line) line = first[0].height
      const l = b.left + x
      const t = top
      for (let k = 0; k <= i && shown; k += 1) {
        for (const r of boxes[k]) {
          const across = Math.min(l + w, r.right) - Math.max(l, r.left)
          const down = Math.min(t + first[0].height, r.bottom) - Math.max(t, r.top)
          if (across > 1 && down > 1) { shown = false; break }
        }
      }
    }
    frames.push({
      transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`,
      opacity: shown ? 1 : 0,
      offset: Math.min(1, delays[i] / span),
      easing: 'steps(1, end)',
    })
  }
  frames.push({ transform: frames[frames.length - 1].transform, opacity: 0, offset: 1 })
  // as tall as a line of the answer, with the dots lifted to where a full stop sits (a fifth of the line above its foot)
  dots.style.height = `${Math.round(line)}px`
  dots.style.paddingBottom = `${Math.round(line * 0.2)}px`
  return dots.animate(frames, { duration: span, fill: 'both' })
}

// The speaker button.
//
// It appears only when the server sent a `speak` signature, i.e. only when a
// voice is actually configured on this installation. No signature, no button —
// rather than a button that plays silence and looks broken.
//
// The audio is fetched by URL, not by XHR, so the browser's HTTP cache holds
// it: the shop's fixed answers (delivery, returns, payment) are the same mp3
// every time and are paid for once, upstream and downstream both.
// `auto` plays it the moment it arrives — the hands-free half of a call. It is
// only ever set on a reply to a SPOKEN question, because that is the only case
// where a user gesture exists for the browser's autoplay policy to be satisfied
// by. Set it on a typed reply and the play() promise rejects: no sound, no
// error the visitor can see, and a feature that looks broken on some browsers
// and not others.
// The draft in this tab's sessionStorage. Unreadable or missing: an empty order, never an error.
const ORDER_KEY = 'sporta.ai.order'
function readOrderDraft() {
  try { return cleanLines(JSON.parse(window.sessionStorage.getItem(ORDER_KEY) || '[]')) } catch { return [] }
}
function writeOrderDraft(lines) {
  try {
    if (lines.length) window.sessionStorage.setItem(ORDER_KEY, JSON.stringify(lines))
    else window.sessionStorage.removeItem(ORDER_KEY)
  } catch { /* private window: the draft lasts as long as the panel */ }
}

function Speaker({ text, sig, lang, T, auto = false, onSilent, onAutoUsed }) {
  const ref = useRef(null)
  const handed = useRef(false)
  const [playing, setPlaying] = useState(false)

  // Stop when the panel closes or the message scrolls out of existence. An
  // Arabic sentence still talking after the window is shut is a bug people
  // remember.
  useEffect(() => () => ref.current?.pause(), [])

  function toggle() {
    if (playing) { ref.current?.pause(); setPlaying(false); return }
    const url = `${phpBase()}/api.php?r=say&lang=${lang}`
      + `&v=${sig}&t=${encodeURIComponent(text)}`
    const a = ref.current ?? new Audio(url)
    ref.current = a
    a.onended = () => setPlaying(false)
    // A 403/502 from the voice endpoint must not become a broken-looking chat.
    // The words are already on screen; losing the audio loses nothing.
    a.onerror = () => { setPlaying(false); ref.current = null }
    // play() rejects when the browser blocks it or the file cannot be fetched: drop the element so the next press builds
    // a fresh one (a dead Audio would otherwise be "played" again for ever).
    a.play().then(() => setPlaying(true)).catch(() => {
      setPlaying(false)
      ref.current = null
      // An answer that was to be read aloud by itself was not handed to the screen reader (two voices at once). The
      // voice did not start, so it is handed over now, once.
      if (auto && !handed.current) { handed.current = true; onSilent?.() }
    })
  }

  // Once, on arrival. The empty-ish dependency list is deliberate: re-running
  // this on every render would restart the sentence each time the panel
  // re-renders, which it does on every keystroke in the box below.
  // The message is told that its voice has been used, so a remount (the order sheet closing puts the conversation
  // back on the page) does not start the sentence again.
  useEffect(() => { if (auto) { onAutoUsed?.(); toggle() } }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={playing ? T.stopAudio : T.listen}
      className="mt-1 flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:text-brand-bright dark:text-slate-300"
    >
      {playing ? <IconStop size={18} /> : <IconVolume size={18} />}
    </button>
  )
}

// The microphone — the caller's half of the call.
//
// ON-DEVICE, AND THAT IS THE WHOLE ARGUMENT. The browser's own SpeechRecognition
// does the transcription; no audio is uploaded, the shop pays nothing per
// utterance, and there is no third party in the path holding a recording of a
// customer reading out an order number. A server-side speech-to-text endpoint
// would be all three of those problems at once, and — exactly like the text-to-
// speech seam next door — an open audio-upload endpoint billed to this shop.
//
// IT RENDERS NOTHING WHERE IT DOES NOT WORK. Firefox has no SpeechRecognition
// at all. A mic button that is present and dead is worse than no mic button:
// the visitor taps it, nothing happens, and they conclude the shop is broken
// rather than that their browser lacks a feature they never knew about.
//
// ar-KW, not ar: dialect matters to recognition as much as it does to the
// voice. "وين طلبي" is not Modern Standard Arabic and is the actual sentence
// people say.
function Mic({ lang, T, disabled, onHeard, onDenied }) {
  const [listening, setListening] = useState(false)
  const ref = useRef(null)

  const Rec = typeof window !== 'undefined'
    && (window.SpeechRecognition || window.webkitSpeechRecognition)

  // Stop the moment the panel goes away. A recogniser left running holds the
  // microphone open, and the browser shows a recording indicator for a page
  // that is no longer listening to anything.
  useEffect(() => () => { try { ref.current?.abort() } catch { /* already gone */ } }, [])

  if (!Rec) return null

  function toggle() {
    if (listening) { try { ref.current?.stop() } catch { /* mid-teardown */ } return }
    // Off while a question is on its way. Checked here because the button is `aria-disabled`, not `disabled`: a
    // button switched off while it has the focus drops the focus on the page's body.
    if (disabled) return

    const r = new Rec()
    ref.current = r
    r.lang = lang === 'ar' ? 'ar-KW' : 'en-US'
    // One question at a time. `continuous` would keep the mic open through the
    // reply and hear the shop's OWN VOICE as the next question — a loop that
    // costs money on every turn and never ends on its own.
    r.continuous = false
    r.interimResults = false
    r.maxAlternatives = 1

    r.onresult = (e) => {
      const said = e.results?.[0]?.[0]?.transcript?.trim() ?? ''
      if (said) onHeard(said)
    }
    r.onerror = (e) => {
      setListening(false)
      // A refused permission is a decision, and it deserves a sentence. The
      // rest — 'no-speech', 'aborted', a network blip — is noise: the visitor
      // simply says nothing, and the box below still takes typing.
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') onDenied()
    }
    r.onend = () => setListening(false)

    try { r.start(); setListening(true) } catch { setListening(false) }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-disabled={disabled && !listening}
      aria-label={listening ? T.listening : T.speak}
      aria-pressed={listening}
      className={`flex h-[2.875rem] w-[2.875rem] shrink-0 items-center justify-center rounded-xl aria-disabled:cursor-default aria-disabled:opacity-40 ${
        listening
          ? 'bg-brand-bright text-ink motion-safe:animate-pulse'
          : 'text-slate-600 hover:text-brand-bright dark:text-slate-300'}`}
    >
      <IconMic size={20} />
    </button>
  )
}

// The order, as a card rather than a sentence. A tracking number and a state
// are things people scan for, and a paragraph makes them read.
function OrderCard({ d, T, ar }) {
  const stage = T.stages[d.stage] ?? d.stage
  return (
    <div className="mt-3 rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-700">
      <div className="font-mono font-bold">{d.track}</div>
      <dl className="mt-2 grid grid-cols-2 gap-1 text-slate-600 dark:text-slate-300">
        <dt>{T.amount}</dt><dd className="text-end font-semibold tabular-nums">{formatKWD(Number(d.amount), ar ? 'ar' : 'en')}</dd>
        <dt>{T.payment}</dt><dd className="text-end font-semibold">{d.paid ? T.paid : T.unpaid}</dd>
        <dt>{T.stageLabel}</dt><dd className="text-end font-semibold">{stage}</dd>
      </dl>
      <Link to={`/track?id=${d.track}`} className="mt-2 inline-flex min-h-11 items-center font-semibold text-brand-bright">{T.viewOrder}</Link>
    </div>
  )
}

// THE PRODUCT CARDS. Each one is the shop's own card in small: the photograph the shop shows, the name (a link to the
// product page), the price with the sale price struck through, the brand, the description and the fabric the owner wrote, and
// the sizes that have stock. "Order" puts the piece in the order being taken (AssistantOrder.jsx); nothing is ordered here.
function ProductRow({ items, T, ar, lines, onAdd }) {
  return (
    // A grid of cards, two to a row at every width: the photo sits on top of each card (4:5, whole photo), so the
    // pictures read as a shop window. One column on a phone was a list of text rows with a small photo beside them.
    <div className="mt-3 grid grid-cols-2 items-stretch gap-2.5">
      {items.map((p) => <ProductCard key={p.slug} p={p} T={T} ar={ar} lines={lines} onAdd={onAdd} />)}
    </div>
  )
}

function ProductCard({ p, T, ar, lines, onAdd }) {
  const O = T.order
  const [size, setSize] = useState(null)
  const [image, setImage] = useState(p.image || null)
  const sizes = Array.isArray(p.sizes) ? p.sizes : []
  const inOrder = lines.filter((l) => l.slug === p.slug).reduce((n, l) => n + l.qty, 0)
  const soldOut = p.buyable === false
  const needsSize = !!p.has_sizes
  const canAdd = !soldOut && (!needsSize || !!size)
  const price = Number(p.price_kwd ?? p.price)

  const to = p.url || `/product/${p.slug}`
  // Material and sizes get their own lines (the product page's own words: "Material / الخامة"), so a shopper reads them
  // without tapping; the size buttons below still pick the size.
  const meta = [p.brand].filter(Boolean).join(' · ')
  const material = p.fabric ? `${ar ? 'الخامة: ' : 'Material: '}${p.fabric}` : ''
  const sizeLine = needsSize && sizes.length > 0 && !soldOut ? `${ar ? 'المقاسات: ' : 'Sizes: '}${sizes.join(' · ')}` : ''

  // COMPACT (LAYOUT 1222): photograph, then name, price, one line of each thing the owner wrote, sizes, one button. It was
  // 270-318px tall on a phone, so an answer of four pieces showed one and a half. The quantity is set in the order sheet
  // (and a second tap adds one more); the "View" link is gone because the photograph and the name are that link.
  return (
    <article aria-label={p.name} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-slate-200 p-2.5 text-xs dark:border-slate-700">
      {image ? (
        // The photo box is the shop's own 4:5 frame, so a shop photo fills it with no band; a square photo sits whole in the
        // grey frame (contain, never cropped: the product is what the shopper is choosing). The name beside it is the same
        // link in words, so this one is left out of the Tab order and of what a screen reader reads.
        <Link to={to} tabIndex={-1} aria-hidden="true" className="block w-full shrink-0">
          <img src={image} alt="" loading="lazy" decoding="async" width="104" height="130"
            className={`aspect-[4/5] h-auto w-full rounded-xl bg-slate-100 ${photoFit(image)} dark:bg-slate-800`}
            onError={() => setImage(null)} />
        </Link>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <Link to={to} className="flex min-h-[44px] items-center text-sm font-semibold leading-snug text-slate-900 hover:text-brand-bright dark:text-slate-100">
          <span className="line-clamp-3">{p.name}</span>
        </Link>
        <p className="text-sm text-slate-800 dark:text-slate-200">
          {/* Money is written one way everywhere (lib/format.js): "KWD 8.000", or "8.000 د.ك." in Arabic. */}
          <span className="font-bold tabular-nums">{formatKWD(price, ar ? 'ar' : 'en')}</span>
          {p.sale && p.list_price_kwd != null && (
            <s className="ms-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatKWD(Number(p.list_price_kwd), ar ? 'ar' : 'en')}</s>
          )}
        </p>
        {p.desc && <p className="mt-0.5 line-clamp-1 text-slate-600 dark:text-slate-300">{p.desc}</p>}
        {meta && <p className="mt-0.5 line-clamp-2 text-slate-600 dark:text-slate-300">{meta}</p>}
        {material && <p className="mt-0.5 text-slate-600 dark:text-slate-300">{material}</p>}
        {sizeLine && <p className="mt-0.5 text-slate-600 dark:text-slate-300">{sizeLine}</p>}

        {/* The controls stand at the foot of the card, so two cards side by side have their buttons on one line. */}
        <div className="mt-auto space-y-2 pt-2">
          {needsSize && !soldOut && sizes.length > 0 && (
            <div role="group" aria-label={O.chooseSize} className="flex flex-wrap gap-1.5">
              {sizes.map((z) => (
                <button key={z} type="button" aria-pressed={size === z} onClick={() => setSize(z)}
                  className={`h-11 min-w-[44px] rounded-lg border px-2 text-xs font-bold ${size === z
                    ? 'border-brand-bright bg-brand-bright text-ink'
                    : 'border-slate-300 text-slate-800 dark:border-slate-600 dark:text-slate-100'}`}>
                  {z}
                </button>
              ))}
            </div>
          )}
          {soldOut || (needsSize && !sizes.length) ? (
            <span className="inline-block rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{O.soldOut}</span>
          ) : (
            <button type="button" disabled={!canAdd}
              onClick={() => onAdd(p, needsSize ? size : null, 1)}
              // a piece that is already in the order steps back to an outline: "Review order" is the next step then
              className={`flex min-h-[44px] w-full items-center justify-center rounded-xl border px-3 text-sm font-bold transition-colors ${
                !canAdd ? 'border-transparent bg-white/10 text-slate-200'
                  : inOrder ? 'border-brand-bright text-brand-bright' : 'border-brand-bright bg-brand-bright text-ink'}`}>
              {needsSize && !size ? O.chooseSize : inOrder ? O.inOrder(inOrder) : O.add}
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
