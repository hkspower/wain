import { configValue } from './runtimeConfig'
import { orderAttribution } from './attribution'

// The backend. There is one.
//
// This shop ran on a hosted Postgres backend, then on a runtime switch between
// that and a native MySQL + PHP backend on the same Hostinger plan, and now on
// the native one alone. Every hosted code path is gone: no second database to
// keep in step, no `backend` flag in config.js, no third-party account in the
// money path, no service key to leak.
//
// What that removes is not only code. Two backends meant every rule existed
// twice — validation tokens, price authority, the fulfilment outbox, the
// response shapes the admin screens read — and a fix applied to one was a bug
// waiting in the other. Not a theory: the KNET dropin was hardened against a
// browser-supplied price and the T-Pay dropin was not, and it stayed that way
// until a test went looking for it.
//
// The API lives at /api, on the same host as the payment endpoints.
// `phpApiUrl` exists only so a test rig can point somewhere else.

export const phpBase = () => configValue('phpApiUrl', import.meta.env.VITE_PHP_API_URL) || '/api'

async function phpGet(route) {
  const res = await fetch(`${phpBase()}/api.php?r=${route}`, { credentials: 'omit' })
  if (!res.ok) return null
  return res.json()
}

// ------------------------------------------------------------- storefront

export const phpProducts = () => phpGet('products')

// The owner's categories (names, order, shown / hidden), from the same answer as the page's other reworded text (?r=content).
// Cached once per page like the slides: every page that lists products asks for the same list. null = not available, so the
// caller keeps the bundled list.
let categoriesOnce = null
export function phpCategories() {
  if (!categoriesOnce) {
    categoriesOnce = phpGet('content')
      .then((d) => (Array.isArray(d?.categories) ? d.categories : null))
      .catch(() => null)
  }
  return categoriesOnce
}
export const phpStock = () => phpGet('stock')
// The payment methods this shop can take right now (store_public_checkout_setting): the checkout offers only these.
export const phpCheckoutConfig = () => phpGet('checkout_config')
export const phpBrands = () => phpGet('brands')
// What delivery costs and when it is free (store_shipping_public): the base fee, each governorate's own fee, and the
// amount from which delivery is free (free_over_fils, 0 when the owner has not set one). The bag reads it to say how far
// the shopper is from free delivery. One request per page load, shared, like the slides; null when it cannot be read.
let shippingOnce = null
export function phpShipping() {
  if (!shippingOnce) shippingOnce = phpGet('shipping').catch(() => null)
  return shippingOnce
}
// The home hero, its playback settings and the promo bar, in one request —
// they are painted by the same screen at the same moment, and three round
// trips to draw one header is three too many.
// ONE request per page load, shared.
//
// Two components want this payload — the hero wants the slides, the navbar
// wants the promo bar — and they mount together on the home page. Without the
// cache that is two identical requests for one document. The promise is cached,
// not the value, so simultaneous callers join the request already in flight
// rather than starting a second one.
//
// Deliberately per page load and not longer: the shop is a SPA, and an owner
// who edits the bar and reloads must see the change.
let slidesOnce = null
export function phpSlides() {
  if (!slidesOnce) slidesOnce = phpSlidesFetch().catch((e) => { slidesOnce = null; throw e })
  return slidesOnce
}

