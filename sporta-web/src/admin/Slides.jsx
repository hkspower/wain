import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fetchSlides, saveSlide, deleteSlide, reorderSlides, saveSettings } from './api'
import { Notice } from './Notice'
import { IconClose, IconImage } from '../components/icons'
import { IcDown, IcUp } from './ui'
import { useDialog, confirmDiscard } from './useDialog'
import { downscaleImage, ACCEPTED_ATTR } from './lib/downscaleImage'
import { useLang } from '../i18n/LanguageContext'

// The home hero: the slides themselves, and how they play.
//
// THE PHOTOGRAPH NEVER TRAVELS AS A FILE. It is read in the browser,
// downscaled on a canvas and sent as a data: URL that lands in a database row
// — the same rule the brand logos follow, because an upload endpoint has to
// write into the web root and the live server already carried one of those
// (sporta-deploy.php, answering to anyone on the internet).
//
// It comes back as a URL rather than base64, though, and that difference is
// the whole reason this is affordable. A hero photograph is two orders of
// magnitude bigger than a logo; api.php?r=slide_image serves the bytes with a
// content hash in the URL and a one-year immutable cache, so the home page
// pays one cacheable request per slide — exactly what a file would have cost —
// and nothing on the server needs write access to anything.
//
// The downscale is not a nicety either. A photo off a phone is 4–12 MB; at
// 1600px and WebP it is around 200 kB, and the server caps what it will store (see SLIDE_STEPS)
// anyway. This is what stops the admin hitting that cap on every save.

// The sharpest a slide photograph is kept. A full-width desktop hero is ~1280-1536 CSS px wide and a
// 2x screen draws it at 2560-3072 device px, so 1600 px upscaled into that box looked soft (owner,
// 2026-12-30: "fix heros images quality"). 3200 px at high quality (the size the older slides already have) fits the server's ~900 kB photo cap
// for most photographs; a photograph that does not fit steps down through SLIDE_STEPS below.
const MAX_EDGE = 3200
const QUALITY = 0.9
// The server refuses anything over STORE_HERO_MAX (1,200,000 characters of base64, ~900 kB of image).
// Stay well under it so the JSON that wraps the row can never tip a save over the cap.
const SLIDE_MAX_CHARS = 1150000
const SLIDE_STEPS = [
  { maxEdge: 3200, quality: 0.9 },
  { maxEdge: 2000, quality: 0.87 },
  { maxEdge: 1600, quality: 0.84 },
  { maxEdge: 1280, quality: 0.82 },
]

const BLANK = {
  id: 0, title_en: '', title_ar: '', subtitle_en: '', subtitle_ar: '',
  cta_label_en: '', cta_label_ar: '', cta_href: '', active: true,
  focal_x: 50, focal_y: 50, image: null, width: null, height: null,
}

const SIZES = [
  { id: 'short', label: 'Short', note: 'Compact — the catalogue starts higher up the page' },
  { id: 'tall', label: 'Tall', note: 'What the site ships with' },
  { id: 'full', label: 'Full height', note: 'Fills the screen; strongest, and pushes everything below the fold' },
]

