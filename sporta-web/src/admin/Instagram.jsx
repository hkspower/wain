import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { fetchInstagram, instagramAction } from './api'
import { Notice } from './Notice'
import { useDialog, confirmDiscard } from './useDialog'
import { ACCEPTED_ATTR } from './lib/downscaleImage'
import { instagramPicture } from './lib/instagramPicture'
import { IconClose, IconImage } from '../components/icons'
import { useLang } from '../i18n/LanguageContext'
import { utcToKuwaitInput } from '../lib/format'

// Instagram auto-post: the posts waiting for the owner's approval, the ones that have a time, and the ones that went out.
// The server decides everything (dropin/php-store/instagram.php): the time a post gets, whether what its pictures say is still
// true, and that it goes out once. Every action answers with the whole screen, so what is shown is always what is stored.

const PRIMARY = 'min-h-11 rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-50'
const PLAIN = 'min-h-11 rounded-xl border border-slate-400 px-4 py-2 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-50'
const REMOVE = 'min-h-11 rounded-xl px-3 py-2 font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-rose-700 disabled:opacity-50'
const FIELD = 'mt-1 block min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-slate-900'
const CARD = 'rounded-2xl border border-slate-300 bg-white p-4 text-sm leading-relaxed text-slate-600 sm:p-6'
const DAYS = [['Sun', 'الأحد'], ['Mon', 'الاثنين'], ['Tue', 'الثلاثاء'], ['Wed', 'الأربعاء'], ['Thu', 'الخميس'], ['Fri', 'الجمعة'], ['Sat', 'السبت']]
const SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', 'ONE']
const kwd = (fils) => (fils / 1000).toFixed(3)

function useTx() {
  const { lang } = useLang()
  const ar = lang === 'ar'
  const day = (iso) => new Intl.DateTimeFormat(ar ? 'ar-KW-u-nu-latn' : 'en-GB', { timeZone: 'Asia/Kuwait', weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))
  return { ar, tx: (en, a) => (ar ? a : en), day, name: (p) => (ar ? p.name_ar || p.name_en : p.name_en || p.name_ar) || p.slug }
}

