// Which language a visitor gets when they have never chosen one.
//
//   1. an explicit choice they made before  — nothing may override a person
//      who has tapped the language button. Stored only when they tap it.
//   2. ?lang=ar / ?lang=en on the URL       — so a campaign, a WhatsApp
//      message or a QR code can open the shop in the right language.
//      (2b. on /payment/result only, when the address names no language: the
//      language of the checkout this browser sent to the bank. See langFromCheckout.)
//   3. ARABIC.
//
// ARABIC IS THE DEFAULT, AND IT IS A DEFAULT RATHER THAN A GUESS.
//
// This used to consult the device's language list and then its time zone. Both
// are gone, and their absence is the point: the bare URL now has ONE answer.
//
// The reason is search, and it is not a preference. sporta.com.kw/ is the
// strongest address the shop has, and Kuwait's market searches for sportswear
// in Arabic. For Google to index that URL as Arabic, that URL has to BE Arabic
// — for everyone, every time. The alternative is serving Arabic to Googlebot
// and English to a visitor at the same address, which is cloaking and risks the
// whole domain.
//
// It also cannot be conditional on the device without lying. If an English
// phone renders English at a URL whose canonical says Arabic, then Googlebot —
// which reports en-US — indexes English under an Arabic canonical, and the two
// contradict each other. A canonical is a promise about what is at an address.
//
// WHAT THIS COSTS, stated plainly because it is real: an English-speaking
// resident — and roughly seventy per cent of Kuwait is expatriate — lands on
// Arabic the first time. One tap on the language button fixes it permanently,
// because step 1 above outranks everything and a tap is stored. English also
// has its own address, /?lang=en, which is what the hreflang tags advertise and
// what an English search result links to.
//
// WHAT WAS REMOVED, AND WHY IT IS NOT COMING BACK.
//
// This file used to consult the device's language list and then its time zone,
// and carried a table of every Arabic-speaking time zone to do it. All of that
// is gone. It was the right design for a site whose bare URL was English and
// whose job was to guess a visitor's language; it is the wrong design for one
// whose bare URL IS Arabic, because a guess and a canonical cannot both decide
// what is at an address.
//
// If a future change ever makes the bare URL language-neutral again, the rule
// to restore is in git — along with the reasoning for reading the time zone
// rather than the IP, which still holds: it is synchronous, so it lands before
// the first paint instead of flipping the layout after it.

import { sentOrder } from '../lib/attempt.js'

const SUPPORTED = new Set(['en', 'ar'])

// A language tag from the URL, if it names one we have.
export function langFromQuery(search = '') {
  const m = /[?&]lang=([A-Za-z-]{2,10})/.exec(String(search))
  if (!m) return null
  const tag = m[1].toLowerCase().split('-')[0]
  return SUPPORTED.has(tag) ? tag : null
}

// ONE MORE STEP, ON ONE PAGE: THE LANGUAGE COMES BACK FROM THE BANK (ORDER PAGES 1223).
//
// /payment/result is where the bank sends the shopper, and the bank writes that address, not the shop. Most of its
// ways back carry ?lang= (the shop's callback adds the language saved on the order); two do not: a payment the bank
// refused to start, and an answer the shop could not read, come back with no order and no language. A shopper who
// had read the whole checkout in English (through ?lang=en, with nothing saved) then read the result in Arabic.
//
// So the browser remembers the language of the checkout it sent away (lib/attempt.js: this tab's, else the device's
// for a day), and on the result page it is used when the address names no language. It ranks BELOW both explicit
// signals, the stored tap and ?lang=, and it is still not a stored choice: it is the last page read, not a preference.
// It applies to no other page, and not to a result address that names a DIFFERENT order than the one that was sent.
// A crawler has no such memory, so the bare address is Arabic for it exactly as before.
//
// `sent` is { id, lang } from sentOrder(), or null.
export function langFromCheckout({ pathname = '', search = '', sent = null } = {}) {
  if (!/^\/payment\/result\/?$/.test(String(pathname))) return null
  if (!sent || !SUPPORTED.has(sent.lang)) return null
  let named = ''
  try {
    const p = new URLSearchParams(String(search))
    named = (p.get('trackid') || p.get('order') || '').trim()
  } catch {
    return null
  }
  if (named && named.toUpperCase() !== String(sent.id).toUpperCase()) return null
  return sent.lang
}

// The whole decision, pure and testable.
//
// `saved` is the stored explicit choice (or null) and `checkout` is the answer of langFromCheckout (or null).
// Everything is read from the environment by the caller, so this function has no globals in it
// and the tests can drive every branch.
export function detectLang({ saved = null, search = '', checkout = null } = {}) {
  if (SUPPORTED.has(saved)) return saved

  const fromUrl = langFromQuery(search)
  if (fromUrl) return fromUrl

  if (SUPPORTED.has(checkout)) return checkout

  // ARABIC. Not because of the device, not because of the time zone — because
  // this address is the Arabic one, and it says so in its own canonical.
  return 'ar'
}

// The same decision, reading the live browser. Kept apart from detectLang so
// the rules above can be tested without a DOM.
export function detectLangFromBrowser() {
  let saved = null
  try {
    saved = localStorage.getItem('lang')
  } catch {
    /* private mode with storage disabled */
  }
  const here = typeof location === 'undefined' ? { pathname: '', search: '' } : location
  return detectLang({
    saved,
    search: here.search,
    checkout: langFromCheckout({ pathname: here.pathname, search: here.search, sent: sentOrder() }),
  })
}

// THE MODULE'S ANSWER, PUT ON THE DOCUMENT BEFORE REACT DRAWS ANYTHING (called once from main.jsx).
//
// The boot script in index.html decides first, before the first paint, and it cannot carry the step above: its
// bytes are pinned by hash in the server's Content-Security-Policy (public/.htaccess, CSP-PINNED-LIVE), so a
// changed boot script is a blocked boot script until the server's policy is changed in the same release.
// This runs when the bundle loads instead. In every case but that one the two agree and nothing here happens.
// When they differ, <html lang dir> and window.__SPORTA_LANG are corrected before the first React render, so the
// app never draws a sentence in the wrong language; what was on screen until then is the shell, which has no words
// and is the same in both directions (a bar, a centred logo, a box).
export function adoptLang() {
  const lang = detectLangFromBrowser()
  if (typeof document === 'undefined' || typeof window === 'undefined') return lang
  if (window.__SPORTA_LANG !== lang) {
    window.__SPORTA_LANG = lang
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }
  return lang
}