export default function Slides() {
  const { lang } = useLang()
  const tx = (en, ar) => (lang === 'ar' ? ar : en)
  const [state, setState] = useState({ loading: true, busy: false, slides: [], hero: null })
  const [editing, setEditing] = useState(null)
  const [msg, setMsg] = useState(null)
  // The speed the visitor is dragging to. It shows at once and is saved once,
  // when the drag ends, so one drag is one request instead of dozens.
  const [speedDraft, setSpeedDraft] = useState(null)
  const [reordering, setReordering] = useState(false)
  // Every save takes a number. Only the newest reply may write the screen, so a
  // slow, older reply cannot put back a value the visitor has since changed.
  const saveSeq = useRef(0)

  // Only the first load shows "Loading…". A reload sets `busy` instead, so the
  // page keeps its place and the list stays where it is until the new data lands.
  const load = useCallback(async () => {
    setState((s) => ({ ...s, busy: true }))
    const r = await fetchSlides()
    setState({
      loading: false,
      busy: false,
      slides: r.slides,
      hero: r.hero,
      error: r.error,
      needsMigration: r.needsMigration,
    })
  }, [])
  useEffect(() => { load() }, [load])

  async function patchHero(patch) {
    const next = { ...state.hero, ...patch }
    const seq = ++saveSeq.current
    setState((s) => ({ ...s, hero: next })) // the control should feel immediate
    const r = await saveSettings('hero', next)
    if (r.error) { setMsg({ tone: 'error', text: r.error }); load(); return }
    // The reply is what the server stored (it clamps the speed to 2–30 s), so the
    // screen shows that rather than what was sent. Only the newest save may write it.
    if (seq === saveSeq.current && r.value) setState((s) => ({ ...s, hero: r.value }))
  }

  // The drag has ended (pointer released, key released or focus left the
  // control): save the value it stopped on, once, if it moved.
  async function commitSpeed() {
    const v = speedDraft
    if (v === null) return
    setSpeedDraft(null)
    if (v !== (state.hero?.speed_ms ?? 6500)) await patchHero({ speed_ms: v })
  }

  async function move(index, delta) {
    if (reordering) return
    const next = [...state.slides]
    const to = index + delta
    if (to < 0 || to >= next.length) return
    ;[next[index], next[to]] = [next[to], next[index]]
    setState((s) => ({ ...s, slides: next }))
    // The whole order in one call: a half-renumbered list is worse than a slow
    // one, and two requests can leave exactly that. The move buttons stay off
    // until it lands, so a second click cannot send a second order.
    setReordering(true)
    const r = await reorderSlides(next.map((s) => s.id))
    setReordering(false)
    // A failed save is reported and the list is reloaded, so the screen shows
    // the order the site still has, not the one that did not stick.
    // The new places are read back too: each slide keeps its number, and the editor saves the number it was opened with (it
    // put the old order back).
    if (r.error) setMsg({ tone: 'error', text: r.error })
    load()
  }

  async function remove(slide) {
    if (!window.confirm('Delete this slide? Nothing else refers to it, so only the picture is lost.')) return
    const r = await deleteSlide(slide.id)
    if (r.error) setMsg({ tone: 'error', text: r.error })
    load()
  }

  if (state.loading) return <p className="text-sm text-slate-500">Loading…</p>
  if (state.needsMigration) {
    return (
      <Notice tone="warn" title="The slides table is not installed yet">
        Import <code className="rounded bg-amber-100 px-1 font-mono text-[.85em]">api/promo.mysql.sql</code>{' '}
        once in phpMyAdmin — hPanel → Databases → phpMyAdmin → your database → Import. It adds the
        slides, the settings and the discounts in one go, and is safe to re-run.
      </Notice>
    )
  }
  if (state.error) return <Notice tone="error" title="Cannot load the slides">{state.error}</Notice>

  const hero = state.hero ?? {}
  const speedMs = speedDraft ?? hero.speed_ms ?? 6500

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Home slides</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            The pictures at the top of the home page, and how they play.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {state.busy && (
            <span role="status" className="text-xs font-semibold text-slate-500">
              {tx('Updating…', 'جارٍ التحديث…')}
            </span>
          )}
          <button
            onClick={() => setEditing({ ...BLANK, sort: state.slides.length })}
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
          >
            Add a slide
          </button>
        </div>
      </div>

      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      {/* ---------------------------------------------------------- playback */}
      <section className="rounded-xl border border-slate-300 bg-white p-5">
        <h2 className="font-bold text-slate-800">How it plays</h2>

        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div>
            <label htmlFor="hero-speed" className="flex items-center justify-between text-sm font-semibold text-slate-700">
              Speed
              <span className="font-mono text-xs text-slate-500">
                {(speedMs / 1000).toFixed(1)}s per slide
              </span>
            </label>
            <input
              id="hero-speed"
              type="range" min="2000" max="30000" step="500"
              value={speedMs}
              aria-valuetext={tx(
                `${(speedMs / 1000).toFixed(1)} seconds per slide`,
                `${(speedMs / 1000).toFixed(1)} ثانية لكل شريحة`,
              )}
              onChange={(e) => setSpeedDraft(Number(e.target.value))}
              onPointerUp={commitSpeed}
              onKeyUp={commitSpeed}
              onBlur={commitSpeed}
              className="mt-2 w-full accent-indigo-600"
            />
            <p className="mt-1 text-xs text-slate-500">
              Two seconds is the floor — faster than that and nobody can read a slide.
            </p>
          </div>

          <div className="space-y-3">
            <Toggle
              checked={hero.autoplay !== false}
              onChange={(v) => patchHero({ autoplay: v })}
              label="Advance on its own"
              note="Off means the slides only move when the visitor asks."
            />
            <Toggle
              checked={!!hero.shuffle}
              onChange={(v) => patchHero({ shuffle: v })}
              label="Shuffle the order"
              note="A different slide leads on each visit, so the last one is not the one nobody sees."
            />
          </div>
        </div>

        <div className="mt-6">
          <p className="text-sm font-semibold text-slate-700">Size</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {SIZES.map((s) => (
              <button
                key={s.id}
                onClick={() => patchHero({ size: s.id })}
                aria-pressed={(hero.size ?? 'tall') === s.id}
                className={`rounded-xl border p-3 text-start text-sm ${
                  (hero.size ?? 'tall') === s.id
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-900'
                    : 'border-slate-300 text-slate-700 hover:border-slate-300'
                }`}
              >
                <span className="font-bold">{s.label}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{s.note}</span>
              </button>
            ))}
          </div>
        </div>

        <p className="mt-5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Auto-advance always pauses on hover, on keyboard focus and for visitors who have asked
          their device to reduce motion. That is a requirement, not a setting, so it is not here.
        </p>
      </section>

      {/* ------------------------------------------------------------ slides */}
      {!state.slides.length ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="font-semibold text-slate-700">No slides yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Until you add one the home page shows the drawn artwork it ships with. That is a
            deliberate fallback, not a placeholder to be embarrassed by — but your own photography
            always wins.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {state.slides.map((slide, i) => (
            <li key={slide.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-300 bg-white p-3">
              <div className="flex flex-col gap-1">
                <button
                  onClick={() => move(i, -1)} disabled={i === 0 || reordering}
                  aria-label="Move up"
                  className="rounded-md border border-slate-300 px-2 text-slate-600 disabled:opacity-30"
                ><IcUp size={16} /></button>
                <button
                  onClick={() => move(i, 1)} disabled={i === state.slides.length - 1 || reordering}
                  aria-label="Move down"
                  className="rounded-md border border-slate-300 px-2 text-slate-600 disabled:opacity-30"
                ><IcDown size={16} /></button>
              </div>

              <img
                src={slide.image}
                alt=""
                width="128" height="72"
                style={{ objectPosition: `${slide.focal_x}% ${slide.focal_y}%` }}
                className="h-[72px] w-32 flex-none rounded-lg bg-slate-100 object-cover"
              />

              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-slate-800">
                  {slide.title_en || <span className="text-slate-500">Untitled</span>}
                </p>
                <p className="truncate text-sm text-slate-500" dir="auto">{slide.title_ar || '—'}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {slide.width ? `${slide.width}×${slide.height}` : 'size unknown'}
                  {slide.cta_href ? ` · button → ${slide.cta_href}` : ''}
                </p>
              </div>

              {!slide.active && (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                  Hidden
                </span>
              )}
              <button
                onClick={() => setEditing(slide)}
                className="rounded-lg border border-[#7d8799] px-3 py-2 text-sm font-semibold text-slate-700 hover:border-slate-500"
              >Edit</button>
              <button
                onClick={() => remove(slide)}
                className="rounded-lg px-2 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50"
              >Delete</button>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <SlideEditor
          slide={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); setMsg(null); load() }}
        />
      )}
    </div>
  )
}