export default function Instagram() {
  const { tx } = useTx()
  const [d, setD] = useState(null)
  const [msg, setMsg] = useState(null)             // { at, tone, text }: shown where the button was pressed
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null)

  const load = useCallback(async () => {
    const r = await fetchInstagram()
    setD((old) => (r.posts || !old?.posts ? r : old))   // a refresh that fails keeps the list on the screen
  }, [])
  useEffect(() => { load() }, [load])

  // A post that is on its way out: look again until it is there.
  const moving = !editing && Boolean(d?.connected && d.on && d.posts.some((p) => p.status === 'posting' || (p.status === 'approved' && Date.parse(p.post_at) <= Date.now())))
  useEffect(() => {
    if (!moving) return undefined
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, 20000)
    return () => clearInterval(t)
  }, [moving, load])

  const act = async (at, name, body, said) => {
    setBusy(true); setMsg(null)
    const r = await instagramAction(name, body)
    setBusy(false)
    if (r.posts) { setD(r); setMsg(said ? { at, text: said } : null); return true }
    if (r.token === 'changed') await load()
    setMsg({ at, bad: true, text: r.refused ? `${tx('Instagram did not accept the key.', 'لم يقبل إنستغرام المفتاح.')} ${r.refused === 'no_answer' ? tx('It did not answer. Try again in a minute.', 'لم يرد. حاول بعد دقيقة.') : r.refused}` : r.error ?? tx('Something went wrong. Try again.', 'حدث خطأ. حاول مرة أخرى.') })
    return false
  }

  if (!d) return <p className="text-sm text-slate-500">{tx('Loading…', 'جارٍ التحميل…')}</p>
  if (d.needsMigration) return <Notice title={tx('Not ready yet', 'غير جاهز بعد')}>{tx('The database does not have the tables for Instagram posts yet.', 'قاعدة البيانات لا تحتوي بعد على جداول منشورات إنستغرام.')}</Notice>
  if (!d.posts) return <Notice tone="error" title={tx('Cannot load the posts', 'تعذّر تحميل المنشورات')}>{d.error}</Notice>

  const shared = { d, msg, busy, act, edit: setEditing }
  const group = (...s) => d.posts.filter((p) => s.includes(p.status))
  const byTime = [...group('posting', 'approved')].sort((a, b) => String(a.post_at).localeCompare(String(b.post_at)))
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tx('Instagram', 'إنستغرام')}</h1>
          <p className="mt-0.5 text-sm text-slate-600">{tx('Approve a post and it goes out by itself at your posting time.', 'اعتمد المنشور وسيُنشر تلقائيًا في وقت النشر الذي اخترته.')}</p>
        </div>
        <button type="button" onClick={() => setEditing({ kind: 'feed', title: '', caption: '', checks: [], images: [] })} className={PRIMARY}>{tx('New post', 'منشور جديد')}</button>
      </div>
      <Said at="top" msg={msg} />
      {d.stalled && <Notice tone="error" title={tx('Posts are not going out', 'المنشورات لا تُنشر')}>{tx('The server’s timer for Instagram has not run for a while. Approved posts stay here until it runs again.', 'مؤقّت إنستغرام على الخادم لم يعمل منذ فترة. تبقى المنشورات المعتمدة هنا حتى يعمل من جديد.')}</Notice>}
      {!d.connected && <Account {...shared} />}
      <Group title={tx('Needs your attention', 'تحتاج إلى مراجعتك')} posts={group('held', 'failed')} {...shared} />
      <Group title={tx('Waiting for your approval', 'بانتظار موافقتك')} posts={group('waiting')} {...shared} />
      <Group title={tx('Approved', 'معتمدة')} posts={byTime} {...shared} />
      <Group title={tx('Posted', 'نُشرت')} posts={[...group('posted')].sort((a, b) => String(b.posted_at).localeCompare(String(a.posted_at)))} {...shared} />
      {d.posts.length === 0 && <p className={CARD}>{tx('No posts yet. Press New post to add one.', 'لا توجد منشورات بعد. اضغط «منشور جديد» لإضافة منشور.')}</p>}
      <Schedule key={`${d.days}|${d.time}|${d.on}`} {...shared} />
      {d.connected && <Account {...shared} />}
      {editing && <Editor post={editing} products={d.products} onClose={() => setEditing(null)}
        onSaved={(r) => { setEditing(null); setD(r); setMsg({ at: 'top', text: tx('Saved. It waits for your approval.', 'تم الحفظ. المنشور بانتظار موافقتك.') }) }} onStale={load} />}
    </div>
  )
}

function Said({ at, msg }) {
  if (msg?.at !== at) return null
  return <p role={msg.bad ? 'alert' : 'status'} className={`text-sm font-semibold ${msg.bad ? 'text-rose-800' : 'text-emerald-700'}`}>{msg.text}</p>
}

function Group({ title, posts, ...shared }) {
  const id = useId()
  if (!posts.length) return null
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 font-bold text-slate-900">{title} <span className="font-normal text-slate-600">({posts.length})</span></h2>
      <ul className="space-y-3">{posts.map((p) => <Post key={p.id} p={p} {...shared} />)}</ul>
    </section>
  )
}

/** What the picture says that is not true any more, in words. */
function useProblem() {
  const { tx, name } = useTx()
  return (w) => {
    const n = name(w)
    if (w.why === 'gone') return tx(`${n} is not in the shop now.`, `${n}: غير موجود في المتجر الآن.`)
    if (w.why === 'sold_out') return tx(`${n} is sold out.`, `${n}: نفدت الكمية.`)
    if (w.why === 'price') return tx(`${n} costs KWD ${w.now} now. The picture says KWD ${w.said}.`, `${n}: السعر الآن ${w.now} د.ك، والصورة تقول ${w.said} د.ك.`)
    return tx(`${n} has no ${w.sizes.join(', ')} left.`, `${n}: نفد المقاس ${w.sizes.join('، ')}.`)
  }
}