async function phpSlidesFetch() {
  const d = await phpGet('slides')
  if (!d?.slides) return d
  // api.php returns the image as a path RELATIVE TO ITSELF, because it does not
  // know what the API is mounted at — /api by default, but config.js may point
  // it anywhere. Resolving it here is the one place that knows both. Left
  // relative it resolved against the PAGE, so the home page asked for
  // /api.php?r=slide_image and got a 404-shaped broken image.
  return { ...d, slides: d.slides.map((s) => ({ ...s, image: `${phpBase()}/${s.image}` })) }
}
// Check a coupon before the customer commits. The server re-prices the cart
// from the products table rather than trusting a subtotal, so this preview is
// the number create_order will charge — computed by the same code.
// `guest` prices the bag for nobody in particular. sporta-features.js adds the browser's customer session to a request whose
// address is exactly api.php?r=discount; the back office's New order is sent without a session, so a price that knew one
// (the new-customer offer of whoever is signed in on that computer) would never match it. Naming the route second keeps the
// add-on out.
export async function phpDiscountCheck({ items, code, governorate, guest = false }) {
  const res = await fetch(`${phpBase()}/api.php?${guest ? 'staff=1&' : ''}r=discount`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    // The governorate is optional: the server prices the order's own zone fee only when it is given. A caller that
    // passes `null` says "none is chosen" out loud: the key travels (the server reads null as none), so nothing else
    // on the page fills one in. (public/sporta-features.js, written for the old storefront and still loaded by this
    // one, adds the governorate it remembers to a pricing request that carries no such key.)
    body: JSON.stringify({ items, code, ...(governorate ? { governorate } : governorate === null ? { governorate: null } : {}) }),
  })
  const body = await res.json().catch(() => null)
  if (!res.ok || body?.error) {
    const err = new Error(body?.error ?? 'failed')
    err.token = body?.error ?? 'failed'
    throw err
  }
  return body
}
export const phpOrderStatus = (trackId) => phpGet(`status&id=${encodeURIComponent(trackId)}`)
// The order number alone opens the LIMITED invoice (no full name or street
// address). A signed key the server issued (`?k=` on the invoice link) opens
// the full one; anything not shaped like a key is not sent.
export const phpOrderInvoice = (trackId, key = '') =>
  phpGet(`invoice&id=${encodeURIComponent(trackId)}${
    /^[0-9]{9,11}\.[a-f0-9]{32}$/.test(key || '') ? `&k=${encodeURIComponent(key)}` : ''}`)

// Create an order. Throws the machine tokens api.php raises, so checkout.js's
// messageFor() turns them into something a shopper can act on.
export async function phpCreateOrder({ trackId, items, customer, paymentMethod, discountCode = '', lang, expectedTotalFils, createAccount = false, accountEmail = '' }) {
  const res = await fetch(`${phpBase()}/api.php?r=order`, {
    method: 'POST',
    // WITH the shopper's session, as the pricing call goes out (sporta-features.js, NEW CUSTOMER QUOTE 1210). The
    // new-customer offer belongs to the account: a price asked with the session and an order sent without it never agree,
    // and a signed-in new customer was refused (409 quote_changed) on every press.
    headers: { 'Content-Type': 'application/json', 'X-Sporta-Customer': '1' },
    credentials: 'same-origin',
    body: JSON.stringify({
      track_id: trackId,
      items,
      customer,
      payment_method: paymentMethod,
      discount_code: discountCode,
      // Which language the shopper was READING. It picks the WhatsApp template
      // they get later, and this is the only moment it can be known — by the
      // time the message is queued the browser is gone. Falls back to the
      // <html lang> the boot script set, so an order placed from a page this
      // function was called without a language still records the right one.
      lang: lang ?? (typeof document !== 'undefined' ? document.documentElement.lang : undefined),
      // Which ad this visit came from, captured on the landing page. Omitted
      // entirely when there is nothing to say, so a direct visit does not send
      // four nulls. The server whitelists and caps it again — this is a report,
      // and a report assembled in the browser is attacker-controlled.
      attribution: orderAttribution(),
      // The total the shopper confirmed, in fils. The server refuses (409 quote_changed) rather than charge a
      // different figure. Omitted when there was no quote to confirm.
      ...(Number.isInteger(expectedTotalFils) ? { expected_total_fils: expectedTotalFils } : {}),
      // Easy register: the server makes the account only for a guest, and only with this email.
      ...(createAccount ? { create_account: true, account_email: accountEmail } : {}),
    }),
  })
  const body = await res.json().catch(() => null)
  if (!res.ok || body?.error) {
    const err = new Error(body?.error ?? 'failed')
    err.token = body?.error ?? 'failed'
    throw err
  }
  return body
}

// ------------------------------------------------------------------ admin

// Session-cookie auth, same origin. The X-Sporta-Admin header is half of the
// CSRF defence (SameSite=Strict on the cookie is the other half) — the PHP
// side refuses admin routes without it.
export async function phpAdmin(route, { method = 'GET', body } = {}) {
  const res = await fetch(`${phpBase()}/admin.php?r=${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Sporta-Admin': '1',
    },
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  return { status: res.status, data }
}