function Toggle({ checked, onChange, label, note }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 flex-none accent-indigo-600"
      />
      <span>
        <span className="block text-sm font-semibold text-slate-700">{label}</span>
        <span className="block text-xs text-slate-500">{note}</span>
      </span>
    </label>
  )
}

function SlideEditor({ slide, onClose, onSaved }) {
  const [form, setForm] = useState({ ...BLANK, ...slide })
  const [preview, setPreview] = useState(slide.image ?? null)
  const [picked, setPicked] = useState(null) // the new data: URL, if one was chosen
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef(null)
  const titleId = useId()
  const panelRef = useRef(null)
  // Anything typed, or a photograph chosen, that is not saved yet. Escape and Cancel used to throw all of it away
  // without a word (BACKENDS-SCAN-2026-12-16, forms-2): a slide's headline and a photo the owner had just
  // picked went with one key. Focus, the Tab trap, Escape and the question come from the shared hook.
  const dirty = JSON.stringify(form) !== JSON.stringify({ ...BLANK, ...slide }) || picked !== null
  const { requestClose } = useDialog(panelRef, { onClose, confirmClose: () => confirmDiscard(dirty) })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function choose(e) {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    setError('')
    try {
      // The sharpest step that fits the server's cap. The last step is kept even if it does not fit, so the
      // server (not this screen) then refuses it with its own sentence, as before.
      let result = null
      for (const step of SLIDE_STEPS) {
        result = await downscaleImage(file, { maxEdge: step.maxEdge, quality: step.quality, kind: 'photo' })
        if (result.url.length <= SLIDE_MAX_CHARS) break
      }
      const { url, width, height } = result
      setPicked(url)
      setPreview(url)
      setForm((f) => ({ ...f, width, height }))
    } catch (err) {
      setError(err.message)
    }
    input.value = ''   // let the same file be chosen again after a failure
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    // image is sent only when a NEW one was chosen: omitting it keeps the one
    // already stored, so editing a caption cannot wipe the photograph.
    const r = await saveSlide({ ...form, image: picked ?? '' })
    setBusy(false)
    if (r.error) setError(r.error)
    else onSaved()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 py-10">
      <form
        ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        onSubmit={submit} className="w-full max-w-2xl space-y-5 rounded-2xl bg-white p-6 focus:outline-none"
      >
        <div className="flex items-center justify-between">
          <h2 id={titleId} className="text-lg font-bold text-slate-900">{form.id ? 'Edit slide' : 'New slide'}</h2>
          <button type="button" onClick={requestClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center text-slate-500 hover:text-slate-700">
            <IconClose className="h-5 w-5" />
          </button>
        </div>

        {error && <Notice tone="error">{error}</Notice>}

        {/* ------------------------------------------------------ the picture */}
        <div>
          <p className="text-sm font-semibold text-slate-700">Photograph</p>
          <div className="mt-2 flex flex-wrap items-start gap-4">
            <div
              className="relative h-[135px] w-60 flex-none overflow-hidden rounded-xl bg-slate-100"
              style={{ backgroundImage: preview ? `url(${preview})` : undefined,
                       backgroundSize: 'cover',
                       backgroundPosition: `${form.focal_x}% ${form.focal_y}%` }}
            >
              {!preview && (
                <span className="flex h-full items-center justify-center text-slate-500">
                  <IconImage className="h-7 w-7" />
                </span>
              )}
              {/* Where the crop keeps the subject. The hero fills its box, so a
                  face near an edge is a face that gets cut. */}
              {preview && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ring-1 ring-black/30"
                  style={{ left: `${form.focal_x}%`, top: `${form.focal_y}%` }}
                />
              )}
            </div>
            <div className="min-w-[13rem] flex-1 space-y-3">
              <input ref={fileRef} type="file" accept={ACCEPTED_ATTR} onChange={choose} className="hidden" />
              <button
                type="button" onClick={() => fileRef.current?.click()}
                className="w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm font-semibold text-slate-700 hover:border-slate-500"
              >
                {preview ? 'Choose a different photo' : 'Choose a photo'}
              </button>
              <p className="text-xs text-slate-500">
                Landscape, about 3200×1800 or larger. It is downscaled to {MAX_EDGE}px and
                re-encoded here in your browser before it is sent, so a photo straight off a phone
                is fine. PNG, JPEG or WebP — never SVG.
              </p>
              {form.width && (
                <p className="text-xs text-slate-500">Stored at {form.width}×{form.height}</p>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Slider label="Keep in frame — across" value={form.focal_x}
                    onChange={(v) => setForm((f) => ({ ...f, focal_x: v }))} />
            <Slider label="Keep in frame — up and down" value={form.focal_y}
                    onChange={(v) => setForm((f) => ({ ...f, focal_y: v }))} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            The slide crops to fill the screen, and it crops differently on a phone than on a
            desktop. This marks the part that must survive — usually the athlete’s face.
          </p>
        </div>

        {/* --------------------------------------------------------- the words */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Headline (English)" value={form.title_en} onChange={set('title_en')} />
          <Field label="Headline (Arabic)" value={form.title_ar} onChange={set('title_ar')} dir="rtl" />
          <Field label="Line under it (English)" value={form.subtitle_en} onChange={set('subtitle_en')} />
          <Field label="Line under it (Arabic)" value={form.subtitle_ar} onChange={set('subtitle_ar')} dir="rtl" />
          <Field label="Button (English)" value={form.cta_label_en} onChange={set('cta_label_en')} placeholder="Shop now" />
          <Field label="Button (Arabic)" value={form.cta_label_ar} onChange={set('cta_label_ar')} dir="rtl" placeholder="تسوّق الآن" />
        </div>

        <Field
          label="Button goes to" value={form.cta_href} onChange={set('cta_href')} placeholder="/shop"
          hint="A path on this site, like /shop or /product/cloudsoft-jacket-army-green. Links to other sites are refused — this is the most prominent button on the page."
        />

        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <input
            type="checkbox" checked={!!form.active}
            onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
            className="h-4 w-4 accent-indigo-600"
          />
          Show this slide on the site
        </label>

        {/* data-sporta-nobar: this Save sits in a footer that never scrolls away, so the admin add-on must not
            mirror it into its own floating Save bar. Without it the shopkeeper saw two Save buttons and the
            add-on bar was drawn ON TOP of this row, hiding Cancel and half of Save (measured at 1280 and at
            390px). The add-on honours the attribute on any ancestor of the button. */}
        <div data-sporta-nobar="1" className="sticky bottom-0 z-10 -mx-6 -mb-6 flex items-center justify-end gap-2 rounded-b-2xl border-t border-slate-200 bg-white px-6 py-3">
          <button type="button" onClick={requestClose} className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-600">
            Cancel
          </button>
          <button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-40">
            {busy ? 'Saving…' : 'Save slide'}
          </button>
        </div>
      </form>
    </div>
  )
}

function Slider({ label, value, onChange }) {
  return (
    <label className="block">
      <span className="flex items-center justify-between text-xs font-semibold text-slate-600">
        {label} <span className="font-mono text-slate-500">{value}%</span>
      </span>
      <input
        type="range" min="0" max="100" value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-indigo-600"
      />
    </label>
  )
}

function Field({ label, hint, dir, ...props }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      <input
        {...props} dir={dir}
        className="mt-1 w-full rounded-lg border border-[#7d8799] px-3 py-2 text-sm outline-none focus:border-indigo-400"
      />
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}