function useNote() {
  const { tx } = useTx()
  return (note) => {
    const [why, ...said] = note.split(': ')
    const words = {
      not_true: tx('It was not sent, because the picture said something that was no longer true.', 'لم يُنشر، لأن في الصورة معلومة لم تعد صحيحة.'),
      check_instagram: tx('Instagram did not say whether this went out. Look at the account before you approve it again, or it could appear twice.', 'لم يوضح إنستغرام إن كان المنشور قد نُشر. راجع الحساب قبل اعتماده من جديد حتى لا يظهر مرتين.'),
      picture_unreachable: tx('Instagram could not fetch the picture from the shop.', 'لم يتمكن إنستغرام من جلب الصورة من المتجر.'),
      picture_shape: tx('Instagram does not accept the shape of the picture.', 'إنستغرام لا يقبل أبعاد الصورة.'),
      no_permission: tx('The key may not post. Give it permission to publish content in Meta, then connect again.', 'المفتاح لا يملك صلاحية النشر. امنحه صلاحية نشر المحتوى في Meta ثم اربط الحساب من جديد.'),
      picture_needed: tx('It has no picture.', 'المنشور بلا صورة.'),
      instagram_busy: tx('Instagram did not answer after three tries.', 'لم يرد إنستغرام بعد ثلاث محاولات.'),
      not_ready: tx('Instagram could not prepare the picture.', 'لم يتمكن إنستغرام من تجهيز الصورة.'),
    }[why] ?? tx('Instagram refused it.', 'رفضه إنستغرام.')
    return said.length ? `${words} ${tx('Instagram says:', 'رد إنستغرام:')} ${said.join(': ')}` : words
  }
}

