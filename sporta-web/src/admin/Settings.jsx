import { useEffect, useState } from 'react'
import { phpAdmin, phpBase } from '../lib/backend'
import { kuwaitDay } from '../lib/format'
import { useLang } from '../i18n/LanguageContext'
import { fetchAssistantFeedback, fetchWhatsappAi, saveWhatsappAi, testWhatsappAi } from './api'
import { installState, isIos, promptInstall, subscribeInstall } from '../lib/installPrompt'

// The Settings tab: the sign-in note, the device passcode, and the photo note. A screen of its own (and so its own
// chunk, like the rest) rather than markup inside AdminApp, which is now only
// the shell around them.
// Device passcode: a six-digit code that unlocks this browser's sign-in without the full password. Setting or clearing
// it needs the current password, so an open session at a shared machine cannot add a way back in on its own.
// Server tokens for a refused save, each in both languages (the operator's language is chosen at the moment it is shown).
const PASSCODE_ERRORS = {
  wrong_password: { en: 'That password is not right.', ar: 'كلمة المرور غير صحيحة.' },
  invalid_passcode: { en: 'The passcode must be exactly six digits.', ar: 'يجب أن يتكون رمز المرور من ستة أرقام بالضبط.' },
}

function PasscodeSettings() {
  const [info, setInfo] = useState({ loading: true, set: false, error: false })
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', ok: false })
  const { lang } = useLang()
  const tx = (en, ar) => (lang === 'ar' ? ar : en)

  useEffect(() => {
    let alive = true
    // A thrown fetch (server down, no network) must end the loading state as well, or the status
    // line stays on "Checking…" for good. Both outcomes land in the same error state.
    phpAdmin('passcode_info').then(({ status, data }) => {
      if (!alive) return
      setInfo(status === 200 ? { loading: false, set: !!data?.set, error: false } : { loading: false, set: false, error: true })
    }).catch(() => {
      if (alive) setInfo({ loading: false, set: false, error: true })
    })
    return () => { alive = false }
  }, [])

  // Says what a refused save means. Status 0 is no answer at all, 401 is a session that ended (not a
  // wrong password), 429 is the attempt lock; then the server's known tokens; the generic line is last.
  function saveFailure(status, token) {
    if (status === 0) return tx('Cannot reach the server. Check that the site is up, then retry.', 'تعذّر الوصول إلى الخادم. تحقّق من أن الموقع يعمل، ثم أعد المحاولة.')
    if (status === 401) return tx('Your admin session has ended. Reload this page and sign in again.', 'انتهت جلسة الإدارة. أعد تحميل الصفحة وسجّل الدخول من جديد.')
    if (status === 429) return tx('Too many attempts. Wait a few minutes, then try again.', 'محاولات كثيرة. انتظر بضع دقائق ثم حاول مرة أخرى.')
    const known = PASSCODE_ERRORS[token]
    if (known) return tx(known.en, known.ar)
    return tx('Could not save. Check the password and try again.', 'تعذّر الحفظ. تحقّق من كلمة المرور وحاول مرة أخرى.')
  }

  async function run(route, body, okText) {
    setBusy(true)
    setMsg({ text: '', ok: false })
    const { status, data } = await phpAdmin(route, { method: 'POST', body }).catch(() => ({ status: 0, data: null }))
    setBusy(false)
    if (status === 200) {
      setInfo({ loading: false, set: !!data?.set, error: false })
      setPassword('')
      setCode('')
      setMsg({ text: okText, ok: true })
    } else {
      setMsg({ text: saveFailure(status, data?.error), ok: false })
    }
  }

  const field = 'mt-1.5 w-full max-w-xs rounded-xl border border-slate-400 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'
  return (
    <section aria-labelledby="passcode-heading" className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
      <h2 id="passcode-heading" className="font-semibold text-slate-800">Passcode for this browser</h2>
      <p className="mt-2">
        A six-digit passcode unlocks the sign-in on a browser you have already used. It does not work on a new browser, and
        five wrong passcodes lock it for fifteen minutes. Changing your password removes it.
      </p>
      <p className="mt-2 font-semibold text-slate-800" role="status">
        {info.loading ? tx('Checking…', 'جارٍ التحقق…')
          : info.error ? tx('Could not read the passcode setting.', 'تعذّر قراءة إعداد رمز المرور.')
          : info.set ? tx('A passcode is set.', 'رمز المرور مُعيَّن.')
          : tx('No passcode is set.', 'لم يُعيَّن رمز مرور.')}
      </p>

      <form onSubmit={(e) => { e.preventDefault(); run('passcode_set', { password, passcode: code }, 'Passcode saved.') }} className="mt-4 space-y-4">
        <div>
          <label htmlFor="passcode-password" className="block font-bold text-slate-800">Your password</label>
          <input id="passcode-password" type="password" required autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="passcode-new" className="block font-bold text-slate-800">{info.set ? 'New passcode' : 'Passcode'}</label>
          <input id="passcode-new" type="password" required inputMode="numeric" autoComplete="new-password" pattern="\d{6}" maxLength={6}
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className={field} />
          <p className="mt-1 text-sm text-slate-600">Exactly six digits.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy || code.length !== 6 || !password}
            className="min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
            {info.set ? 'Change passcode' : 'Set passcode'}
          </button>
          {info.set && (
            <button type="button" disabled={busy || !password}
              onClick={() => run('passcode_clear', { password }, 'Passcode removed.')}
              className="min-h-11 rounded-xl border border-slate-400 px-5 py-2.5 font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
              Remove passcode
            </button>
          )}
        </div>
      </form>
      {msg.text && (
        <p role="alert" className={`mt-3 font-semibold ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.text}</p>
      )}
    </section>
  )
}

// Two-step sign-in for this administrator: an authenticator app code at each sign-in (api/admin.php mfa_status,
// mfa_start, mfa_confirm, mfa_cancel). The setup key is shown once; the recovery codes that come back with a
// confirmed setup are shown once too, and must be saved. Turning it off is not offered here (the server has no route).
function TwoStepSettings() {
  const [info, setInfo] = useState({ loading: true, enabled: false, error: false })
  const [password, setPassword] = useState('')
  const [setup, setSetup] = useState(null) // { secret, uri } while a setup is open
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState(null) // recovery codes, shown once after a confirmed setup
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', ok: false })

  useEffect(() => {
    let alive = true
    phpAdmin('mfa_status').then(({ status, data }) => {
      if (!alive) return
      setInfo(status === 200 ? { loading: false, enabled: !!data?.enabled, error: false } : { loading: false, enabled: false, error: true })
    }).catch(() => { if (alive) setInfo({ loading: false, enabled: false, error: true }) })
    return () => { alive = false }
  }, [])

  function failure(status, token) {
    if (status === 0) return 'Cannot reach the server. Check that the site is up, then retry.'
    if (status === 401 && token === 'bad_credentials') return 'That password is not right.'
    if (status === 401 && token === 'bad_code') return 'That code is not right. Check the app and try again.'
    if (status === 401 || token === 'setup_expired') return 'This setup has ended. Start again.'
    if (status === 409 && token === 'already_enabled') return 'Two-step sign-in is already on.'
    if (status === 409) return 'This setup changed. Start again.'
    if (status === 429) return 'Too many attempts. Start again in a few minutes.'
    if (status === 503 && token === 'mfa_storage_missing') return 'Two-step sign-in cannot be set up on this server yet (the recovery-code table is missing).'
    return 'Could not save. Try again.'
  }

  async function start(e) {
    e.preventDefault()
    setBusy(true); setMsg({ text: '', ok: false })
    const { status, data } = await phpAdmin('mfa_start', { method: 'POST', body: { password } }).catch(() => ({ status: 0, data: null }))
    setBusy(false)
    setPassword('')
    if (status === 200 && data?.secret) setSetup({ secret: data.secret, uri: data.uri })
    else setMsg({ text: failure(status, data?.error), ok: false })
  }

  async function confirm(e) {
    e.preventDefault()
    setBusy(true); setMsg({ text: '', ok: false })
    const { status, data } = await phpAdmin('mfa_confirm', { method: 'POST', body: { code } }).catch(() => ({ status: 0, data: null }))
    setBusy(false)
    if (status === 200 && data?.enabled) {
      setSetup(null); setCode(''); setCodes(Array.isArray(data.recovery_codes) ? data.recovery_codes : [])
      setInfo({ loading: false, enabled: true, error: false })
      setMsg({ text: 'Two-step sign-in is on. Save the recovery codes below.', ok: true })
    } else {
      setMsg({ text: failure(status, data?.error), ok: false })
      if (status === 401 || status === 409 || status === 429) setSetup(null)
    }
  }

  async function cancel() {
    await phpAdmin('mfa_cancel', { method: 'POST', body: {} }).catch(() => null)
    setSetup(null); setCode(''); setMsg({ text: '', ok: false })
  }

  const field = 'mt-1.5 w-full max-w-xs rounded-xl border border-slate-400 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'
  return (
    <section aria-labelledby="twostep-heading" className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
      <h2 id="twostep-heading" className="font-semibold text-slate-800">Two-step sign-in</h2>
      <p className="mt-2">
        At each sign-in, after your password, enter the six-digit code from an authenticator app (Google Authenticator, Microsoft
        Authenticator, 1Password and similar).
      </p>
      <p className="mt-2 font-semibold text-slate-800" role="status">
        {info.loading ? 'Checking…'
          : info.error ? 'Could not read the two-step setting.'
          : info.enabled ? 'Two-step sign-in is on.'
          : 'Two-step sign-in is off.'}
      </p>

      {!info.loading && !info.error && !info.enabled && !setup && !codes && (
        <form onSubmit={start} className="mt-4 space-y-4">
          <div>
            <label htmlFor="twostep-password" className="block font-bold text-slate-800">Your password</label>
            <input id="twostep-password" type="password" required autoComplete="current-password" value={password}
              onChange={(e) => setPassword(e.target.value)} className={field} />
          </div>
          <button type="submit" disabled={busy || !password}
            className="min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
            Set up two-step sign-in
          </button>
        </form>
      )}

      {setup && (
        <div className="mt-4 space-y-4">
          <p>
            In your authenticator app, add an account: choose "enter a setup key" and type this key. On a phone you can also open the
            link below.
          </p>
          <p dir="ltr" className="break-all rounded-xl bg-slate-100 px-3 py-2 font-mono text-base text-slate-900">{setup.secret}</p>
          <a href={setup.uri} className="inline-flex min-h-11 items-center font-semibold text-indigo-700 underline underline-offset-2">Open in the authenticator app</a>
          <form onSubmit={confirm} className="space-y-4">
            <div>
              <label htmlFor="twostep-code" className="block font-bold text-slate-800">Six-digit code from the app</label>
              <input id="twostep-code" type="text" required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6}
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className={field} dir="ltr" />
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={busy || code.length !== 6}
                className="min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
                Turn on
              </button>
              <button type="button" onClick={cancel} disabled={busy}
                className="min-h-11 rounded-xl border border-slate-400 px-5 py-2.5 font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {codes && (
        <div className="mt-4 space-y-3">
          <p className="font-semibold text-slate-800">Recovery codes: each works once if you lose the app. Save them now; they are not shown again.</p>
          <ul dir="ltr" className="grid grid-cols-2 gap-2 font-mono text-base text-slate-900">
            {codes.map((c) => <li key={c} className="rounded-lg bg-slate-100 px-3 py-2">{c}</li>)}
          </ul>
          <button type="button" onClick={() => setCodes(null)}
            className="min-h-11 rounded-xl border border-slate-400 px-5 py-2.5 font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600">
            I have saved them
          </button>
        </div>
      )}

      {msg.text && (
        <p role="alert" className={`mt-3 font-semibold ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.text}</p>
      )}
    </section>
  )
}

