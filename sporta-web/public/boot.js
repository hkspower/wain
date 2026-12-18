/* Sporta first-paint setup. This is an external script so the production CSP
 * can block inline JavaScript completely. Keep this file dependency-free: it
 * runs before the application bundle is available. */
;(function () {
  'use strict'
  try {

  // The private backend is an installable app on this same origin. Select its
  // manifest before the React bundle loads so its home-screen icon is correct.
  if (/^\/backends(?:\/|$)/.test(window.location.pathname)) {
    // The app shell's manifest link has no id (index.html: <link rel="manifest" href="/site.webmanifest">), so the id alone
    // never matched and the admin kept the storefront's name and icon when installed. Either way is found now.
    var manifest = document.getElementById('sporta-webmanifest') || document.querySelector('link[rel="manifest"]')
    // Each swapped value keeps the storefront's own in data-shop, so leaving the admin by the router puts it back (AdminApp's
    // useAdminAppHead reads it; without it the admin's value would be taken for the storefront's).
    if (manifest) { manifest.setAttribute('data-shop', manifest.getAttribute('href') || ''); manifest.href = '/backends.webmanifest' }
    // the iPhone home-screen icon: the shop's apple-touch-icon.png is the storefront's, and iOS reads this link when the app is added
    var appleIcon = document.querySelector('link[rel="apple-touch-icon"]')
    if (appleIcon) { appleIcon.setAttribute('data-shop', appleIcon.getAttribute('href') || ''); appleIcon.href = '/backends-apple-touch-icon.png' }
    var appTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]')
    if (appTitle) { appTitle.setAttribute('data-shop', appTitle.getAttribute('content') || ''); appTitle.content = 'Sporta Admin' }
    var robots = document.querySelector('meta[name="robots"]')
    if (robots) { robots.setAttribute('data-shop', robots.getAttribute('content') || ''); robots.content = 'noindex, nofollow, noarchive' }
    var canonical = document.querySelector('link[rel="canonical"]')
    if (canonical) canonical.remove()
    // The admin stylesheet is not linked by index.html, so a shopper never downloads it. /backends adds it here, in the place it
    // always had in the cascade (before the returns-touch sheet), so the admin is drawn as it was.
    var adminSheet = document.createElement('link')
    adminSheet.rel = 'stylesheet'
    adminSheet.href = '/sporta-admin-knet.css?v=1'
    var beforeSheet = document.querySelector('link[href^="/sporta-returns-touch.css"]')
    if (beforeSheet && beforeSheet.parentNode) beforeSheet.parentNode.insertBefore(adminSheet, beforeSheet)
    else document.head.appendChild(adminSheet)
  }

  // Storage can be denied (private windows, blocked site data), and a denied
  // read throws. Each read gets its own guard so one denied key cannot skip the
  // rest of the setup below.
  function stored(key) {
    try { return localStorage.getItem(key) } catch (_) { return null }
  }

  // Set language, theme and hero geometry before the first paint. All values
  // come from controlled local settings or a narrowly parsed query parameter.
  try {
    var root = document.documentElement
    // Precedence: an explicit saved choice, then ?lang=, then Arabic. The query
    // is parsed before any storage access, so a denied store cannot skip it.
    var queryLang = null
    var match = /[?&]lang=([A-Za-z-]{2,10})/.exec(location.search)
    if (match) {
      var tag = match[1].toLowerCase().split('-')[0]
      if (tag === 'ar' || tag === 'en') queryLang = tag
    }
    var saved = stored('lang')
    var lang = saved === 'ar' || saved === 'en' ? saved : queryLang || 'ar'
    var ar = lang === 'ar'
    window.__SPORTA_LANG = ar ? 'ar' : 'en'
    root.lang = window.__SPORTA_LANG
    root.dir = ar ? 'rtl' : 'ltr'

    // DARK ONLY (owner, 2026-12-12: "use dark mode as main mode, remove light mode"): the shop is always dark, whatever
    // the device or an old saved choice says. /backends keeps its own rule (its dark theme follows the device).
    var theme = 'dark'
    var backend = /^\/backends(?:\/|$)/.test(location.pathname)
    if (backend) {
      var stashed = stored('sporta_theme')
      var osDark = matchMedia('(prefers-color-scheme: dark)').matches
      theme = stashed === 'dark' || stashed === 'light' ? stashed : (osDark ? 'dark' : 'light')
    }
    root.dataset.theme = theme
    root.style.colorScheme = theme

    // The owner's text size and heading weight for this language (settings.text_style), from the copy sporta-features.js
    // saved on the last visit, put on <html> before the first paint so the page is not resized once it is up. Only values
    // that differ from the design are set (sporta-brand-theme.css, TEXTSTYLE-1118). The admin is not styled by it.
    if (!backend) {
      // its own guard: a stored value that is not JSON must not stop the rest of this setup
      try {
        var textStyle = JSON.parse(stored('sporta_text_style') || 'null')
        if (textStyle && typeof textStyle === 'object') {
          var tsSize = textStyle['size_' + lang], tsWeight = textStyle['heading_weight_' + lang]
          if ([90, 95, 105, 110, 115, 120].indexOf(tsSize) >= 0) root.setAttribute('data-sporta-size', String(tsSize))
          if ([600, 700, 800, 900].indexOf(tsWeight) >= 0) root.setAttribute('data-sporta-hw', String(tsWeight))
        }
      } catch (_) { /* no saved style: the design as it is */ }
    }

    // HERO SLIM 1211 (owner, 2026-12-11: "fix main hero slides too bulky"): the presets were 400 / 540 px on a phone (64% of the screen for
    // the default) and 460 / 640 px on a desktop; each is about a fifth lower now, in the same order (the admin's slider-size setting means
    // what it said: short < tall < full). The slide's own focal point still decides what the shorter box keeps.
    // "full" is capped too (85svh was 717 px on an 844 px phone, the live setting of 2026-12-11): at most 560 px on a phone, 640 px on a desktop.
    var heroSizes = { short: ['340px', '400px'], tall: ['440px', '520px'], full: ['min(85svh, 560px)', 'min(90svh, 640px)'] }
    // An own-property check: a stored key such as "constructor" must not match
    // an inherited Object member and leave --hero-h undefined.
    var heroKey = stored('sporta_hero_size')
    var hero = Object.prototype.hasOwnProperty.call(heroSizes, heroKey) ? heroSizes[heroKey] : heroSizes.tall
    root.style.setProperty('--hero-h', hero[0])
    root.style.setProperty('--hero-h-md', hero[1])

    if (location.pathname === '/' || location.pathname === '/index.html') {
      var device = matchMedia('(min-width: 600px)').matches ? 'desktop' : 'mobile'
      var image = document.createElement('link')
      image.rel = 'preload'
      image.as = 'image'
      image.type = 'image/webp'
      image.href = '/hero/' + device + '/strength' + (ar ? '-rtl' : '') + '.webp'
      image.setAttribute('fetchpriority', 'high')
      document.head.appendChild(image)
    }

    // Sporta's subsetted local faces remain the fast, layout-stable default;
    // all Adobe styles are imported for explicit use without forcing 6–8
    // additional static-font downloads on every route. Preload only the two
    // local files required by the visitor's active script.
    var subset = ar ? 'arabic' : 'latin'
    ;['alexandria-var-' + subset, 'plex-400-' + subset].forEach(function (font) {
      var preload = document.createElement('link')
      preload.rel = 'preload'
      preload.as = 'font'
      preload.type = 'font/woff2'
      preload.crossOrigin = 'anonymous'
      preload.href = '/fonts/' + font + '.woff2'
      document.head.appendChild(preload)
    })

  } catch (_) {
    // Private browsing can reject localStorage. Defaults in the HTML remain safe.
  }

  // If a partially uploaded release leaves the entry chunk missing, show a
  // plain text recovery message. Never interpolate a failed URL as HTML.
  var failed = ''
  addEventListener('error', function (event) {
    var target = event.target
    if (!target || !(target.src || target.href)) return
    if (String(target.tagName || '').toUpperCase() !== 'SCRIPT' || !target.src) return
    failed = String(target.src)
    try {
      var asset = new URL(target.src, location.href)
      var key = 'sporta:entry-retry'
      if (asset.origin !== location.origin || !asset.pathname.startsWith('/assets/')) return
      if (sessionStorage.getItem(key) === asset.href) return
      sessionStorage.setItem(key, asset.href)
      location.reload()
    } catch (_) {}
  }, true)

  setTimeout(function () {
    if (window.__SPORTA_MOUNTED || document.visibilityState !== 'visible') return
    var arabic = window.__SPORTA_LANG === 'ar'
    var message = document.createElement('div')
    message.className = 'boot-msg'
    message.dir = arabic ? 'rtl' : 'ltr'
    var lineOne = document.createElement('p')
    var lineTwo = document.createElement('p')
    lineOne.textContent = arabic ? 'لم تكتمل عملية تحميل الصفحة.' : 'This page did not finish loading.'
    lineTwo.textContent = arabic
      ? 'حدّث الصفحة. إذا تكرر ذلك، فقد تكون ملفات الموقع غير مرفوعة بالكامل.'
      : 'Refresh the page. If it keeps happening, the site\'s files are probably not all on the server.'
    message.append(lineOne, lineTwo)
    if (failed) {
      var detail = document.createElement('code')
      detail.textContent = failed
      message.appendChild(detail)
    }
    var mount = document.getElementById('root')
    if (mount) mount.appendChild(message)
  }, 10000)
  } catch (e) {}
})()