function Post({ p, d, msg, busy, act, edit }) {
  const { tx, day } = useTx()
  const problem = useProblem()
  const note = useNote()
  const [open, setOpen] = useState(false)          // the whole text
  const long = p.caption.length > 160 || p.caption.split('\n').length > 3
  const [timing, setTiming] = useState(false)      // the box for another time
  const [at, setAt] = useState('')
  const me = { id: p.id, version: p.version }
  const live = d.connected && d.on
  const name = p.title || tx(`Post ${p.id}`, `منشور ${p.id}`)
  const kind = p.kind === 'story' ? tx('Story', 'قصة') : p.images.length > 1 ? tx(`${p.images.length} pictures to swipe`, p.images.length === 2 ? 'صورتان للسحب' : `${p.images.length} صور للسحب`) : tx('Post', 'منشور')
  const approve = (body, said) => act(p.id, 'approve', { ...me, ...body }, said).then((ok) => ok && setTiming(false))
  const waits = ['waiting', 'held', 'failed'].includes(p.status)
  const due = p.post_at && Date.parse(p.post_at) <= Date.now()
  const when = p.status === 'posting' ? tx('Being sent now…', 'يُنشر الآن…')
    : p.status === 'posted' ? tx(`Went out ${day(p.posted_at)}`, `نُشر ${day(p.posted_at)}`)
      : p.status !== 'approved' ? ''
        : !d.connected ? tx('Approved. It goes out after the account is connected.', 'معتمد. يُنشر بعد ربط الحساب.')
          : !d.on ? tx('Approved, but posting is switched off.', 'معتمد، لكن النشر التلقائي متوقف.')
            : due ? tx('Goes out within five minutes.', 'يُنشر خلال خمس دقائق.') : tx(`Goes out ${day(p.post_at)}`, `يُنشر ${day(p.post_at)}`)
  return (
    <li className={CARD}>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex max-w-full flex-none gap-2 overflow-x-auto sm:max-w-[45%]">
          {p.images.map((i, n) => (
            <a key={i.src} href={i.src} target="_blank" rel="noreferrer" className="flex-none rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
              <img src={i.src} loading="lazy" width={i.width} height={i.height} alt={i.alt || tx(`Picture ${n + 1} of ${name}`, `الصورة ${n + 1} من ${name}`)} className="h-40 w-auto rounded-lg bg-slate-100" />
            </a>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-slate-900"><bdi>{name}</bdi></h3>
          <p className="text-slate-600">{kind}</p>
          {p.caption && (
            <>
              <p dir="auto" className={`mt-2 whitespace-pre-line break-words text-slate-800 ${long && !open ? 'line-clamp-3' : ''}`}>{p.caption}</p>
              {long && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 font-semibold text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600">{open ? tx('Show less', 'عرض أقل') : tx('Show the whole text', 'عرض النص كاملًا')}</button>}
            </>
          )}
          {(p.note || p.problems.length > 0) && (
            <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
              {p.note && <p>{note(p.note)}</p>}
              {p.problems.length > 0 && <p className="font-semibold">{tx('The picture is not right any more:', 'الصورة لم تعد صحيحة:')}</p>}
              <ul className="list-disc ps-5">{p.problems.map((w) => <li key={w.slug + w.why}>{problem(w)}</li>)}</ul>
            </div>
          )}
          {when && <p className="mt-2 font-semibold text-slate-900">{when}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {waits && <button type="button" disabled={busy || p.problems.length > 0} onClick={() => approve({}, tx('Approved.', 'تم الاعتماد.'))} className={PRIMARY}>{tx(`Approve for ${day(d.next_time)}`, `اعتماد للنشر ${day(d.next_time)}`)}</button>}
            {(waits || p.status === 'approved') && <button type="button" disabled={busy || p.problems.length > 0} aria-expanded={timing} onClick={() => { setAt(utcToKuwaitInput(p.post_at || d.next_time)); setTiming(!timing) }} className={PLAIN}>{tx('Another time', 'وقت آخر')}</button>}
            {(waits || p.status === 'approved') && <button type="button" disabled={busy} onClick={() => edit(p)} className={PLAIN}>{tx('Edit', 'تعديل')}</button>}
            {p.status === 'approved' && <button type="button" disabled={busy} onClick={() => act(p.id, 'unapprove', me, tx('Not approved any more. Nothing goes out.', 'أُلغي الاعتماد، ولن يُنشر.'))} className={PLAIN}>{tx('Take back approval', 'إلغاء الاعتماد')}</button>}
            {p.permalink && <a href={p.permalink} target="_blank" rel="noreferrer" className={`${PLAIN} inline-flex items-center`}>{tx('Open on Instagram', 'افتح في إنستغرام')}</a>}
            {p.status !== 'posting' && <button type="button" disabled={busy} className={REMOVE} onClick={() => {
              const q = p.status === 'posted' ? tx('Remove it from this list? It stays on Instagram.', 'إزالته من هذه القائمة؟ سيبقى على إنستغرام.') : tx('Delete this post? Its picture and text are lost.', 'حذف هذا المنشور؟ ستُفقد صورته ونصه.')
              if (window.confirm(q)) act(p.id, 'delete', me)
            }}>{p.status === 'posted' ? tx('Remove from the list', 'إزالة من القائمة') : tx('Delete', 'حذف')}</button>}
          </div>
          {timing && (
            <form className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3" onSubmit={(e) => { e.preventDefault(); approve({ at }, tx('Approved for that time.', 'تم الاعتماد لذلك الوقت.')) }}>
              <label className="font-semibold text-slate-800">{tx('Day and time in Kuwait', 'اليوم والوقت في الكويت')}
                <input type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} className={FIELD} />
              </label>
              <button type="submit" disabled={busy} className={PRIMARY}>{tx('Approve for this time', 'اعتماد لهذا الوقت')}</button>
              {live && <button type="button" disabled={busy} onClick={() => { if (window.confirm(tx('Post it on Instagram now?', 'نشره على إنستغرام الآن؟'))) approve({ now: true }, tx('Approved.', 'تم الاعتماد.')) }} className={PLAIN}>{tx('Post now', 'انشر الآن')}</button>}
            </form>
          )}
          <div className="mt-2"><Said at={p.id} msg={msg} /></div>
        </div>
      </div>
    </li>
  )
}

function Schedule({ d, msg, busy, act }) {
  const { tx, ar } = useTx()
  const [form, setForm] = useState({ days: d.days, time: d.time, on: d.on })
  const same = form.days.join() === d.days.join() && form.time === d.time && form.on === d.on
  const flip = (n) => setForm((f) => ({ ...f, days: (f.days.includes(n) ? f.days.filter((x) => x !== n) : [...f.days, n]).sort() }))
  return (
    <section aria-labelledby="ig-times" className={CARD}>
      <h2 id="ig-times" className="font-bold text-slate-900">{tx('Posting times', 'أوقات النشر')}</h2>
      <form className="mt-3 grid gap-4" onSubmit={(e) => { e.preventDefault(); act('times', 'schedule', form, tx('Saved. Posts you approve from now on take these times.', 'تم الحفظ. المنشورات التي تعتمدها من الآن تأخذ هذه الأوقات.')) }}>
        <div role="group" aria-label={tx('Days', 'الأيام')} className="flex flex-wrap gap-2">
          {DAYS.map(([en, a], n) => (
            <button key={en} type="button" aria-pressed={form.days.includes(n)} onClick={() => flip(n)}
              className={`min-h-11 rounded-xl border px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${form.days.includes(n) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-400 text-slate-800 hover:bg-slate-50'}`}>{ar ? a : en}</button>
          ))}
        </div>
        <label className="max-w-[12rem] font-semibold text-slate-800">{tx('Time in Kuwait', 'الوقت في الكويت')}
          <input type="time" required value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className={FIELD} />
        </label>
        {d.connected && (
          <label className="flex min-h-11 items-center gap-3 font-semibold text-slate-800">
            <input type="checkbox" className="h-6 w-6 accent-indigo-600" checked={form.on} onChange={(e) => setForm({ ...form, on: e.target.checked })} />
            {tx('Send approved posts by themselves', 'نشر المنشورات المعتمدة تلقائيًا')}
          </label>
        )}
        <div className="flex flex-wrap items-center gap-3" data-sporta-nobar="1">
          <button type="submit" disabled={busy || same || form.days.length === 0} className={PRIMARY}>{tx('Save the times', 'حفظ الأوقات')}</button>
          <Said at="times" msg={msg} />
        </div>
      </form>
    </section>
  )
}

function Account({ d, msg, busy, act }) {
  const { tx, day } = useTx()
  const [token, setToken] = useState('')
  if (d.connected) {
    return (
      <section aria-labelledby="ig-account" className={CARD}>
        <h2 id="ig-account" className="font-bold text-slate-900">{tx('The account', 'الحساب')}</h2>
        <p className="mt-2">{tx('Connected to', 'متصل بحساب')} <bdi dir="ltr" className="font-semibold text-slate-900">@{d.username}</bdi>. {d.key_until
          ? tx(`The key renews itself; this one is good until ${day(d.key_until)}.`, `يتجدّد المفتاح تلقائيًا، والحالي صالح حتى ${day(d.key_until)}.`)
          : tx('The key renews itself.', 'يتجدّد المفتاح تلقائيًا.')}</p>
        <button type="button" disabled={busy} className={`mt-3 ${REMOVE}`} onClick={() => { if (window.confirm(tx('Disconnect the account? Nothing goes out until it is connected again.', 'فصل الحساب؟ لن يُنشر شيء حتى تربطه من جديد.'))) act('account', 'disconnect', {}) }}>{tx('Disconnect', 'فصل الحساب')}</button>
        <Said at="account" msg={msg} />
      </section>
    )
  }
  return (
    <section aria-labelledby="ig-account" className={CARD}>
      <h2 id="ig-account" className="font-bold text-slate-900">{d.broken ? tx('Connect the account again', 'اربط الحساب من جديد') : tx('Connect the account', 'ربط الحساب')}</h2>
      <p className="mt-2">{d.broken
        ? tx('Instagram no longer accepts the shop’s key, so nothing goes out. Make a new one the same way:', 'لم يعد إنستغرام يقبل مفتاح المتجر، لذلك لا يُنشر شيء. أنشئ مفتاحًا جديدًا بالطريقة نفسها:')
        : tx('Until then posts wait here and nothing goes out. You make one key on Meta’s website:', 'حتى ذلك الحين تبقى المنشورات هنا ولا يُنشر شيء. تنشئ مفتاحًا واحدًا في موقع Meta:')}</p>
      <ol className="mt-3 grid max-w-2xl list-decimal gap-2 ps-6">
        <li>{tx('In the Instagram app, check that the shop’s account is a business account and is public.', 'في تطبيق إنستغرام، تأكد أن حساب المتجر حساب أعمال وأنه عام.')}</li>
        <li>{tx('Open developers.facebook.com and sign in. Choose My Apps → Create app, and as the use case “Manage messaging & content on Instagram”.', 'افتح developers.facebook.com وسجّل الدخول. اختر My Apps ← Create app، ثم الاستخدام «Manage messaging & content on Instagram».')}</li>
        <li>{tx('In the app open App roles → Roles, and add the shop’s Instagram as an “Instagram Tester”. Accept the invitation on instagram.com: Settings → Apps and websites → Tester invites.', 'في التطبيق افتح App roles ← Roles وأضف حساب إنستغرام المتجر بصفة «Instagram Tester». ثم اقبل الدعوة في instagram.com: ‏Settings ← Apps and websites ← Tester invites.')}</li>
        <li>{tx('Open the use case → “API setup with Instagram login”. Under “Generate access tokens” press Add account, sign in with the shop’s Instagram, and allow it to publish content. Then press Generate token and copy the key.', 'افتح الاستخدام ← «API setup with Instagram login». تحت «Generate access tokens» اضغط Add account وسجّل الدخول بحساب إنستغرام المتجر واسمح له بنشر المحتوى. ثم اضغط Generate token وانسخ المفتاح.')}</li>
        <li>{tx('Paste the key here and press Connect.', 'ألصق المفتاح هنا واضغط ربط.')}</li>
      </ol>
      <form className="mt-4 grid max-w-xl gap-3" onSubmit={async (e) => { e.preventDefault(); if (await act('account', 'connect', { token }, tx('Connected.', 'تم الربط.'))) setToken('') }}>
        <label className="font-semibold text-slate-800">{tx('The key', 'المفتاح')}
          <input type="password" dir="ltr" autoComplete="off" required value={token} onChange={(e) => setToken(e.target.value.trim())} className={FIELD} />
        </label>
        <div className="flex flex-wrap items-center gap-3" data-sporta-nobar="1">
          <button type="submit" disabled={busy || !token} className={PRIMARY}>{tx('Connect', 'ربط')}</button>
          <Said at="account" msg={msg} />
        </div>
      </form>
    </section>
  )
}

let made = 0
function Editor({ post, products, onClose, onSaved, onStale }) {
  const { tx, name } = useTx()
  const id = useId()
  const panel = useRef(null)
  const picker = useRef(null)
  const start = useRef(null)
  if (!start.current) start.current = { kind: post.kind, title: post.title, caption: post.caption, checks: post.checks.map((c) => ({ slug: c.slug, price: c.price_fils === null ? '' : kwd(c.price_fils), sizes: c.sizes })), pics: post.images.map((i, n) => ({ ...i, keep: n, key: `k${n}` })) }
  const [form, setForm] = useState(start.current)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [said, setSaid] = useState('')
  const { requestClose } = useDialog(panel, { onClose, confirmClose: () => confirmDiscard(form !== start.current) })
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const story = form.kind === 'story'
  const max = story ? 1 : 10
  const tags = (form.caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).length

  const choose = async (e) => {
    const files = [...e.target.files]
    e.target.value = ''                            // the same file can be chosen again
    setError(''); setSaid(''); setBusy(true)
    const pics = [...form.pics]
    let cut = false
    try {
      for (const f of files) {
        if (pics.length >= max) { setError(story ? tx('A story is one picture.', 'القصة صورة واحدة.') : tx('At most 10 pictures.', '10 صور كحد أقصى.')); break }
        const r = await instagramPicture(f, { kind: form.kind, shape: pics[0] ? pics[0].width / pics[0].height : undefined })
        cut = cut || r.cut
        pics.push({ key: `n${++made}`, src: r.image, image: r.image, width: r.width, height: r.height, alt: '' })
      }
    } catch (x) { setError(x.message) }
    set({ pics })
    if (cut) setSaid(tx('Cut to the shape Instagram shows. Check that nothing important is missing.', 'قُصّت الصورة إلى الأبعاد التي يعرضها إنستغرام. تأكد أن شيئًا مهمًا لم يختفِ.'))
    setBusy(false)
  }
  const move = (n, by) => { const pics = [...form.pics]; [pics[n], pics[n + by]] = [pics[n + by], pics[n]]; set({ pics }) }
  const check = (n, patch) => set({ checks: form.checks.map((c, i) => (i === n ? { ...c, ...patch } : c)) })
  const known = Object.fromEntries(products.map((p) => [p.slug, p]))
  const left = products.filter((p) => !form.checks.some((c) => c.slug === p.slug))

  const save = async (e) => {
    e.preventDefault()
    if (!form.pics.length) return setError(tx('Add a picture.', 'أضف صورة.'))
    setBusy(true); setError('')
    const r = await instagramAction('save', {
      ...(post.id ? { id: post.id, version: post.version } : {}), kind: form.kind, title: form.title, caption: story ? '' : form.caption,
      checks: form.checks.map((c) => ({ slug: c.slug, sizes: c.sizes, price_fils: c.price === '' ? null : Math.round(Number(c.price) * 1000) })),
      images: form.pics.map((p) => (p.image ? { image: p.image, alt: p.alt } : { keep: p.keep, alt: p.alt })),
    })
    setBusy(false)
    if (r.posts) return onSaved(r)
    if (r.token === 'changed') onStale()
    setError(r.error ?? tx('Something went wrong. Try again.', 'حدث خطأ. حاول مرة أخرى.'))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-3 py-6 sm:p-4 sm:py-10">
      {/* The padding is on the form, not on the white panel: the admin's stylesheet gives a white rounded form a padding of its own. */}
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id} className="w-full max-w-2xl rounded-2xl bg-white focus:outline-none">
      <form onSubmit={save} className="space-y-5 p-4 text-sm text-slate-700 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id={id} className="text-lg font-bold text-slate-900">{post.id ? tx('Edit post', 'تعديل المنشور') : tx('New post', 'منشور جديد')}</h2>
          <button type="button" onClick={requestClose} aria-label={tx('Close', 'إغلاق')} className="flex h-11 w-11 flex-none items-center justify-center text-slate-600 hover:text-slate-900"><IconClose className="h-5 w-5" /></button>
        </div>
        {post.status === 'approved' && <p className="font-semibold text-amber-800">{tx('Saving a change takes the approval back. Approve it again afterwards.', 'حفظ أي تغيير يلغي الاعتماد. اعتمده من جديد بعد ذلك.')}</p>}

        <fieldset disabled={form.pics.length > 0}>
          <legend className="font-semibold text-slate-800">{tx('Where it appears', 'مكان الظهور')}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {[['feed', tx('Post', 'منشور')], ['story', tx('Story (24 hours)', 'قصة (24 ساعة)')]].map(([k, label]) => (
              <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => set({ kind: k })}
                className={`min-h-11 rounded-xl border px-4 font-semibold disabled:cursor-not-allowed ${form.kind === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-400 text-slate-800 disabled:opacity-50'}`}>{label}</button>
            ))}
          </div>
          {form.pics.length > 0 && <p className="mt-1 text-slate-600">{tx('Remove the picture first to change this.', 'أزل الصورة أولًا لتغيير هذا.')}</p>}
        </fieldset>

        <label className="block font-semibold text-slate-800">{tx('Name (only you see it)', 'الاسم (يظهر لك فقط)')}
          <input dir="auto" maxLength={80} value={form.title} onChange={(e) => set({ title: e.target.value })} className={FIELD} />
        </label>

        <div>
          <p className="font-semibold text-slate-800">{story ? tx('Picture', 'الصورة') : tx('Pictures', 'الصور')}</p>
          <ul className="mt-2 space-y-3">
            {form.pics.map((p, n) => (
              <li key={p.key} className="flex gap-3 rounded-xl border border-slate-300 p-3">
                <img src={p.src} alt="" width={p.width} height={p.height} className="h-32 w-auto flex-none rounded-lg bg-slate-100" />
                <div className="min-w-0 flex-1">
                  {!story && <label className="block font-semibold text-slate-800">{tx('Describe the picture, for people who cannot see it', 'صف الصورة لمن لا يستطيع رؤيتها')}
                    <input dir="auto" maxLength={500} value={p.alt} onChange={(e) => set({ pics: form.pics.map((x) => (x.key === p.key ? { ...x, alt: e.target.value } : x)) })} className={FIELD} />
                  </label>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {n > 0 && <button type="button" onClick={() => move(n, -1)} className={PLAIN}>{tx('Move up', 'لأعلى')}</button>}
                    {n < form.pics.length - 1 && <button type="button" onClick={() => move(n, 1)} className={PLAIN}>{tx('Move down', 'لأسفل')}</button>}
                    <button type="button" onClick={() => set({ pics: form.pics.filter((x) => x.key !== p.key) })} className={REMOVE}>{tx('Remove', 'إزالة')}</button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <input ref={picker} type="file" accept={ACCEPTED_ATTR} multiple={!story} onChange={choose} className="hidden" aria-hidden="true" tabIndex={-1} />
          {form.pics.length < max && <button type="button" disabled={busy} onClick={() => picker.current.click()} className={`mt-2 ${PLAIN} inline-flex items-center gap-2`}><IconImage className="h-5 w-5" />{form.pics.length ? tx('Add another picture', 'إضافة صورة أخرى') : tx('Choose a picture', 'اختر صورة')}</button>}
          {!form.pics.length && <p className="mt-1 text-slate-600">{story ? tx('1080 × 1920 fills the screen.', '1080 × 1920 يملأ الشاشة.') : tx('1080 × 1350 looks best. Several pictures become one post to swipe.', '1080 × 1350 هو الأفضل. عدة صور تصبح منشورًا واحدًا للسحب.')}</p>}
          {said && <p role="status" className="mt-1 font-semibold text-amber-800">{said}</p>}
        </div>

        {!story && (
          <div>
            <label className="block font-semibold text-slate-800">{tx('Text under the post', 'النص أسفل المنشور')}
              <textarea dir="auto" rows={8} maxLength={2200} value={form.caption} onChange={(e) => set({ caption: e.target.value })} className={FIELD} />
            </label>
            <p className="mt-1 text-slate-600">{tx(`${form.caption.length} of 2200 characters, ${tags} of 30 hashtags`, `${form.caption.length} من 2200 حرف، ${tags} من 30 وسمًا`)}</p>
          </div>
        )}

        <div>
          <p className="font-semibold text-slate-800">{tx('Products on the picture', 'المنتجات في الصورة')}</p>
          <p className="mt-1 text-slate-600">{tx('Tick what the picture says. If a price or a size is wrong when the post is due, it is not sent and you get an e-mail.', 'حدّد ما تقوله الصورة. إذا كان السعر أو المقاس غير صحيح وقت النشر، فلن يُنشر المنشور وتصلك رسالة بريد.')}</p>
          <ul className="mt-2 space-y-3">
            {form.checks.map((c, n) => {
              const p = known[c.slug]
              const sizes = SIZES.filter((z) => c.sizes.includes(z) || p?.sizes.includes(z))
              return (
                <li key={c.slug} className="rounded-xl border border-slate-300 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900"><bdi>{p ? name(p) : c.slug}</bdi></p>
                    <button type="button" onClick={() => set({ checks: form.checks.filter((_, i) => i !== n) })} className={REMOVE}>{tx('Remove', 'إزالة')}</button>
                  </div>
                  <label className="block max-w-[14rem] font-semibold text-slate-800">{tx('Price on the picture, KWD', 'السعر في الصورة، د.ك')}
                    <input type="number" dir="ltr" step="0.001" min="0.001" max="10000" value={c.price} onChange={(e) => check(n, { price: e.target.value })} className={FIELD} />
                  </label>
                  <p className="mt-1 text-slate-600">{p ? tx(`The shop says ${kwd(p.price_fils)}. Leave it empty if the picture shows no price.`, `سعر المتجر ${kwd(p.price_fils)}. اتركه فارغًا إذا لم تُظهر الصورة سعرًا.`) : tx('This product is not in the shop now.', 'هذا المنتج غير موجود في المتجر الآن.')}</p>
                  {sizes.length > 0 && (
                    <fieldset className="mt-2">
                      <legend className="font-semibold text-slate-800">{tx('Sizes on the picture', 'المقاسات في الصورة')}</legend>
                      <div className="mt-1 flex flex-wrap gap-2">
                        {sizes.map((z) => (
                          <label key={z} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-400 px-3 font-semibold text-slate-800">
                            <input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={c.sizes.includes(z)} onChange={(e) => check(n, { sizes: e.target.checked ? [...c.sizes, z] : c.sizes.filter((x) => x !== z) })} />{z}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                </li>
              )
            })}
          </ul>
          {left.length > 0 && form.checks.length < 10 && (
            <label className="mt-2 block font-semibold text-slate-800">{tx('Add a product', 'إضافة منتج')}
              <select value="" onChange={(e) => { const p = known[e.target.value]; if (p) set({ checks: [...form.checks, { slug: p.slug, price: kwd(p.price_fils), sizes: p.sizes }] }) }} className={FIELD}>
                <option value="">{tx('Choose a product', 'اختر منتجًا')}</option>
                {left.map((p) => <option key={p.slug} value={p.slug}>{name(p)}</option>)}
              </select>
            </label>
          )}
        </div>

        {error && <Notice tone="error">{error}</Notice>}
        {/* data-sporta-nobar: this Save never scrolls away, so the admin add-on must not mirror it into its own bar. */}
        <div data-sporta-nobar="1" className="sticky bottom-0 z-10 -mx-4 -mb-4 flex items-center justify-end gap-2 rounded-b-xl border-t border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:-mb-6 sm:px-6">
          <button type="button" onClick={requestClose} className={PLAIN}>{tx('Cancel', 'إلغاء')}</button>
          <button type="submit" disabled={busy} className={PRIMARY}>{busy ? tx('One moment…', 'لحظة…') : tx('Save', 'حفظ')}</button>
        </div>
      </form>
      </div>
    </div>
  )
}
