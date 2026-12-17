// The install prompt of the admin's home-screen app ("Sporta Admin" on a phone).
//
// Chrome, Edge and Android browsers fire `beforeinstallprompt` once, when the page is installable, and the event can come
// before React has mounted or while the shopper is on the storefront. So the listeners are attached when the app starts
// (src/main.jsx imports this module for that reason; a lazily loaded admin would miss the event) and the event is kept
// until it is used. iPhone and iPad Safari never fire the event: there the admin shows the Share, Add to Home Screen steps.
//
// A prompt can be used once. After it is answered the event is dropped, and the browser fires it again only when it
// decides the page is installable again.

let deferred = null
let installed = false
const listeners = new Set()

const emit = () => {
  for (const fn of listeners) {
    try { fn() } catch (e) { /* one broken listener must not stop the others */ }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installed = true
    emit()
  })
}

// Called with no arguments whenever the state changes. Returns the unsubscribe function.
export function subscribeInstall(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// True when the app is already running from the home screen (Chrome and Android: display-mode; iOS: navigator.standalone).
export function isStandalone() {
  try {
    return (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true
  } catch (e) {
    return false
  }
}

// iPhone and iPad, including iPadOS, which reports itself as a Mac with a touch screen.
export function isIos() {
  try {
    const ua = window.navigator.userAgent || ''
    return /iPhone|iPad|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
  } catch (e) {
    return false
  }
}

export function installState() {
  return { canPrompt: deferred !== null, installed: installed || isStandalone() }
}

// Shows the browser's own install dialog. Resolves 'accepted', 'dismissed', 'unavailable' (no prompt to show) or 'failed'.
export async function promptInstall() {
  const event = deferred
  if (!event) return 'unavailable'
  deferred = null
  emit()
  try {
    await event.prompt()
    const choice = await event.userChoice
    if (choice && choice.outcome === 'accepted') {
      installed = true
      emit()
      return 'accepted'
    }
    return 'dismissed'
  } catch (e) {
    return 'failed'
  }
}