/* Adobe Fonts kits are linked with media="print" data-async-css so they never
 * block the first paint (the subsetted local faces are the default anyway).
 * Switch each one on once it has loaded. This lives here, not in an onload
 * attribute, because the CSP forbids inline handlers; with JS off the site
 * simply keeps the local fonts. */
;(function () {
  'use strict'
  try {
  function enable(link) { link.media = 'all' }
  function wire() {
    var links = document.querySelectorAll('link[data-async-css]')
    for (var i = 0; i < links.length; i++) {
      var link = links[i]
      if (link.sheet) enable(link)
      else link.addEventListener('load', enable.bind(null, link), { once: true })
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire, { once: true })
  else wire()
  } catch (e) {}
})()

/* ===== PRODUCT ROUTE 1120 (2026-12-10, owner: "remove back button at product page") =====================================
 * The Back control of PRODUCT BACK 1120 is gone, and the header is shown on a product page again. What stays is the route
 * marker: <html data-sporta-route="product"> is set on /product/<slug> at once, before the first paint, so the CENTRE 1120
 * rules of sporta-product-fix.css (no breadcrumb, a centred title) apply from the start. It follows client-side navigation
 * (the router's pushState / replaceState and popstate), as it did. Leading ";" because this file is several IIFEs back to back. */
;(function () {
  'use strict'
  try {
    if (window.__sportaProductRoute || /^\/backends(?:\/|$)/.test(location.pathname)) return
    window.__sportaProductRoute = 1
    var root = document.documentElement
    var PRODUCT = /^\/product\/[^/]+\/?$/
    function sync() {
      if (PRODUCT.test(location.pathname)) { if (root.getAttribute('data-sporta-route') !== 'product') root.setAttribute('data-sporta-route', 'product') }
      else if (root.hasAttribute('data-sporta-route')) root.removeAttribute('data-sporta-route')
    }
    ;['pushState', 'replaceState'].forEach(function (name) {
      var original = history[name]
      if (typeof original !== 'function') return
      history[name] = function () {
        var result = original.apply(this, arguments)
        try { sync() } catch (e) {}
        return result
      }
    })
    window.addEventListener('popstate', function () { try { sync() } catch (e) {} })
    sync()
  } catch (e) {}
})()
/* ===== PRODUCT ROUTE 1120 - end ============================================ */
/* ===== AJAX MEMO 1212 (2026-12-09, owner: "1" after the AJAX scan: one page asked the API for the same read up to three times) =====
 * A page draws several components at once, and each asks the API for the same public read: products 3x, content 2x and
 * stock 2x on /shop (scripts/ajax-scan.mjs). This wraps window.fetch for the storefront reads listed below and:
 *   - shares a read that is ALREADY IN FLIGHT: a second caller gets the first caller's answer (its own copy);
 *   - reuses a FINISHED answer of a settings read (content, text_style, theme, slides, checkout_config, brands, products)
 *     for 2 seconds, so copies that start a few hundred milliseconds apart on one page are one request;
 *   - reuses a finished stock answer for 500 ms only: the size tap reads stock on purpose (LIVE STOCK-1118), so it must
 *     never be a read from earlier on the page.
 * Every caller keeps its own abort signal (the app's timeouts). A caller that aborts stops waiting; the shared read is
 * cancelled once nobody waits for it, so a timed-out read is never handed to the next caller. Only a 200 is kept.
 * These reads are public: the answer does not depend on cookies or request headers (api.php's status, return, support,
 * customer and order routes are the ones that do, and they are not listed), so the key is the URL alone. The HTTP cache is
 * not used, so the caller's cache mode is not read. A request with a body or a non-GET method, any other URL or API route,
 * and everything on /backends pass straight through to the browser's fetch. Nothing is stored (no storage, no cookie): the
 * memo lives in this page's memory. */
;(function () {
  'use strict'
  try {
    var nativeFetch = window.fetch
    if (typeof nativeFetch !== 'function' || typeof Headers === 'undefined' || typeof Response === 'undefined' || typeof AbortController === 'undefined') return
    if (/^\/backends(?:\/|$)/.test(window.location.pathname)) return
    // route (the api's r= parameter) -> milliseconds a finished answer may be reused (0 = shared while in flight only)
    var REUSE_MS = Object.create(null)
    REUSE_MS.content = 2000
    REUSE_MS.text_style = 2000
    REUSE_MS.theme = 2000
    REUSE_MS.slides = 2000
    REUSE_MS.checkout_config = 2000
    REUSE_MS.brands = 2000
    REUSE_MS.products = 2000
    REUSE_MS.stock = 500
    var inflight = Object.create(null)   // key -> { p: promise of the Response, ctl: its AbortController, waiting: n }
    var finished = Object.create(null)   // key -> { at, res }: res is never handed out, only clones of it
    var pass = function (args) { return nativeFetch.apply(window, args) }
    var abortReason = function (sig) {
      if (sig && sig.reason !== undefined) return sig.reason
      try { return new DOMException('The operation was aborted.', 'AbortError') } catch (e) { return new Error('AbortError') }
    }
    window.fetch = function (input, init) {
      try {
        var args = arguments
        if (init && ((init.body !== undefined && init.body !== null) ||
            (init.method && String(init.method).toUpperCase() !== 'GET'))) return pass(args)
        if (typeof input !== 'string' && !(input instanceof URL)) return pass(args)
        var u = new URL(String(input), window.location.href)
        if (u.origin !== window.location.origin || u.pathname !== '/api/api.php') return pass(args)
        var reuse = REUSE_MS[u.searchParams.get('r') || '']
        if (reuse === undefined) return pass(args)
        var sig = init && init.signal
        if (sig && sig.aborted) return pass(args)
        var key = u.href
        var done = finished[key]
        if (done && reuse > 0 && Date.now() - done.at < reuse) return Promise.resolve(done.res.clone())
        var share = inflight[key]
        if (!share) {
          var ctl = new AbortController()
          var netInit = Object.assign({}, init)
          delete netInit.signal
          netInit.signal = ctl.signal
          share = { ctl: ctl, waiting: 0, p: null }
          share.p = nativeFetch.call(window, u.href, netInit).then(function (res) {
            if (inflight[key] === share) delete inflight[key]
            if (res.ok && reuse > 0) finished[key] = { at: Date.now(), res: res }
            else delete finished[key]
            return res
          }, function (err) {
            if (inflight[key] === share) delete inflight[key]
            throw err
          })
          inflight[key] = share
        }
        share.waiting++
        return new Promise(function (resolve, reject) {
          var settled = false
          var onAbort = function () {
            if (settled) return
            settled = true
            share.waiting--
            if (share.waiting <= 0 && inflight[key] === share) { delete inflight[key]; share.ctl.abort() }
            reject(abortReason(sig))
          }
          if (sig) sig.addEventListener('abort', onAbort, { once: true })
          share.p.then(function (res) {
            if (settled) return
            settled = true
            if (sig) sig.removeEventListener('abort', onAbort)
            share.waiting--
            resolve(res.clone())
          }, function (err) {
            if (settled) return
            settled = true
            if (sig) sig.removeEventListener('abort', onAbort)
            share.waiting--
            reject(err)
          })
        })
      } catch (e) {
        return pass(arguments)
      }
    }
  } catch (e) {}
})()
/* ===== AJAX MEMO 1212 - end ================================================ */