// Delivery (DELIVERY 1220): the flat fee, the free-delivery amount and, per governorate, whether it is served, its fee and
// its time text in both languages. Reads and saves the shipping document (admin.php `shipping`, `shipping_save`); the
// server refuses a stale copy (409 shipping_changed) and a price typed into a time text. Money is typed in KWD and sent in
// fils. A governorate's fee left blank follows the flat fee.
function DeliverySettings() {
  const [doc, setDoc] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', ok: false })
  const field = 'mt-1 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

  function load() {
    phpAdmin('shipping').then(({ status, data }) => {
      if (status === 200 && data) { setDoc(data); setErr('') } else setErr('Could not read delivery settings.')
    }).catch(() => setErr('Could not read delivery settings.'))
  }
  useEffect(load, [])

  if (err && !doc) return (
    <section aria-labelledby="delivery-heading" className="rounded-2xl border border-slate-300 bg-white p-6 text-sm text-slate-600">
      <h2 id="delivery-heading" className="font-semibold text-slate-800">Delivery</h2>
      <p className="mt-2 text-rose-800">{err}</p>
    </section>
  )
  if (!doc) return null

  const toKwd = (fils) => (fils == null ? '' : (Number(fils) / 1000).toFixed(3))
  const setZone = (gov, k, v) => setDoc((d) => ({ ...d, zones: { ...d.zones, [gov]: { ...d.zones[gov], [k]: v } } }))

  async function save(e) {
    e.preventDefault()
    setMsg({ text: '', ok: false })
    // Money: a KWD box is read strictly. A blank delivery fee is REFUSED (Number('') is 0, which would make every order
    // ship free); at most three decimals; never negative; never above the shop's limit. The free-delivery box may be blank,
    // which means "never free" and is shown as such before saving.
    const kwd = (text) => {
      const s = String(text ?? '').trim()
      if (!/^\d{1,6}(\.\d{1,3})?$/.test(s)) return null
      return Math.round(Number(s) * 1000)
    }
    const flatText = doc.flatKwd ?? toKwd(doc.flat_fee_fils)
    const flat = kwd(flatText)
    if (flat === null || flat > (doc.limits?.fee_fils ?? 0)) { setMsg({ text: 'Enter the delivery fee in KWD: a number with up to three decimals, within the shop limit. It cannot be blank.', ok: false }); return }
    const freeText = doc.freeKwd ?? toKwd(doc.free_over_fils)
    const free = String(freeText ?? '').trim() === '' ? 0 : kwd(freeText)
    if (free === null || free > (doc.limits?.free_over_fils ?? 0)) { setMsg({ text: 'Enter the free-delivery amount in KWD (0 or blank = never free), within the shop limit.', ok: false }); return }
    const zones = {}
    for (const gov of doc.governorates || []) {
      const z = doc.zones?.[gov] || {}
      const feeText = z.feeKwd ?? (z.fee_fils == null ? '' : toKwd(z.fee_fils))
      const blank = String(feeText ?? '').trim() === ''
      const zoneFee = blank ? null : kwd(feeText)
      if (!blank && (zoneFee === null || zoneFee > (doc.limits?.fee_fils ?? 0))) {
        setMsg({ text: `The fee for ${gov} must be a number in KWD with up to three decimals, or blank for the flat fee.`, ok: false }); return
      }
      zones[gov] = {
        enabled: z.enabled !== false,
        fee_fils: zoneFee,
        time_en: z.time_en ?? '',
        time_ar: z.time_ar ?? '',
      }
    }
    setBusy(true)
    const { status, data } = await phpAdmin('shipping_save', { method: 'POST', body: { v: doc.v, flat_fee_fils: flat, free_over_fils: free, zones } })
      .catch(() => ({ status: 0, data: null }))
    setBusy(false)
    if (status === 200 && data) {
      setDoc(data)
      setMsg({ text: 'Delivery settings saved.', ok: true })
    } else if (status === 409) {
      setMsg({ text: 'Someone else saved delivery settings meanwhile. The page has reloaded; check your changes and save again.', ok: false })
      load()
    } else {
      setMsg({ text: `Could not save delivery settings (${data?.error || status || 'no connection'}).`, ok: false })
    }
  }

  return (
    <section aria-labelledby="delivery-heading" className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
      <h2 id="delivery-heading" className="font-semibold text-slate-800">Delivery</h2>
      <p className="mt-2">The fee customers pay per order, the amount that makes delivery free, and which governorates are served and how long they take.</p>
      <form onSubmit={save} className="mt-4 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block font-semibold text-slate-800">Delivery fee (KWD)
            <input className={field} inputMode="decimal" value={doc.flatKwd ?? toKwd(doc.flat_fee_fils)} onChange={(e) => setDoc({ ...doc, flatKwd: e.target.value })} />
          </label>
          <label className="block font-semibold text-slate-800">Free delivery from (KWD, 0 = never)
            <input className={field} inputMode="decimal" value={doc.freeKwd ?? toKwd(doc.free_over_fils)} onChange={(e) => setDoc({ ...doc, freeKwd: e.target.value })} />
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-start text-sm">
            <caption className="sr-only">Governorates: served, fee and time</caption>
            <thead><tr className="text-start text-xs font-bold text-slate-500">
              <th scope="col" className="p-2">Governorate</th><th scope="col" className="p-2">Served</th>
              <th scope="col" className="p-2">Fee (KWD, blank = flat fee)</th><th scope="col" className="p-2">Time (English)</th><th scope="col" className="p-2">Time (Arabic)</th>
            </tr></thead>
            <tbody>
              {(doc.governorates || []).map((gov) => {
                const z = doc.zones?.[gov] || {}
                return (
                  <tr key={gov} className="border-t border-slate-200">
                    <th scope="row" className="p-2 font-semibold text-slate-800">{gov}</th>
                    {/* The label is the 44 px tap target; the checkbox keeps its own name for screen readers. */}
                    <td className="p-2"><label className="inline-flex h-11 w-11 cursor-pointer items-center justify-center"><input type="checkbox" className="h-6 w-6" aria-label={`${gov} served`} checked={z.enabled !== false} onChange={(e) => setZone(gov, 'enabled', e.target.checked)} /></label></td>
                    <td className="p-2"><input className={field} inputMode="decimal" aria-label={`${gov} fee`} value={z.feeKwd ?? (z.fee_fils == null ? '' : toKwd(z.fee_fils))} onChange={(e) => setZone(gov, 'feeKwd', e.target.value)} /></td>
                    <td className="p-2"><input className={field} aria-label={`${gov} time in English`} value={z.time_en ?? ''} onChange={(e) => setZone(gov, 'time_en', e.target.value)} /></td>
                    <td className="p-2"><input className={field} dir="rtl" aria-label={`${gov} time in Arabic`} value={z.time_ar ?? ''} onChange={(e) => setZone(gov, 'time_ar', e.target.value)} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-60">
            {busy ? 'Saving…' : 'Save delivery settings'}
          </button>
          {msg.text && <p role="status" className={msg.ok ? 'text-emerald-800' : 'text-rose-800'}>{msg.text}</p>}
        </div>
      </form>
    </section>
  )
}

// KNET payments (PAYMENTS 1213): the card gateway's settings, in the admin. The server reports only whether each value is
// saved (never the value); a blank field keeps the saved value (payment_config POST). The resource key must be exactly 16
// characters, which is checked here before anything is sent. The checkout switch saves the same checkout settings the
// checkout reads (settings_save, name checkout): KNET is offered only once the gateway is ready on the server.
function PaymentsSettings() {
  const [info, setInfo] = useState({ loading: true, knet: null, error: false })
  const [checkout, setCheckout] = useState(null)
  const [env, setEnv] = useState('test')
  const [creds, setCreds] = useState({ testId: '', testPass: '', testKey: '', prodId: '', prodPass: '', prodKey: '' })
  const [knetOn, setKnetOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', ok: false })

  function load() {
    phpAdmin('payment_config').then(({ status, data }) => {
      const knet = status === 200 ? data?.knet ?? null : null
      setInfo({ loading: false, knet, error: !knet })
      if (knet?.env === 'production' || knet?.env === 'test') setEnv(knet.env)
    }).catch(() => setInfo({ loading: false, knet: null, error: true }))
  }
  useEffect(() => {
    load()
    let live = true
    fetch(`${phpBase()}/api.php?r=checkout_config`, { credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => { if (live && c) { setCheckout(c); setKnetOn(Array.isArray(c.methods) && c.methods.includes('knet')) } })
      .catch(() => {})
    return () => { live = false }
  }, [])

  const active = info.knet?.credentials?.[env] ?? {}
  const field = 'mt-1.5 w-full rounded-xl border border-slate-400 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'
  const saved = (ok) => (ok ? 'saved' : 'not saved')

  function failure(status, token) {
    if (status === 0) return 'Cannot reach the server. Check that the site is up, then retry.'
    if (status === 401) return 'Your admin session has ended. Reload this page and sign in again.'
    if (status === 409 && token === 'config_missing') return 'The KNET configuration file is missing on the server.'
    return `Could not save (${token || status}). Check the values and try again.`
  }

  async function saveCredentials(e) {
    e.preventDefault()
    const key = env === 'test' ? creds.testKey : creds.prodKey
    if (key !== '' && key.length !== 16) { setMsg({ text: 'The resource key must be exactly 16 characters.', ok: false }); return }
    const k = info.knet
    if (!k) return
    setBusy(true); setMsg({ text: '', ok: false })
    const body = {
      gateway: 'knet', env,
      test_url: k.test_url, production_url: k.production_url, response_url: k.response_url,
      error_url: k.error_url, result_page_url: k.result_page_url,
      test_tranportal_id: creds.testId, test_tranportal_password: creds.testPass, test_resource_key: creds.testKey,
      production_tranportal_id: creds.prodId, production_tranportal_password: creds.prodPass, production_resource_key: creds.prodKey,
    }
    const { status, data } = await phpAdmin('payment_config', { method: 'POST', body }).catch(() => ({ status: 0, data: null }))
    setBusy(false)
    if (status === 200) {
      setCreds({ testId: '', testPass: '', testKey: '', prodId: '', prodPass: '', prodKey: '' })
      setMsg({ text: 'KNET settings saved.', ok: true })
      load()
    } else setMsg({ text: failure(status, data?.error), ok: false })
  }

  async function saveCheckout() {
    if (!checkout) return
    const enabled = new Set(Array.isArray(checkout.methods) ? checkout.methods : ['cod'])
    if (knetOn) enabled.add('knet'); else enabled.delete('knet')
    if (enabled.size === 0) { setMsg({ text: 'Keep at least one payment method on (cash on delivery or KNET).', ok: false }); return }
    const value = {
      delivery_fee: checkout.delivery_fee ?? 0,
      default_method: enabled.has(checkout.default_method) ? checkout.default_method : [...enabled][0],
      notice_en: checkout.notice_en ?? '', notice_ar: checkout.notice_ar ?? '',
      knet: enabled.has('knet'), cod: enabled.has('cod'),
    }
    setBusy(true); setMsg({ text: '', ok: false })
    const { status, data } = await phpAdmin('settings_save', { method: 'POST', body: { name: 'checkout', value } }).catch(() => ({ status: 0, data: null }))
    setBusy(false)
    if (status === 200) {
      setCheckout({ ...checkout, methods: [...enabled] })
      setMsg({ text: knetOn ? 'KNET is offered at checkout.' : 'KNET is hidden at checkout.', ok: true })
    } else setMsg({ text: failure(status, data?.error), ok: false })
  }

  return (
    <section aria-labelledby="payments-heading" className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
      <h2 id="payments-heading" className="font-semibold text-slate-800">Payments: KNET</h2>
      <p className="mt-2">
        KNET is the card payment at checkout. Enter the Tranportal ID, password and the 16-character resource key from the bank.
        Blank fields keep what is saved. The values are never shown again.
      </p>
      <p className="mt-2 font-semibold text-slate-800" role="status">
        {info.loading ? 'Checking…'
          : info.error ? 'Could not read the KNET settings.'
          : !info.knet?.installed ? 'The KNET settings file is not installed on this server, so KNET cannot be configured here.'
          : null}
      </p>
      {info.knet?.installed && (
        <ul className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-4" aria-label="KNET readiness">
          {[
            ['Tranportal ID', active.has_tranportal_id],
            ['Tranportal password', active.has_tranportal_password],
            ['Resource key', active.has_resource_key],
          ].map(([label, ok]) => (
            <li key={label} className="flex items-center justify-between gap-3">
              <span className="font-semibold text-slate-800">{label}</span>
              <span className={ok ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>{ok ? 'Saved' : 'Missing'}</span>
            </li>
          ))}
          <li className="flex items-center justify-between gap-3">
            <span className="font-semibold text-slate-800">Offered at checkout</span>
            <span className={knetOn ? 'font-bold text-emerald-700' : 'font-bold text-slate-500'}>{knetOn ? 'On' : 'Off'}</span>
          </li>
        </ul>
      )}

      {info.knet?.installed && (
        <form onSubmit={saveCredentials} className="mt-6 space-y-4">
          <h3 className="font-bold text-slate-800">1. Credentials from the bank</h3>
          <div>
            <label htmlFor="knet-env" className="block font-bold text-slate-800">Environment</label>
            <select id="knet-env" value={env} onChange={(e) => setEnv(e.target.value)} className={field + ' max-w-xs'}>
              <option value="test">Test</option>
              <option value="production">Production (real payments)</option>
            </select>
            {env === 'production' && (
              <p className="mt-2 font-semibold text-rose-700">Production takes real card payments. Enter the production values only.</p>
            )}
          </div>
          <div>
            <label htmlFor="knet-id" className="block font-bold text-slate-800">Tranportal ID</label>
            <input id="knet-id" type="text" dir="ltr" autoComplete="off" value={env === 'test' ? creds.testId : creds.prodId}
              placeholder={active.has_tranportal_id ? 'saved: leave blank to keep' : ''}
              onChange={(e) => setCreds({ ...creds, [env === 'test' ? 'testId' : 'prodId']: e.target.value })} className={field} />
          </div>
          <div>
            <label htmlFor="knet-pass" className="block font-bold text-slate-800">Tranportal password</label>
            <input id="knet-pass" type="password" dir="ltr" autoComplete="new-password" value={env === 'test' ? creds.testPass : creds.prodPass}
              placeholder={active.has_tranportal_password ? 'saved: leave blank to keep' : ''}
              onChange={(e) => setCreds({ ...creds, [env === 'test' ? 'testPass' : 'prodPass']: e.target.value })} className={field} />
          </div>
          <div>
            <label htmlFor="knet-key" className="block font-bold text-slate-800">Resource key (16 characters)</label>
            <input id="knet-key" type="password" dir="ltr" autoComplete="new-password" maxLength={16} value={env === 'test' ? creds.testKey : creds.prodKey}
              aria-describedby="knet-key-count"
              placeholder={active.has_resource_key ? 'saved: leave blank to keep' : ''}
              onChange={(e) => setCreds({ ...creds, [env === 'test' ? 'testKey' : 'prodKey']: e.target.value })} className={field} />
            <p id="knet-key-count" className="mt-1 text-sm text-slate-600">
              {(env === 'test' ? creds.testKey : creds.prodKey).length}/16 characters
              {(env === 'test' ? creds.testKey : creds.prodKey).length > 0 && (env === 'test' ? creds.testKey : creds.prodKey).length !== 16 && ' · must be exactly 16'}
            </p>
          </div>
          <button type="submit" disabled={busy}
            className="min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
            Save KNET settings
          </button>
        </form>
      )}

      <div className="mt-6 space-y-3 border-t border-slate-200 pt-4">
        <h3 className="font-bold text-slate-800">2. Checkout</h3>
        <p>KNET is offered to shoppers only after the credentials above are saved.</p>
        <label className="flex min-h-11 items-center gap-3 font-semibold text-slate-800">
          <input type="checkbox" checked={knetOn} onChange={(e) => setKnetOn(e.target.checked)} className="h-5 w-5 accent-indigo-600" />
          Offer KNET at checkout
        </label>
        <button type="button" onClick={saveCheckout} disabled={busy || !checkout}
          className="min-h-11 rounded-xl border border-slate-400 px-5 py-2.5 font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
          Save checkout methods
        </button>
      </div>

      {msg.text && (
        <p role="alert" className={`mt-3 font-semibold ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.text}</p>
      )}
    </section>
  )
}

// T-Pay (CBK payment link, TPAY 1214): the bank's Merchant API ID (ClientId), Merchant API Password (ClientSecret) and
// Merchant Encrypted account key (ENCRP_KEY), the return URL, and the two Merchant Server IPs. The server reports only
// whether each value is saved; a blank field keeps the saved value (payment_config gateway tpay, payment_server_ips).
// The Merchant Server IP 1 is the shop's VPS address, which must also be registered with CBK.
function TpaySettings() {
  const [info, setInfo] = useState({ loading: true, tpay: null, error: false })
  const [ips, setIps] = useState({ server_ip_1: '', server_ip_2: '' })
  const [env, setEnv] = useState('test')
  const [creds, setCreds] = useState({ testId: '', testSecret: '', testKey: '', prodId: '', prodSecret: '', prodKey: '' })
  const [returnUrl, setReturnUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', ok: false })

  function load() {
    phpAdmin('payment_config').then(({ status, data }) => {
      const tpay = status === 200 ? data?.tpay ?? null : null
      setInfo({ loading: false, tpay, error: !tpay })
      if (tpay?.env === 'production' || tpay?.env === 'test') setEnv(tpay.env)
      setReturnUrl(tpay?.return_url ?? '')
    }).catch(() => setInfo({ loading: false, tpay: null, error: true }))
    phpAdmin('payment_server_ips').then(({ status, data }) => {
      if (status === 200 && data) setIps({ server_ip_1: data.server_ip_1 ?? '', server_ip_2: data.server_ip_2 ?? '' })
    }).catch(() => {})
  }
  useEffect(() => { load() }, [])

  const active = info.tpay?.credentials?.[env] ?? {}
  const field = 'mt-1.5 w-full rounded-xl border border-slate-400 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'
  const saved = (ok) => (ok ? 'saved' : 'not saved')

  function failure(status, token) {
    if (status === 0) return 'Cannot reach the server. Check that the site is up, then retry.'
    if (status === 401) return 'Your admin session has ended. Reload this page and sign in again.'
    if (token === 'merchant_credentials_required') return 'Enter the Merchant API ID and the Merchant API Password.'
    if (token === 'encrypted_account_key_required') return 'Enter the Merchant Encrypted account key.'
    if (token === 'invalid_return_url') return 'The return URL must be an https address on sporta.com.kw.'
    if (token === 'invalid_server_ip') return 'A server IP must be a valid IP address.'
    return `Could not save (${token || status}). Check the values and try again.`
  }

  async function saveCredentials(e) {
    e.preventDefault()
    setBusy(true); setMsg({ text: '', ok: false })
    const body = {
      gateway: 'tpay', env, return_url: returnUrl,
      test_client_id: creds.testId, test_client_secret: creds.testSecret, test_encrp_key: creds.testKey,
      production_client_id: creds.prodId, production_client_secret: creds.prodSecret, production_encrp_key: creds.prodKey,
    }
    const { status, data } = await phpAdmin('payment_config', { method: 'POST', body }).catch(() => ({ status: 0, data: null }))
    setBusy(false)
    if (status === 200) {
      setCreds({ testId: '', testSecret: '', testKey: '', prodId: '', prodSecret: '', prodKey: '' })
      setMsg({ text: 'T-Pay settings saved.', ok: true })
      load()
    } else setMsg({ text: failure(status, data?.error), ok: false })
  }

  async function saveIps(e) {
    e.preventDefault()
    setBusy(true); setMsg({ text: '', ok: false })
    const { status, data } = await phpAdmin('payment_server_ips', { method: 'POST', body: ips }).catch(() => ({ status: 0, data: null }))
    setBusy(false)
    if (status === 200) setMsg({ text: 'Server IPs saved.', ok: true })
    else setMsg({ text: failure(status, data?.error), ok: false })
  }

  return (
    <section aria-labelledby="tpay-heading" className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
      <h2 id="tpay-heading" className="font-semibold text-slate-800">Payments: T-Pay (CBK)</h2>
      <p className="mt-2">
        T-Pay sends the customer to the bank's payment page. Enter the Merchant API ID, the Merchant API Password and the
        Merchant Encrypted account key from CBK. Blank fields keep what is saved, and the values are never shown again.
      </p>
      <p className="mt-2 font-semibold text-slate-800" role="status">
        {info.loading ? 'Checking…'
          : info.error ? 'Could not read the T-Pay settings.'
          : !info.tpay?.installed ? 'The T-Pay settings file is not installed on this server.'
          : `Environment: ${info.tpay?.env ?? 'test'} · Merchant API ID ${saved(active.has_client_id)} · password ${saved(active.has_client_secret)} · encrypted key ${saved(active.has_encrp_key)}`}
      </p>

      {info.tpay?.installed && (
        <form onSubmit={saveCredentials} className="mt-4 space-y-4">
          <div>
            <label htmlFor="tpay-env" className="block font-bold text-slate-800">Environment</label>
            <select id="tpay-env" value={env} onChange={(e) => setEnv(e.target.value)} className={field + ' max-w-xs'}>
              <option value="test">Test</option>
              <option value="production">Production</option>
            </select>
          </div>
          <div>
            <label htmlFor="tpay-id" className="block font-bold text-slate-800">Merchant API ID [ClientId]</label>
            <input id="tpay-id" type="text" dir="ltr" autoComplete="off" value={env === 'test' ? creds.testId : creds.prodId}
              placeholder={active.has_client_id ? 'saved: leave blank to keep' : ''}
              onChange={(e) => setCreds({ ...creds, [env === 'test' ? 'testId' : 'prodId']: e.target.value })} className={field} />
          </div>
          <div>
            <label htmlFor="tpay-secret" className="block font-bold text-slate-800">Merchant API Password [ClientSecret]</label>
            <input id="tpay-secret" type="password" dir="ltr" autoComplete="new-password" value={env === 'test' ? creds.testSecret : creds.prodSecret}
              placeholder={active.has_client_secret ? 'saved: leave blank to keep' : ''}
              onChange={(e) => setCreds({ ...creds, [env === 'test' ? 'testSecret' : 'prodSecret']: e.target.value })} className={field} />
          </div>
          <div>
            <label htmlFor="tpay-key" className="block font-bold text-slate-800">Merchant Encrypted account key [ENCRP_KEY]</label>
            <input id="tpay-key" type="password" dir="ltr" autoComplete="new-password" value={env === 'test' ? creds.testKey : creds.prodKey}
              placeholder={active.has_encrp_key ? 'saved: leave blank to keep' : ''}
              onChange={(e) => setCreds({ ...creds, [env === 'test' ? 'testKey' : 'prodKey']: e.target.value })} className={field} />
          </div>
          <div>
            <label htmlFor="tpay-return" className="block font-bold text-slate-800">Merchant Return URL</label>
            <input id="tpay-return" type="url" dir="ltr" autoComplete="off" value={returnUrl} onChange={(e) => setReturnUrl(e.target.value)} className={field} />
          </div>
          <button type="submit" disabled={busy}
            className="min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
            Save T-Pay settings
          </button>
        </form>
      )}

      <form onSubmit={saveIps} className="mt-6 space-y-4 border-t border-slate-200 pt-4">
        <p className="font-semibold text-slate-800">Merchant Server IPs</p>
        <div>
          <label htmlFor="tpay-ip1" className="block font-bold text-slate-800">Merchant Server IP 1</label>
          <input id="tpay-ip1" type="text" dir="ltr" inputMode="decimal" value={ips.server_ip_1}
            onChange={(e) => setIps({ ...ips, server_ip_1: e.target.value })} className={field} />
        </div>
        <div>
          <label htmlFor="tpay-ip2" className="block font-bold text-slate-800">Merchant Server IP 2</label>
          <input id="tpay-ip2" type="text" dir="ltr" inputMode="decimal" value={ips.server_ip_2}
            onChange={(e) => setIps({ ...ips, server_ip_2: e.target.value })} className={field} />
        </div>
        <button type="submit" disabled={busy}
          className="min-h-11 rounded-xl border border-slate-400 px-5 py-2.5 font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
          Save server IPs
        </button>
      </form>

      {msg.text && (
        <p role="alert" className={`mt-3 font-semibold ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.text}</p>
      )}
    </section>
  )
}

// Financial statements (XBRL). A period of up to a year: the figures are shown first, then the XBRL file can be saved.
// The definitions are in dropin/php-store/xbrl.php; the entity identifier is a placeholder until the legal one is set.
const K = (n) => (Number(n ?? 0)).toFixed(3)
function FinancialStatements() {
  // The Kuwait calendar day, not the UTC one: between midnight and 03:00 in
  // Kuwait the UTC date is still yesterday, so "to" opened on the wrong day and
  // a statement pulled in the small hours stopped a day short. xbrl.php cuts its
  // periods at the shop's own midnight (ACCOUNTING-1118), and this matches it.
  const todayKw = kuwaitDay()
  const [from, setFrom] = useState(`${todayKw.slice(0, 4)}-01-01`)
  const [to, setTo] = useState(todayKw)
  const [figures, setFigures] = useState(null)
  const [msg, setMsg] = useState({ text: '', ok: false })
  const [busy, setBusy] = useState(false)

  async function show() {
    setBusy(true); setMsg({ text: '', ok: false }); setFigures(null)
    const { status, data } = await phpAdmin(`xbrl_export&from=${from}&to=${to}&format=json`).catch(() => ({ status: 0, data: null }))
    setBusy(false)
    if (status === 200) setFigures(data)
    else setMsg({ text: status === 400 ? 'Choose a period that starts before it ends and is at most a year long.' : 'Could not load the figures.', ok: false })
  }

  async function download() {
    setBusy(true)
    try {
      const res = await fetch(`${phpBase()}/admin.php?r=xbrl_export&from=${from}&to=${to}`, { credentials: 'include', headers: { 'X-Sporta-Admin': '1' } })
      if (!res.ok) throw new Error(String(res.status))
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a'); a.href = url; a.download = `sporta-financials-${from}-${to}.xbrl`
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMsg({ text: 'XBRL file saved.', ok: true })
    } catch {
      setMsg({ text: 'Could not create the XBRL file. Check the period and sign in again.', ok: false })
    }
    setBusy(false)
  }

  const field = 'mt-1.5 w-full max-w-xs rounded-xl border border-slate-400 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'
  const row = (label, value) => (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-2"><span>{label}</span><span className="font-semibold tabular-nums text-slate-900">{value}</span></div>
  )
  return (
    <section aria-labelledby="fs-heading" className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
      <h2 id="fs-heading" className="font-semibold text-slate-800">Financial statements (XBRL)</h2>
      <p className="mt-2">
        Revenue, cost of sales, gross profit, stock on hand and profit for a period, as an XBRL file (IFRS taxonomy, KWD).
        Cost of sales counts only items that have a cost; the figures show how many lines had none.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="fs-from" className="block font-bold text-slate-800">From</label>
          <input id="fs-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="fs-to" className="block font-bold text-slate-800">To</label>
          <input id="fs-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className={field} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={show} disabled={busy || !from || !to}
          className="min-h-11 rounded-xl border border-slate-400 px-5 py-2.5 font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
          Show figures
        </button>
        <button type="button" onClick={download} disabled={busy || !from || !to}
          className="min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">
          Download XBRL file
        </button>
      </div>
      {figures && (
        <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          {row('Paid orders', figures.PaidOrders)}
          {row('Revenue (KWD)', K(figures.Revenue))}
          {row('Cost of sales (KWD)', K(figures.CostOfSales))}
          {row('Gross profit (KWD)', K(figures.GrossProfit))}
          {row('Delivery fees (KWD)', K(figures.OtherIncome))}
          {row('Expenses from settings (KWD)', K(figures.Expenses))}
          {row('Profit (KWD)', K(figures.ProfitLoss))}
          {row('Stock on hand, end of period (KWD)', K(figures.Inventories))}
          {row('Lines without a cost (not in cost of sales)', figures.CostMissingLines)}
        </div>
      )}
      {msg.text && <p role="alert" className={`mt-3 font-semibold ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.text}</p>}
    </section>
  )
}

// The home-screen app. On Chrome and Android the button is the browser's own install dialog, and it shows only when the browser
// offers one. On an iPhone or iPad, Safari never offers one, so the card says what to tap (Share, then Add to Home Screen).
// An app that is already installed gets one line instead.
function InstallSettings() {
  const { lang } = useLang()
  const tx = (en, ar) => (lang === 'ar' ? ar : en)
  const [state, setState] = useState(() => installState())
  const [note, setNote] = useState('')
  useEffect(() => subscribeInstall(() => setState(installState())), [])
  const box = 'rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600'
  const install = async () => {
    const result = await promptInstall()
    setState(installState())
    setNote(
      result === 'accepted'
        ? tx('Installed. Open Sporta Admin from your home screen.', 'تم التثبيت. افتح Sporta Admin من الشاشة الرئيسية.')
        : result === 'dismissed'
          ? tx('Not installed.', 'لم يتم التثبيت.')
          : tx('The browser did not show its install dialog. Use its menu instead.', 'لم يعرض المتصفح نافذة التثبيت. استخدم قائمته بدلًا من ذلك.'),
    )
  }
  if (state.installed) {
    return (
      <section aria-labelledby="install-heading" className={box}>
        <p id="install-heading" className="font-semibold text-slate-800">{tx('Sporta Admin on this phone', 'Sporta Admin على هذا الهاتف')}</p>
        <p className="mt-2">
          {tx('The app is installed. Open it from your home screen: it runs full screen, like an app.', 'التطبيق مثبّت. افتحه من الشاشة الرئيسية، ويعمل بملء الشاشة كأي تطبيق.')}
        </p>
      </section>
    )
  }
  return (
    <section aria-labelledby="install-heading" className={box}>
      <p id="install-heading" className="font-semibold text-slate-800">{tx('Install on this phone', 'ثبّت التطبيق على هاتفك')}</p>
      {state.canPrompt ? (
        <>
          <p className="mt-2">
            {tx('Add Sporta Admin to your home screen. It opens full screen, like an app, and needs no app store.', 'أضف Sporta Admin إلى الشاشة الرئيسية. يفتح بملء الشاشة كأي تطبيق، ولا يحتاج إلى متجر تطبيقات.')}
          </p>
          <button
            type="button"
            onClick={install}
            className="mt-4 min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            {tx('Install Sporta Admin', 'تثبيت Sporta Admin')}
          </button>
        </>
      ) : isIos() ? (
        <p className="mt-2">
          {tx(
            'On an iPhone or iPad, open this page in Safari, tap the Share button, then "Add to Home Screen". The app opens full screen, with its own icon.',
            'على iPhone أو iPad، افتح هذه الصفحة في سفاري، ثم اضغط زر المشاركة، ثم "إضافة إلى الشاشة الرئيسية". يفتح التطبيق بملء الشاشة وبأيقونته الخاصة.',
          )}
        </p>
      ) : (
        <p className="mt-2">
          {tx('Your browser adds it from its menu: "Install app" or "Add to Home screen".', 'يضيفه المتصفح من قائمته: "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".')}
        </p>
      )}
      {note && <p role="status" className="mt-3 font-semibold text-slate-800">{note}</p>}
    </section>
  )
}

// What shoppers thought of Sporta AI. The unhelpful questions are the list of things to teach it.
function AssistantFeedback() {
  const { lang } = useLang()
  const tx = (en, ar) => (lang === 'ar' ? ar : en)
  const [d, setD] = useState(null)
  useEffect(() => {
    let live = true
    fetchAssistantFeedback().then((r) => { if (live) setD(r) })
    return () => { live = false }
  }, [])
  const items = d?.items ?? []
  return (
    <section aria-labelledby="ai-feedback-heading" className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
      <h2 id="ai-feedback-heading" className="font-semibold text-slate-800">{tx('Sporta AI feedback', 'تقييم سبورتا AI')}</h2>
      {!d && <p className="mt-2">{tx('Loading…', 'جارٍ التحميل…')}</p>}
      {d?.error && <p role="alert" className="mt-2 text-amber-800">{d.error}</p>}
      {d && !d.error && (
        <>
          <p className="mt-2 font-bold text-slate-800">
            {tx('Helpful', 'مفيد')}: {d.up} · {tx('Not helpful', 'غير مفيد')}: {d.down}
          </p>
          {items.length === 0
            ? <p className="mt-2">{tx('No unhelpful answers yet.', 'لا توجد ردود غير مفيدة بعد.')}</p>
            : (
              <ul className="mt-3 divide-y divide-slate-200">
                {items.map((x, n) => (
                  <li key={n} className="py-3">
                    <p dir="auto" className="font-semibold text-slate-800">{x.q}</p>
                    <p dir="auto" className="mt-1">{x.a}</p>
                    <p dir="ltr" className="mt-1 text-xs text-slate-500">{String(x.at).slice(0, 10)}</p>
                  </li>
                ))}
              </ul>
            )}
        </>
      )}
    </section>
  )
}

// Sporta AI on WhatsApp: the four values that connect the shop's number, and the two that Meta asks for in return.
// WHATSAPP.md has the steps in Meta's console.
function WhatsappAi() {
  const { lang } = useLang()
  const tx = (en, ar) => (lang === 'ar' ? ar : en)
  const [d, setD] = useState(null)
  const [form, setForm] = useState({ enabled: false, phone_id: '', token: '', secret: '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState({ text: '', ok: true })
  const [tested, setTested] = useState(false)
  const field = 'mt-1 block min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-slate-900'
  const show = (r) => { setD(r); setForm({ enabled: r.enabled, phone_id: r.phone_id, token: '', secret: '' }) }
  useEffect(() => {
    let live = true
    fetchWhatsappAi().then((r) => { if (live) { if (r.error || r.needsMigration) setD({ error: r.error ?? '—' }); else show(r) } })
    return () => { live = false }
  }, [])
  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg({ text: '', ok: true })
    const r = await saveWhatsappAi(form)
    setBusy(false)
    if (r.error) return setMsg({ text: r.error, ok: false })
    show(r)
    setTested(false)
    setMsg({ text: r.enabled ? tx('Saved. Sporta AI answers on WhatsApp.', 'تم الحفظ. سبورتا AI يرد على واتساب.') : tx('Saved. WhatsApp answers are off.', 'تم الحفظ. الرد على واتساب متوقف.'), ok: true })
  }
  const test = async () => {
    setBusy(true); setMsg({ text: '', ok: true })
    const r = await testWhatsappAi()
    setBusy(false)
    if (r.error) return setMsg({ text: r.error, ok: false })
    setTested(Boolean(r.ok))
    setMsg(r.ok
      ? { text: `${tx('Connected to', 'متصل بالرقم')} ${r.number}${r.name ? ` (${r.name})` : ''}`, ok: true }
      : { text: `${tx('Meta refused the connection:', 'رفضت Meta الاتصال:')} ${r.reason}`, ok: false })
  }
  const kept = tx('Saved. Leave empty to keep it.', 'محفوظ. اتركه فارغًا للإبقاء عليه.')
  // Where the set-up stands, from what is saved (and whether Check the connection passed in this visit).
  // Step 2 happens in Meta's console, which this page cannot read, so it is never marked Done.
  const haveAll = Boolean(d && !d.error && d.phone_id && d.token_set && d.secret_set)
  const tag = (done) => <span className={done ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-800'}>{done ? tx('Done', 'تم') : tx('Not yet', 'لم يتم بعد')}</span>
  const status = !d || d.error ? null : d.enabled
    ? tx('Status: answering customers on WhatsApp.', 'الحالة: يرد على العملاء في واتساب.')
    : haveAll
      ? tx('Status: saved, but switched off. Finish steps 3 and 4.', 'الحالة: محفوظ لكنه متوقف. أكمل الخطوتين ٣ و٤.')
      : tx('Status: not set up. Start with step 1.', 'الحالة: غير مُعدّ. ابدأ بالخطوة ١.')
  return (
    <section aria-labelledby="wa-ai-heading" className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
      <h2 id="wa-ai-heading" className="font-semibold text-slate-800">{tx('Sporta AI on WhatsApp', 'سبورتا AI على واتساب')}</h2>
      <p className="mt-2">{tx(
        'Answers customers who message the shop’s WhatsApp number. A customer who sends “agent” is passed to your e-mail, and the assistant stays quiet in that chat for 12 hours.',
        'يرد على العملاء الذين يراسلون رقم واتساب المتجر. من يكتب «موظف» تصل رسالته إلى بريدك، ويصمت المساعد في محادثته ١٢ ساعة.')}</p>
      {!d && <p className="mt-2">{tx('Loading…', 'جارٍ التحميل…')}</p>}
      {d?.error && <p role="alert" className="mt-2 text-amber-800">{d.error}</p>}
      {d && !d.error && (
        <>
          <p className="mt-4 font-bold text-slate-800">{status}</p>
          <ol className="mt-3 grid max-w-xl list-decimal gap-3 ps-6">
            <li>
              {tx('Fill in the phone number ID, the access token and the app secret below, then press Save.', 'املأ معرّف رقم الهاتف ورمز الوصول وسر التطبيق أدناه، ثم اضغط حفظ.')}{' '}{tag(haveAll)}
            </li>
            <li>
              {tx('In Meta → WhatsApp → Configuration, paste the callback URL and the verify token shown below, and subscribe to the messages field. This page cannot see Meta’s answer, so step 3 is the check.', 'في Meta ← واتساب ← الإعداد، ألصق رابط الاستدعاء ورمز التحقق المعروضين أدناه، واشترك في حقل messages. لا تستطيع هذه الصفحة رؤية رد Meta، لذلك الخطوة ٣ هي الفحص.')}{' '}
              <span className="font-semibold text-slate-700">{tx('Do this in Meta', 'افعل هذا في Meta')}</span>
            </li>
            <li>
              {tx('Press Check the connection. It must say Connected.', 'اضغط تحقق من الاتصال. يجب أن تظهر كلمة «متصل».')}{' '}{tag(tested)}
            </li>
            <li>
              {tx('Tick Answer customers on WhatsApp, then press Save.', 'فعّل «الرد على العملاء في واتساب» ثم اضغط حفظ.')}{' '}{tag(Boolean(d.enabled))}
            </li>
          </ol>
        <form onSubmit={save} className="mt-4 grid max-w-xl gap-4">
          <div>
            <label htmlFor="wa-phone-id" className="block font-bold text-slate-800">{tx('Phone number ID', 'معرّف رقم الهاتف')}</label>
            <input id="wa-phone-id" dir="ltr" inputMode="numeric" autoComplete="off" maxLength={20} value={form.phone_id}
              onChange={(e) => setForm({ ...form, phone_id: e.target.value.trim() })} className={field} />
          </div>
          <div>
            <label htmlFor="wa-token" className="block font-bold text-slate-800">{tx('Access token', 'رمز الوصول')}</label>
            <input id="wa-token" type="password" dir="ltr" autoComplete="off" value={form.token} aria-describedby="wa-token-note"
              onChange={(e) => setForm({ ...form, token: e.target.value.trim() })} className={field} />
            <p id="wa-token-note" className="mt-1">{d.token_set ? kept : tx('From a System User in Meta. A test token stops working after a day.', 'من مستخدم نظام في Meta. الرمز التجريبي يتوقف بعد يوم.')}</p>
          </div>
          <div>
            <label htmlFor="wa-secret" className="block font-bold text-slate-800">{tx('App secret', 'سر التطبيق')}</label>
            <input id="wa-secret" type="password" dir="ltr" autoComplete="off" value={form.secret} aria-describedby="wa-secret-note"
              onChange={(e) => setForm({ ...form, secret: e.target.value.trim() })} className={field} />
            <p id="wa-secret-note" className="mt-1">{d.secret_set ? kept : tx('Meta app → App settings → Basic.', 'تطبيق Meta ← إعدادات التطبيق ← أساسي.')}</p>
          </div>
          <label className="flex min-h-11 items-center gap-3 font-bold text-slate-800">
            <input type="checkbox" className="h-6 w-6" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
            {tx('Answer customers on WhatsApp', 'الرد على العملاء في واتساب')}
          </label>
          <div className="rounded-xl border border-slate-300 p-4">
            <p className="font-bold text-slate-800">{tx('Paste these into Meta → WhatsApp → Configuration', 'ألصق هذين في Meta ← واتساب ← الإعداد')}</p>
            <p className="mt-2">{tx('Callback URL', 'رابط الاستدعاء')}: <code dir="ltr" className="select-all break-all text-slate-900">{d.webhook}</code></p>
            <p className="mt-1">{tx('Verify token', 'رمز التحقق')}: {d.verify
              ? <code dir="ltr" className="select-all break-all text-slate-900">{d.verify}</code>
              : tx('press Save once to create it', 'اضغط حفظ مرة واحدة لإنشائه')}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy}
              className="min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">{tx('Save', 'حفظ')}</button>
            <button type="button" onClick={test} disabled={busy || !d.token_set || !d.phone_id}
              className="min-h-11 rounded-xl border border-slate-400 px-5 py-2.5 font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60">{tx('Check the connection', 'تحقق من الاتصال')}</button>
          </div>
          {!(d.token_set && d.phone_id) && <p className="mt-2">{tx('Check the connection needs the phone number ID and the access token saved first.', 'يحتاج التحقق من الاتصال إلى حفظ معرّف رقم الهاتف ورمز الوصول أولًا.')}</p>}
          {msg.text && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-800'}>{msg.text}</p>}
        </form>
        </>
      )}
    </section>
  )
}

export default function Settings() {
  const { lang } = useLang()
  const tx = (en, ar) => (lang === 'ar' ? ar : en)
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-800">Settings</h1>

      <InstallSettings />

      <TwoStepSettings />

      <PaymentsSettings />
      <DeliverySettings />

      <TpaySettings />

      <PasscodeSettings />

      <FinancialStatements />

      <WhatsappAi />

      <AssistantFeedback />

      <div className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
        <p className="font-semibold text-slate-800">{tx('Your sign-in', 'تسجيل دخولك')}</p>
        {/* Clearing admin_users deletes every admin account with its passcode, two-step and Google data, and
            setup-admin.php needs the cron_key and an empty table. The warning comes before the steps, and the
            backup is named first, so nobody starts over by accident (PCS-17). */}
        <p className="mt-2">
          {lang === 'ar' ? (
            <>
              البريد الإلكتروني وكلمة المرور، ينشئهما الخادم. خمس محاولات بكلمة مرور خاطئة تقفل الحساب لمدة خمس عشرة دقيقة.
              إعادة البدء الكامل هي الملاذ الأخير: خذ نسخة احتياطية من قاعدة البيانات أولًا، لأن تفريغ جدول{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5">admin_users</code> يحذف كل حسابات الإدارة مع رمز المرور
              وخطوة التحقق الثانية وربط حساب Google. ثم أفرغ هذا الجدول من phpMyAdmin وشغّل{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5">api/setup-admin.php</code> من جديد. الصفحة تطلب{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5">cron_key</code> من ملف config.php، وترفض العمل ما دام
              يوجد أي حساب إدارة. بعد ذلك احذف هذا الملف.
            </>
          ) : (
            <>
              Email and password, created on the server. Five wrong passwords lock the account for fifteen minutes.
              Starting over is a last resort: back up the database first, because clearing{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5">admin_users</code> deletes every admin account, with its
              passcode, two-step sign-in and Google link. Then clear that table in phpMyAdmin and run{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5">api/setup-admin.php</code> again. It asks for the{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5">cron_key</code> from config.php, and it refuses to run
              while any admin account exists. Then delete that file.
            </>
          )}
        </p>
      </div>

      <div className="rounded-2xl border border-slate-300 bg-white p-6 text-sm leading-relaxed text-slate-600">
        <p className="font-semibold text-slate-800">{tx('Product photos', 'صور المنتجات')}</p>
        {/* The product route (admin.php product_image_upload) writes the file unchanged, PNG/JPEG/WebP up to 10 MiB,
            into the media folder, so the old "upload into public_html" instruction was wrong (PCS-18). */}
        <p className="mt-2">
          {tx(
            'Product photos are uploaded one file at a time with the photo uploader in the admin: PNG, JPEG or WebP, up to 10 MB. The file is saved exactly as sent, with no resizing or re-encoding, and the product is pointed at the new path, for example /images/products/name.jpg. Brand logos and hero slides are stored in the database and are uploaded on the Brands and Slides tabs.',
            'ترفع صور المنتجات ملفًا تلو الآخر من أداة رفع الصور في لوحة الإدارة: PNG أو JPEG أو WebP، بحد أقصى 10 ميغابايت. يُحفظ الملف كما أُرسل تمامًا، دون تصغير أو إعادة ترميز، ويُربط المنتج بالمسار الجديد، مثل /images/products/name.jpg. شعارات العلامات التجارية وشرائح الصفحة الرئيسية تُخزَّن في قاعدة البيانات، وتُرفع من تبويبي العلامات التجارية والشرائح.',
          )}
        </p>
      </div>
    </div>
  )
}
