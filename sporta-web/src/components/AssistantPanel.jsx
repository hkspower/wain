import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { useCart } from '../lib/cart'
import { phpBase } from '../lib/backend'
import { photoFit } from '../lib/productImage'
import OrderSheet, { cleanLines } from './AssistantOrder'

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
  const { t, lang } = useLang()
  const T = t.assistant
  const ar = lang === 'ar'
  const cart = useCart()
  const navigate = useNavigate()
  const [log, setLog] = useState([{ from: 'ai', text: T.greeting }])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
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
  const addLine = (p, size, qty) => setLines((ls) => {
    const at = ls.findIndex((l) => l.slug === p.slug && (l.size ?? null) === (size ?? null))
    if (at >= 0) return ls.map((l, k) => (k === at ? { ...l, qty: Math.min(10, l.qty + qty) } : l))
    return cleanLines([...ls, { slug: p.slug, name_en: p.name_en ?? p.name, name_ar: p.name_ar ?? p.name, image: p.image, size, qty }])
  })
  const setQty = (line, qty) => setLines((ls) => ls.map((l) => (l === line ? { ...l, qty: Math.max(1, Math.min(10, qty)) } : l)))
  const removeLine = (line) => setLines((ls) => ls.filter((l) => l !== line))
  const endRef = useRef(null)
  const inputRef = useRef(null)
  const panelRef = useRef(null)

  useEffect(() => { inputRef.current?.focus() }, [])
  // `nearest` and not `end`: the conversation lives in its own scroller, and
  // `end` also scrolls every ANCESTOR that can scroll — on the floating panel
  // that is the storefront page behind it, which jumped a little every time a
  // message arrived.
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }) }, [log, busy])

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
    // same layout pass as the growth, not a frame later.
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }
  useLayoutEffect(fitBox, [draft])
  // The first measurement is taken with whatever font is on screen at that
  // moment. The shop's Arabic and Latin faces arrive later, and the box kept
  // the old number: measured 64px at rest on a phone where one line is 48.
  // Re-measure when the fonts land and when the window changes shape.
  useEffect(() => {
    document.fonts?.ready?.then(fitBox).catch(() => {})
    window.addEventListener('resize', fitBox)
    return () => window.removeEventListener('resize', fitBox)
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

  // `spoken` says the question arrived by microphone, which decides two things:
  // whether the answer is read back, and — the part browsers care about —
  // whether it is ALLOWED to be. Autoplay is gated on a user gesture, and the
  // mic tap is that gesture; a reply to a typed question has none, so it would
  // be silently blocked and look broken.
  async function send(text, spoken = false) {
    const msg = (text ?? draft).trim()
    if (!msg || busy) return
    if (spoken) setHandsFree(true)
    setDraft('')
    // Back to the box, so a second question is one keystroke away rather than
    // another click. Only where a pointer is the input device: on a phone this
    // would re-open the keyboard over the answer the shopper just asked for.
    if (!spoken && typeof window !== 'undefined'
        && window.matchMedia?.('(pointer: fine)')?.matches) inputRef.current?.focus()
    setLog((l) => [...l, { from: 'me', text: msg }])
    setBusy(true)
    try {
      const res = await fetch(`${phpBase()}/api.php?r=assistant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, lang }),
      })
      // A body that is not JSON (an error page from the host) reads as null,
      // so a 5xx is still recognised by its status below.
      const d = await res.json().catch(() => null)
      // A 429 is the throttle, and it deserves its own sentence rather than
      // the generic failure — the shop is fine, the visitor is just fast.
      if (res.status === 429) setLog((l) => [...l, { from: 'ai', text: T.tooFast }])
      // A 5xx is the shop's own trouble: say so, and say what to do (wait, or call).
      else if (res.status >= 500) setLog((l) => [...l, { from: 'ai', text: T.serverBusy }])
      else if (!d?.reply) setLog((l) => [...l, { from: 'ai', text: T.failed }])
      // `auto` is consumed once, by the Speaker that renders for this message.
      // It is stamped on the message rather than read from state at play time
      // so that turning hands-free off does not retroactively silence a reply
      // that is already mid-sentence.
      else setLog((l) => [...l, {
        from: 'ai', text: d.reply, data: d.data, speak: d.speak,
        auto: spoken || handsFree,
      }])
    } catch {
      // No connection on the device: the visitor can fix that, so say so
      // first. Otherwise /api is not reachable: say so, and point at a human —
      // the one thing worse than no answer is a spinner that never resolves.
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      setLog((l) => [...l, { from: 'ai', text: offline ? T.offline : T.failed }])
    }
    setBusy(false)
  }

  return (
    <div
      ref={panelRef}
      role={page ? 'region' : 'dialog'}
      aria-modal={page ? undefined : 'false'}
      aria-label={T.title}
      className={page
        ? 'mx-auto flex h-[calc(100dvh-10.5rem)] min-h-[28rem] w-full max-w-4xl flex-col overflow-hidden bg-white sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-sm dark:bg-slate-900 sm:dark:border-slate-700'
        : 'fixed bottom-24 z-50 flex max-h-[70vh] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl end-4 dark:border-slate-700 dark:bg-slate-900'}
    >
      <header className="flex items-center gap-3 border-b border-slate-200 bg-ink px-4 py-3 dark:border-slate-700">
        <img src="/favicon-192.png" alt="" width="192" height="192" className="h-7 w-7" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-white">{T.title}</span>
          <span className="block text-xs text-white/60">{T.subtitle}</span>
        </span>
        {!page && (
          <button onClick={() => onClose({ focus: true })} aria-label={T.close}
            className="tap-target rounded-lg px-2 py-1 text-white/70 hover:text-white">✕</button>
        )}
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

      {/* aria-live so a screen reader hears the answer arrive. `polite`, not
          `assertive`: it must not interrupt someone mid-sentence. */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {log.map((m, i) => (
          <div key={i} className={m.from === 'me' ? 'text-end' : ''}>
            {/* `whitespace-pre-wrap` because the box now takes more than one
                line: a question typed over three lines is shown as it was
                written, not folded into one. `break-words` keeps an order
                number or a link inside the bubble, and dir="auto" lets an
                English order number in an Arabic conversation (and the reverse)
                align by its own text rather than by the page. */}
            <div dir="auto" className={`inline-block max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-start text-sm ${
              m.from === 'me'
                ? 'bg-brand text-ink'
                : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'}`}>
              {m.text}
            </div>
            {m.from === 'ai' && m.speak && <Speaker text={m.text} sig={m.speak} lang={lang} T={T} auto={m.auto} />}
            {m.data?.kind === 'order' && <OrderCard d={m.data} T={T} ar={ar} />}
            {m.data?.kind === 'products' && <ProductRow items={m.data.items} T={T} ar={ar} lines={lines} onAdd={addLine} />}
          </div>
        ))}
        {/* The wait, shaped like what it is: a reply being written, in the same
            bubble the reply will arrive in, so the conversation does not jump
            when the words land. The dots are decoration (aria-hidden) and the
            sentence is what a screen reader hears, once, from the live region
            around this list. Without motion they simply sit there — still a
            visible "it is working", which a spinner that does not spin is not. */}
        {busy && (
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-2xl bg-slate-100 px-3 py-3 dark:bg-slate-800">
              <span className="sr-only">{T.thinking}</span>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  style={{ animationDelay: `${i * 160}ms` }}
                  className="h-1.5 w-1.5 rounded-full bg-slate-500 motion-safe:animate-bounce dark:bg-slate-400"
                />
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* The bag bar — the AI's route to a completed order. It fills the REAL
          cart (same store the whole shop uses) and hands off to the normal,
          fully-validated checkout, where the server prices every line and
          collects the address and payment. This tray is the bag route; the
          order sheet (AssistantOrder) is the other route, and it sends the
          order only through startCheckout() with the total the shopper saw.
          The server prices every line itself either way. */}
      {lines.length > 0 && (
        <button
          ref={trayRef}
          type="button"
          onClick={() => setReviewing(true)}
          className="btn btn-primary mx-3 mb-1 mt-1 flex min-h-[44px] items-center justify-center gap-2 py-2 text-sm"
        >
          {t.assistant.order.review} · {lines.reduce((n, l) => n + l.qty, 0)}
        </button>
      )}

      {cart.count > 0 && (
        <button
          type="button"
          onClick={() => { onClose(); navigate('/checkout') }}
          className="btn btn-primary mx-3 mb-1 mt-1 flex items-center justify-center gap-2 py-2 text-sm"
        >
          {T.reviewBag.replace('{n}', cart.count)}
        </button>
      )}

      {/* The starters exist because an empty box invites nothing. They are the
          four questions the shop is actually asked. */}
      {log.length < 2 && (
        <div className="flex flex-wrap gap-2 px-4 pb-2">
          {T.starters.map((s) => (
            <button key={s} onClick={() => send(s)}
              className="inline-flex min-h-11 items-center rounded-full border border-slate-300 px-3 py-1 text-xs text-slate-600 hover:border-brand hover:text-brand dark:border-slate-600 dark:text-slate-300">
              {s}
            </button>
          ))}
        </div>
      )}

      {/* The row is its own flex box and the character count sits UNDER it, not
          inside the box's flex child: while the count was in that child it made
          the child taller than the box, and `items-end` then dropped the Mic and
          Send buttons ~20px below the box they belong to, exactly when the
          shopper was at 450 characters and most likely to reach for Send. */}
      <form onSubmit={(e) => { e.preventDefault(); send() }}
        className="border-t border-slate-200 p-3 dark:border-slate-700">
        <div className="flex items-end gap-2">
        <Mic lang={lang} T={T} disabled={busy}
             onHeard={(said) => send(said, true)}
             onDenied={() => setLog((l) => [...l, { from: 'ai', text: T.micDenied }])} />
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
              send()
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
            // would not.
            className="block min-w-0 max-h-[120px] w-full flex-1 resize-none overflow-y-auto rounded-xl border border-slate-300 px-3 py-3 text-base leading-snug dark:border-slate-600 dark:bg-slate-800 dark:text-white"
          />
        <button type="submit" disabled={busy || !draft.trim()}
          className="btn btn-primary shrink-0 px-4 py-2.5 text-sm disabled:opacity-40">{T.send}</button>
        </div>
        {/* The cap was silent: at 500 characters the keyboard simply stopped
            working, with nothing on screen to say why. The count appears for
            the last 50 and is read out when focus is in the box. */}
        {draft.length >= 450 && (
          <p id="sporta-ai-left" className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {draft.length >= 500 ? T.charsFull : T.charsLeft(500 - draft.length)}
          </p>
        )}
      </form>
      </>
      )}
    </div>
  )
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

function Speaker({ text, sig, lang, T, auto = false }) {
  const ref = useRef(null)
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
    a.play().then(() => setPlaying(true)).catch(() => { setPlaying(false); ref.current = null })
  }

  // Once, on arrival. The empty-ish dependency list is deliberate: re-running
  // this on every render would restart the sentence each time the panel
  // re-renders, which it does on every keystroke in the box below.
  useEffect(() => { if (auto) toggle() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <button
      onClick={toggle}
      aria-label={playing ? T.stopAudio : T.listen}
      className="tap-target mt-1 rounded-lg px-2 py-1 text-xs text-slate-400 hover:text-brand"
    >
      {playing ? '■' : '🔊'}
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
      disabled={disabled}
      aria-label={listening ? T.listening : T.speak}
      aria-pressed={listening}
      className={`tap-target shrink-0 rounded-xl border px-3 py-2 text-sm disabled:opacity-40 ${
        listening
          ? 'animate-pulse border-brand bg-brand text-ink'
          : 'border-slate-300 text-slate-500 hover:border-brand hover:text-brand dark:border-slate-600 dark:text-slate-300'}`}
    >
      {listening ? '●' : '🎙'}
    </button>
  )
}

// The order, as a card rather than a sentence. A tracking number and a state
// are things people scan for, and a paragraph makes them read.
function OrderCard({ d, T, ar }) {
  const stage = T.stages[d.stage] ?? d.stage
  return (
    <div className="mt-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700">
      <div className="font-mono font-bold">{d.track}</div>
      <dl className="mt-2 grid grid-cols-2 gap-1 text-slate-600 dark:text-slate-300">
        <dt>{T.amount}</dt><dd className="text-end font-semibold">{d.amount} {ar ? 'د.ك' : 'KWD'}</dd>
        <dt>{T.payment}</dt><dd className="text-end font-semibold">{d.paid ? T.paid : T.unpaid}</dd>
        <dt>{T.stageLabel}</dt><dd className="text-end font-semibold">{stage}</dd>
      </dl>
      <Link to={`/track?id=${d.track}`} className="mt-2 inline-block font-semibold text-brand">{T.viewOrder}</Link>
    </div>
  )
}

// THE PRODUCT CARDS. Each one is the shop's own card in small: the photograph the shop shows, the name (a link to the
// product page), the price with the sale price struck through, the brand, the description and the fabric the owner wrote, and
// the sizes that have stock. "Order" puts the piece in the order being taken (AssistantOrder.jsx); nothing is ordered here.
function ProductRow({ items, T, ar, lines, onAdd }) {
  return (
    <div className="mt-2 space-y-2">
      {items.map((p) => <ProductCard key={p.slug} p={p} T={T} ar={ar} lines={lines} onAdd={onAdd} />)}
    </div>
  )
}

function ProductCard({ p, T, ar, lines, onAdd }) {
  const O = T.order
  const [size, setSize] = useState(null)
  const [qty, setQty] = useState(1)
  const [image, setImage] = useState(p.image || null)
  const sizes = Array.isArray(p.sizes) ? p.sizes : []
  const inOrder = lines.filter((l) => l.slug === p.slug).reduce((n, l) => n + l.qty, 0)
  const soldOut = p.buyable === false
  const needsSize = !!p.has_sizes
  const canAdd = !soldOut && (!needsSize || !!size)
  const price = Number(p.price_kwd ?? p.price)

  return (
    <article aria-label={p.name} className="flex gap-3 rounded-xl border border-slate-200 p-2 text-xs dark:border-slate-700">
      {image ? (
        <img src={image} alt="" loading="lazy" decoding="async" width="72" height="88"
          className={`h-[88px] w-[72px] shrink-0 rounded-lg bg-slate-100 ${photoFit(image)} dark:bg-slate-800`}
          onError={() => setImage(null)} />
      ) : null}
      <div className="min-w-0 flex-1 space-y-1">
        <Link to={p.url || `/product/${p.slug}`} className="flex min-h-[44px] items-center truncate text-sm font-semibold text-slate-900 hover:text-brand dark:text-slate-100">
          {p.name}
        </Link>
        <p className="text-slate-800 dark:text-slate-200">
          <span className="font-bold">{p.price} {ar ? 'د.ك' : 'KWD'}</span>
          {p.sale && p.list_price_kwd != null && (
            <s className="ms-2 text-slate-500 dark:text-slate-400">{Number(p.list_price_kwd).toFixed(3)}</s>
          )}
        </p>
        {p.brand && <p className="text-slate-600 dark:text-slate-300">{p.brand}</p>}
        {p.desc && <p className="line-clamp-2 text-slate-700 dark:text-slate-300">{p.desc}</p>}
        {p.fabric && <p className="text-slate-600 dark:text-slate-300">{ar ? 'القماش: ' : 'Fabric: '}{p.fabric}</p>}

        {needsSize && !soldOut && (
          sizes.length ? (
            <div role="group" aria-label={O.chooseSize} className="flex flex-wrap gap-1 pt-1">
              {sizes.map((z) => (
                <button key={z} type="button" aria-pressed={size === z} onClick={() => setSize(z)}
                  className={`min-h-[44px] min-w-[44px] rounded-lg border px-2 text-xs font-bold ${size === z
                    ? 'border-brand bg-brand text-ink'
                    : 'border-slate-300 text-slate-800 dark:border-slate-600 dark:text-slate-100'}`}>
                  {z}
                </button>
              ))}
            </div>
          ) : <p className="text-slate-600 dark:text-slate-300">{O.soldOut}</p>
        )}

        {soldOut ? (
          <span className="inline-block rounded-lg bg-slate-100 px-2 py-1 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{O.soldOut}</span>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <div className="flex items-center gap-1">
              <button type="button" aria-label={`${O.qty}: ${p.name} −`} disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="h-11 w-11 rounded-lg border border-slate-300 text-base font-bold disabled:opacity-40 dark:border-slate-600">−</button>
              <span className="w-6 text-center font-bold tabular-nums" aria-live="polite">{qty}</span>
              <button type="button" aria-label={`${O.qty}: ${p.name} +`} disabled={qty >= 10} onClick={() => setQty((q) => Math.min(10, q + 1))}
                className="h-11 w-11 rounded-lg border border-slate-300 text-base font-bold disabled:opacity-40 dark:border-slate-600">+</button>
            </div>
            <button type="button" disabled={!canAdd}
              onClick={() => { onAdd(p, needsSize ? size : null, qty); setQty(1) }}
              className="btn btn-primary min-h-[44px] flex-1 px-3 text-sm disabled:opacity-40">
              {needsSize && !size ? O.chooseSize : inOrder ? O.inOrder(inOrder) : O.add}
            </button>
          </div>
        )}
        <Link to={p.url || `/product/${p.slug}`} className="inline-block min-h-[44px] pt-1 text-xs font-semibold text-slate-700 underline underline-offset-4 dark:text-slate-200">
          {O.view}
        </Link>
      </div>
    </article>
  )
}
