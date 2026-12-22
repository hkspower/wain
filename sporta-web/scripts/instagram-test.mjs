#!/usr/bin/env node
// INSTAGRAM AUTO-POST, end to end: the real admin routes, the real cron and a private database (scripts/lib/race-rig.mjs), with a
// stand-in for Meta that fetches every picture from the shop itself, as Meta does. Nothing reaches Meta.
//   npm run test:instagram
// Three rules carry the feature, and each is cut once at the end to prove the checks see it: nothing goes out without the owner's
// approval; what the pictures say must still be true when the post goes out; never twice.
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, startRig, WEB } from './lib/race-rig.mjs'

let ok = 0, fail = 0
const is = (c, name, detail = '') => { if (c) { ok++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, typeof detail === 'string' ? detail : JSON.stringify(detail)) } }
const head = (t) => console.log(`\n=== ${t}`)

const rig = await startRig({ workers: 6 })
if (rig.skip) { console.log(`${rig.broken ? 'NOT RUN' : 'SKIP'} instagram: ${rig.skip}`); process.exit(rig.broken ? 1 : 0) }
const FILE = join(rig.STAGE, 'api/instagram.php')
const SOURCE = readFileSync(FILE, 'utf8').replace('const IG_PAUSE = 3;', 'const IG_PAUSE = 0;')     // no waiting between looks in a test
const restore = () => writeFileSync(FILE, SOURCE)
restore()

// ------------------------------------------------------------------ the stand-in for Meta
const KEY = 'IGQ' + 'k'.repeat(60), KEY2 = 'IGQ' + 'n'.repeat(60), USER = '17841400000000001'
const M = {}
const reset = () => Object.assign(M, { keys: new Set([KEY]), calls: [], boxes: new Map(), live: [], n: 0, on: {}, publishes: 0, me: null })
reset()
const err = (res, status, code, sub, message) => { res.statusCode = status; res.end(JSON.stringify({ error: { message, code, error_subcode: sub, type: 'OAuthException' } })) }
const jpegSize = (b) => { for (let i = 2; i < b.length;) { const m = b[i + 1], l = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + l } return null }
const meta = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c }).on('end', async () => {
    res.setHeader('Content-Type', 'application/json')
    const u = new URL(req.url, 'http://x'), f = Object.fromEntries(new URLSearchParams(raw)), path = u.pathname.replace(/^\/v25\.0/, '')
    const call = { method: req.method, path, versioned: u.pathname.startsWith('/v25.0'), q: Object.fromEntries(u.searchParams), f, auth: req.headers.authorization }
    M.calls.push(call)
    if (path === '/refresh_access_token') {
      if (M.on.refresh) return M.on.refresh(res)
      M.keys.add(KEY2)
      return res.end(JSON.stringify({ access_token: KEY2, token_type: 'bearer', expires_in: 5183944 }))
    }
    if (!M.keys.has((req.headers.authorization ?? '').replace('Bearer ', ''))) return err(res, 400, 190, 463, 'Error validating access token: Session has expired.')
    if (path === '/me') return res.end(JSON.stringify(M.me ?? { data: [{ user_id: USER, username: 'sporta.sportwear' }] }))
    if (path === `/${USER}/media` && req.method === 'POST') {
      if (M.on.media) { const h = M.on.media; if (h(res, f, call) !== false) return }
      const id = '1800' + String(++M.n).padStart(8, '0')
      if (f.media_type !== 'CAROUSEL') {
        const r = await fetch(f.image_url).catch(() => null)
        const b = r ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0)
        if (!r || r.status !== 200 || r.headers.get('content-type') !== 'image/jpeg') return err(res, 400, 9004, 2207052, 'The media could not be fetched from this URI')
        const [w, h] = jpegSize(b), ratio = w / h
        if (f.media_type !== 'STORIES' && (ratio < 0.8 || ratio > 1.91)) return err(res, 400, 36003, 2207009, 'aspect ratio')
        M.boxes.set(id, { f, bytes: b, status: 'FINISHED' })
      } else M.boxes.set(id, { f, status: 'FINISHED' })
      return res.end(JSON.stringify({ id }))
    }
    if (path === `/${USER}/media_publish`) {
      M.publishes++
      const box = M.boxes.get(f.creation_id)
      const publish = () => { box.status = 'PUBLISHED'; const id = '1799' + String(M.live.length + 1).padStart(8, '0'); M.live.push({ id, box, at: new Date().toISOString() }); return id }
      if (M.on.publish) { const h = M.on.publish; if (h(res, publish, req) !== false) return }
      if (box.status !== 'FINISHED') return err(res, 400, 9007, 2207027, 'Media is not ready')
      return res.end(JSON.stringify({ id: publish() }))
    }
    if (path === `/${USER}/media`) return res.end(JSON.stringify({ data: M.live.slice(-1).map((m) => ({ id: m.id, permalink: `https://www.instagram.com/p/${m.id}/`, timestamp: m.at })) }))
    const id = path.slice(1) || u.searchParams.get('ids')
    if (M.boxes.has(id)) {
      if (M.on.state) { const h = M.on.state; if (h(res, M.boxes.get(id), call) !== false) return }
      const s = { status_code: M.boxes.get(id).status, id }
      return res.end(JSON.stringify(path === '/' ? { [id]: s } : s))
    }
    const m = M.live.find((x) => x.id === id)
    return m ? res.end(JSON.stringify({ permalink: `https://www.instagram.com/p/${m.id}/`, id })) : err(res, 400, 100, 33, 'Unsupported get request')
  })
}).listen(0, '127.0.0.1')
await new Promise((r) => meta.once('listening', r))
rig.rewriteApiConfig({ instagram_api_base: `http://127.0.0.1:${meta.address().port}/v25.0`, instagram_media_base: `${rig.SITE}/api`, hide_products_without_photo: false, admin_alert_email: 'owner@sporta.test' })

// ---------------------------------------------------------------------------- helpers
const jpg = (w, h, seed = 1, type = 'jpeg') => 'data:image/jpeg;base64,' + execFileSync('php', ['-r', `$i = imagecreatetruecolor(${w}, ${h}); imagefill($i, 0, 0, imagecolorallocate($i, ${seed * 37 % 255}, 120, 60)); ob_start(); image${type}($i); echo base64_encode(ob_get_clean());`], { encoding: 'utf8', maxBuffer: 1 << 26 })
const FEED = jpg(1080, 1350, 1), FEED2 = jpg(1080, 1350, 2), FEED3 = jpg(1080, 1350, 3), STORY = jpg(1080, 1920, 4), SQUARE = jpg(1080, 1080, 5)
const run = async () => JSON.parse(await rig.phpCli('cron-instagram.php', ['--run']))
const get = async () => (await rig.admin('instagram')).body
const act = (route, body) => rig.admin('instagram_' + route, { method: 'POST', body })
const errOf = async (route, body) => { const r = await act(route, body); return `${r.status} ${r.body?.error}` }
const base = { kind: 'feed', title: 'Test', caption: 'مرحبا #سبورتا', checks: [], images: [{ image: FEED, alt: 'A sweatshirt' }] }
/** Adds a post and returns it as the screen sees it. */
const add = async (o = {}) => { const r = await act('save', { ...base, ...o }); if (r.status !== 200) throw new Error('save: ' + r.text.slice(0, 200)); return r.body.posts[0] }
const now = (p) => act('approve', { id: p.id, version: p.version, now: true })
const post = async (id) => (await get()).posts.find((p) => p.id === id)
const row = (id, col) => rig.one(`select ${col} from instagram_posts where id = ${id}`)
const mails = () => readdirSync(join(rig.tmp, 'mail')).filter((f) => f.startsWith('m-')).map((f) => {
  const m = readFileSync(join(rig.tmp, 'mail', f), 'utf8')
  return m + [...m.matchAll(/(?:^|\n)((?:[A-Za-z0-9+/=]{20,}\r?\n?)+)/g)].map((x) => Buffer.from(x[1], 'base64').toString('utf8')).join('\n')
})
const fresh = async () => { reset(); rig.mailClear(); restore(); await rig.sql('delete from instagram_posts; delete from rate_limit') }
const kuwait = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuwait', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))

try {
  await rig.adminSignIn()
  await rig.sql(`insert into products (slug, name_en, name_ar, price, active) values ('ig-hood', 'Test hood', 'هودي', 10.000, 1), ('ig-top', 'Test top', 'توب', 8.000, 1);
    insert into product_variants (sku, slug, size, stock) values ('IGH-M', 'ig-hood', 'M', 3), ('IGH-L', 'ig-hood', 'L', 1), ('IGT-M', 'ig-top', 'M', 2)`)
  const HOOD = { slug: 'ig-hood', price_fils: 10000, sizes: ['M', 'L'] }

  head('connecting')
  let v = await get()
  is(v.connected === false && v.on === false && v.time === '20:00' && v.days.join() === '0,2,4' && v.posts.length === 0, 'before it is set up: not connected, off, Sunday Tuesday Thursday at 20:00', v)
  is((await run()).result === 'not_connected' && M.calls.length === 0, 'and the cron does nothing')
  is(await errOf('schedule', { on: true, days: [0], time: '20:00' }) === '422 not_connected', 'posting cannot be switched on without an account')
  is(await errOf('connect', { token: 'not a key!' }) === '422 invalid_token', 'something that is no key is refused before Meta is asked')
  let r = await act('connect', { token: 'IGQ' + 'x'.repeat(50) })
  is(r.status === 200 && /Session has expired/.test(r.body.refused) && !(await get()).connected, 'a key Meta refuses is not kept, and Meta’s own words come back', r.text)
  r = await act('connect', { token: `  ${KEY}\n` })
  is(r.body.connected && r.body.on && r.body.username === 'sporta.sportwear', 'a good key connects the account and switches posting on', r.text.slice(0, 300))
  M.me = { user_id: USER, username: 'sporta.sportwear', id: '9' }
  is((await act('connect', { token: KEY })).body.connected, 'Meta’s answer is understood with and without its list')
  is(!r.text.includes(KEY) && !(await rig.admin('instagram')).text.includes('IGQ'), 'the key is never sent back')
  is(await rig.num(`select count(*) from admin_activity_log where action_key = 'instagram_connect'`) >= 1, 'connecting is in the activity log')

  head('who may do this')
  const raw = (route, headers, body = '{}') => fetch(`${rig.SITE}/api/admin.php?r=instagram_${route}`, { method: 'POST', headers, body }).then((x) => x.status)
  const [cookie] = await rig.adminSessions(1)
  is((await fetch(`${rig.SITE}/api/admin.php?r=instagram`)).status === 401 && await raw('save', { 'Content-Type': 'application/json', 'X-Sporta-Admin': '1' }) === 401, 'nobody without a session')
  const foreign = [await raw('disconnect', { Cookie: cookie, 'Content-Type': 'application/json' }), await raw('disconnect', { Cookie: cookie, 'X-Sporta-Admin': '1', 'Content-Type': 'text/plain' }),
    await raw('disconnect', { Cookie: cookie, 'X-Sporta-Admin': '1', 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' })]
  is(foreign.every((x) => x >= 400 && x <= 403), 'nor another website through the owner’s browser', foreign)
  is((await get()).connected, 'and nothing changed')
  is(/forbidden/.test(await rig.phpCli('cron-instagram.php')) && (await fetch(`${rig.SITE}/api/cron-instagram.php`)).status === 403, 'the cron answers only the host')

  head('what a post may be')
  const bad = async (o, want, name) => { const e = await errOf('save', { ...base, ...o }); is(e === want, name, e) }
  await bad({ images: [] }, '422 picture_needed', 'a post needs a picture')
  await bad({ images: [{ image: jpg(400, 500, 1, 'png') }] }, '422 invalid_picture', 'a PNG that calls itself a JPEG is refused')
  await bad({ images: [{ image: 'data:image/jpeg;base64,' + Buffer.from('<?php echo 1;').toString('base64') }] }, '422 invalid_picture', 'so is anything that is no picture')
  await bad({ images: [{ image: FEED.replace('image/jpeg', 'image/svg+xml') }] }, '422 invalid_picture', 'and another kind of picture')
  await bad({ images: [{ image: 'data:image/jpeg;base64,' + 'A'.repeat(1400000) }] }, '413 picture_too_large', 'over about 1 MB is refused')
  await bad({ images: [{ image: jpg(2000, 2500) }] }, '422 picture_size', 'wider than Instagram shows is refused')
  await bad({ images: [{ image: STORY }] }, '422 picture_shape', 'a story shape is not a feed picture')
  await bad({ kind: 'story' }, '422 story_shape', 'nor the other way round')
  await bad({ kind: 'story', images: [{ image: STORY }, { image: STORY }] }, '422 too_many_pictures', 'a story is one picture')
  await bad({ images: Array.from({ length: 11 }, () => ({ image: SQUARE })) }, '422 too_many_pictures', 'at most ten in a feed post')
  await bad({ images: [{ image: FEED }, { image: SQUARE }] }, '422 mixed_shapes', 'all pictures of a post have one shape, or Instagram crops them')
  await bad({ caption: 'ا'.repeat(2201) }, '422 caption_too_long', 'a caption over 2,200 characters is refused')
  await bad({ caption: '👟'.repeat(1101) }, '422 caption_too_long', 'counted as Instagram counts, an emoji is two')
  await bad({ caption: Array.from({ length: 31 }, (_, i) => '#وسم' + i).join(' ') }, '422 too_many_hashtags', 'at most 30 hashtags')
  await bad({ caption: Array.from({ length: 21 }, (_, i) => '@a' + i).join(' ') }, '422 too_many_mentions', 'at most 20 mentions')
  await bad({ checks: [{ slug: 'nope', price_fils: null, sizes: [] }] }, '422 invalid_products', 'a product the shop does not have is refused')
  await bad({ checks: [HOOD, HOOD] }, '422 invalid_products', 'a product twice, too')
  await bad({ checks: [{ ...HOOD, sizes: ['XXS'] }] }, '422 invalid_products', 'and a size the shop does not have')
  await bad({ kind: 'reel' }, '422 bad_request', 'only feed posts and stories')
  is(await rig.num('select count(*) from instagram_posts') === 0 && await rig.num('select count(*) from instagram_images') === 0, 'nothing of all that was kept')
  const CAP = 'سطر أول.\n\nسطر ثانٍ 👟\n#سبورتا #الكويت'
  let p = await add({ caption: CAP.replace(/\n/g, '\r\n') + '\u0007', checks: [HOOD] })
  is(p.status === 'waiting' && p.caption === CAP && p.images[0].width === 1080 && p.images[0].alt === 'A sweatshirt', 'a good post waits for approval, its line breaks kept', p)

  head('the picture Meta fetches')
  const src = `${rig.SITE}/api/${p.images[0].src}`, pic = await fetch(src)
  is(pic.status === 200 && pic.headers.get('content-type') === 'image/jpeg' && Buffer.from(await pic.arrayBuffer()).equals(Buffer.from(FEED.split(',')[1], 'base64')), 'is the very file, as a JPEG')
  is(/immutable/.test(pic.headers.get('cache-control')), 'kept by caches: a changed picture has another address')
  const miss = await Promise.all([src.replace(/-[0-9a-f]{16}/, '-' + '0'.repeat(16)), src.replace('-0-', '-1-'), src.replace('.jpg', ''), src.replace(/f=.*/, 'f[]=1')].map((x) => fetch(x).then((y) => y.status)))
  is(miss.every((s) => s === 404), 'nobody finds one without its exact address', miss)

  head('approval and times')
  is((await run()).result === 'nothing_due' && M.publishes === 0, 'an unapproved post never goes out')
  await rig.sql(`update product_variants set stock = 0 where sku = 'IGH-L'`)
  is(await errOf('approve', { id: p.id, version: p.version }) === '422 not_true' && (await post(p.id)).problems[0].sizes.join() === 'L', 'a post that says something untrue cannot be approved, and the screen says what')
  await rig.sql(`update product_variants set stock = 1 where sku = 'IGH-L'`)
  r = await act('approve', { id: p.id, version: p.version }); p = r.body.posts[0]
  is(p.status === 'approved' && /^(Sun|Tue|Thu),? 20:00$/.test(kuwait(p.post_at)) && Date.parse(p.post_at) > Date.now() && Date.parse(p.post_at) < Date.now() + 4 * 864e5, 'approved, it takes the next Sunday, Tuesday or Thursday at 20:00 in Kuwait', kuwait(p.post_at))
  let q = await add(); q = (await act('approve', { id: q.id, version: q.version })).body.posts[0]
  is(/^(Sun|Tue|Thu),? 20:00$/.test(kuwait(q.post_at)) && Date.parse(q.post_at) > Date.parse(p.post_at), 'the next one takes the time after it', [p.post_at, q.post_at])
  is(r.body.next_time !== p.post_at, 'and the screen shows the next free one')
  const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10)
  is((await act('approve', { id: q.id, version: q.version, at: `${day}T14:30` })).body.posts[0].post_at === `${day}T11:30:00Z`, 'a time the owner types is Kuwait time')
  q = await post(q.id)
  is(await errOf('approve', { id: q.id, version: q.version, at: '2020-01-01T10:00' }) === '422 invalid_time' && await errOf('approve', { id: q.id, version: q.version, at: `${day}T25:00` }) === '422 invalid_time', 'a past or impossible time is refused')
  const e1 = await act('save', { ...base, id: q.id, version: q.version, caption: 'changed', images: [{ keep: 0, alt: 'same picture' }] })
  is(e1.body.posts[0].status === 'waiting' && e1.body.posts[0].post_at === null && e1.body.posts[0].images[0].src === q.images[0].src && e1.body.posts[0].images[0].alt === 'same picture', 'changing a post takes its approval away and keeps its picture', e1.text.slice(0, 300))
  is(await errOf('approve', { id: q.id, version: q.version }) === '409 changed' && await errOf('save', { ...base, id: q.id, version: q.version }) === '409 changed' && await errOf('delete', { id: q.id, version: q.version }) === '409 changed', 'a screen that shows an older version changes nothing')
  p = await post(p.id)
  is((await act('unapprove', { id: p.id, version: p.version })).body.posts.find((x) => x.id === p.id).status === 'waiting', 'an approval can be taken back')
  is((await act('schedule', { on: true, days: [6, 1, 1], time: '18:15' })).body.days.join() === '1,6', 'the owner chooses the days and the time')
  p = await post(p.id); p = (await act('approve', { id: p.id, version: p.version })).body.posts.find((x) => x.id === p.id)
  is(/^(Mon|Sat),? 18:15$/.test(kuwait(p.post_at)), 'and new approvals follow them', kuwait(p.post_at))
  is(await errOf('schedule', { on: true, days: [], time: '18:15' }) === '422 invalid_days' && await errOf('schedule', { on: true, days: [7], time: '18:15' }) === '422 invalid_days' && await errOf('schedule', { on: true, days: [1], time: '24:00' }) === '422 invalid_time', 'an impossible schedule is refused')
  await act('schedule', { on: true, days: [0, 2, 4], time: '20:00' })

  head('sending')
  await fresh()
  p = await add({ caption: CAP, checks: [HOOD] }); await now(p)
  r = await run()
  const m = M.live[0]
  is(r.result === 'posted' && M.live.length === 1 && m.box.f.caption === CAP && m.box.f.alt_text === 'A sweatshirt' && m.box.bytes.equals(Buffer.from(FEED.split(',')[1], 'base64')), 'a due post goes out with its text, its description and its very picture', r)
  is(M.calls.every((c) => c.auth === `Bearer ${KEY}` && c.versioned && !JSON.stringify([c.q, c.f, c.path]).includes(KEY)), 'the key travels in the header only')
  p = await post(p.id)
  is(p.status === 'posted' && p.permalink === `https://www.instagram.com/p/${m.id}/` && p.posted_at !== null, 'the screen links to it', p)
  is((await run()).result === 'nothing_due' && M.publishes === 1, 'the next run sends nothing')
  is(await rig.num(`select count(*) from admin_activity_log where action_key = 'instagram_posted_${p.id}'`) === 1, 'the activity log has it')
  is(await errOf('save', { ...base, id: p.id, version: p.version }) === '409 changed' && await errOf('approve', { id: p.id, version: p.version, now: true }) === '409 changed', 'a posted post cannot be changed or sent again')
  p = await add({ images: [{ image: FEED, alt: 'one' }, { image: FEED2 }, { image: FEED3, alt: 'three' }] }); await now(p); r = await run()
  const kids = M.live[1]?.box.f.children?.split(',').map((x) => M.boxes.get(x))
  is(r.result === 'posted' && M.live[1].box.f.media_type === 'CAROUSEL' && M.live[1].box.f.caption === base.caption && kids.length === 3 && kids.every((k) => k.f.is_carousel_item === 'true' && !k.f.caption)
    && [FEED, FEED2, FEED3].every((x, i) => kids[i].bytes.equals(Buffer.from(x.split(',')[1], 'base64'))) && kids[0].f.alt_text === 'one' && !('alt_text' in kids[1].f), 'several pictures go out as one post to swipe, in their order', r)
  p = await add({ kind: 'story', caption: 'ignored', images: [{ image: STORY }] }); await now(p); r = await run()
  is(r.result === 'posted' && M.live[2].box.f.media_type === 'STORIES' && !('caption' in M.live[2].box.f), 'a story goes out as a story', r)
  const two = [await add(), await add()]; for (const x of two) await now(x)
  is((await run()).result === 'posted' && M.live.length === 4 && (await run()).result === 'posted' && M.live.length === 5, 'two due posts go out one per run')

  head('it must still be true')
  await fresh()
  const held = async (sql, back, want, name) => {
    await fresh(); const x = await add({ checks: [HOOD, { slug: 'ig-top', price_fils: 8000, sizes: ['M'] }] }); await now(x)
    await rig.sql(sql); const a = await run(), s = await post(x.id); const mail = mails().join('\n')
    is(a.result === 'held' && s.status === 'held' && s.post_at === null && M.calls.length === 0 && want.every((w) => mail.includes(w)), name, [a, s.status, M.calls.length, mail.slice(0, 600)])
    await rig.sql(back)
  }
  await held(`update products set price = 12.000 where slug = 'ig-hood'`, `update products set price = 10.000 where slug = 'ig-hood'`, ['Test hood: the post says KWD 10.000, the shop says KWD 12.000', '10.000 د.ك'], 'a price that changed holds the post, sends nothing and mails the owner both prices')
  await held(`update products set sale_price = 7.000 where slug = 'ig-hood'`, `update products set sale_price = null where slug = 'ig-hood'`, ['KWD 7.000'], 'so does a sale')
  await held(`update product_variants set stock = 0 where sku = 'IGH-L'`, `update product_variants set stock = 1 where sku = 'IGH-L'`, ['Test hood has no L left', 'نفد المقاس L'], 'a size that sold out')
  await held(`update product_variants set stock = 0 where slug = 'ig-top'`, `update product_variants set stock = 2 where slug = 'ig-top'`, ['Test top is sold out'], 'a product that sold out')
  await held(`update products set active = 0 where slug = 'ig-top'`, `update products set active = 1 where slug = 'ig-top'`, ['Test top', 'not in the shop'].slice(1), 'a product taken off the shop')
  await fresh(); p = await add({ checks: [{ slug: 'ig-hood', price_fils: null, sizes: [] }] }); await now(p); await rig.sql(`update products set price = 11 where slug = 'ig-hood'; update product_variants set stock = 0 where sku = 'IGH-L'`)
  is((await run()).result === 'posted', 'a picture that names no price and no size is not held for them')
  await rig.sql(`update products set price = 10 where slug = 'ig-hood'; update product_variants set stock = 1 where sku = 'IGH-L'`)

  head('never twice')
  await fresh(); p = await add(); await now(p)
  M.on.publish = (res, publish) => { publish(); res.statusCode = 500; res.end('oops') }
  is((await run()).result === 'posted' && M.publishes === 1 && (await post(p.id)).permalink !== '', 'published although Meta answered with an error: it is found, and linked')
  await fresh(); p = await add(); await now(p)
  M.on.publish = (res, publish, req) => { publish(); req.socket.destroy() }
  M.on.state = (res, box) => (box.status === 'PUBLISHED' ? (err(res, 500, 2, 0, 'later'), true) : false)
  const three = [(await run()).result, (await run()).result, (await run()).result, (await run()).result]
  is(three.join() === 'unsure,unsure,failed,nothing_due' && M.publishes === 1 && (await post(p.id)).note === 'check_instagram' && mails().length === 1 && /could appear twice/.test(mails()[0]), 'nobody can say whether it went out: asked three times, never sent again, the owner is told to look', [three, M.publishes, (await post(p.id)).note])
  await fresh(); p = await add(); await now(p)
  M.on.publish = (res) => { M.on.publish = null; res.statusCode = 503; res.end('') }
  is((await run()).result === 'unsure' && (await run()).result === 'posted' && M.live.length === 1 && M.boxes.size === 1, 'it did not go out after all: the same prepared post is sent, not a second one')
  await fresh(); p = await add(); await now(p); await run(); const box = [...M.boxes.keys()][0]
  await rig.sql(`update instagram_posts set status = 'posting', container_id = '${box}', posted_at = null, started_at = utc_timestamp() where id = ${p.id}`)
  is((await run()).result === 'posted' && M.publishes === 1, 'a run that died after publishing: the next one sees it is out')
  await fresh(); p = await add(); await now(p); await rig.sql(`update instagram_posts set status = 'posting', started_at = utc_timestamp() where id = ${p.id}`)
  is((await run()).result === 'again' && (await run()).result === 'posted' && M.publishes === 1, 'one that died before Meta had the post: it starts over')
  await fresh(); p = await add(); await now(p)
  M.on.media = (res, f) => { M.on.media = null; setTimeout(async () => { const id = '1800999'; M.boxes.set(id, { f, status: 'FINISHED' }); res.end(JSON.stringify({ id })) }, 1200) }
  const both = await Promise.all([run(), sleep(300).then(run)])
  is(both.map((x) => x.result).join() === 'posted,busy' && M.publishes === 1, 'two runs at once: the second leaves at once', both)

  head('trouble')
  await fresh(); p = await add(); await now(p)
  M.on.state = (res, b) => { b.looks = (b.looks ?? 0) + 1; b.status = b.looks < 12 ? 'IN_PROGRESS' : 'FINISHED'; return false }
  is((await run()).result === 'preparing' && await row(p.id, 'status') === 'posting' && (await run()).result === 'posted' && M.boxes.size === 1, 'a slow picture is waited for across runs, not sent again')
  await fresh(); p = await add(); await now(p); M.on.state = (res, b) => { b.status = 'IN_PROGRESS'; return false }; await run()
  await rig.sql(`update instagram_posts set started_at = utc_timestamp() - interval 2 hour where id = ${p.id}`)
  is((await run()).result === 'again' && await row(p.id, 'status') === 'approved', 'one Meta never finishes is given up after an hour and started afresh')
  await fresh(); p = await add(); await now(p); M.on.state = (res, b) => { b.status = 'ERROR'; return false }
  let rs = [(await run()).result, (await run()).result, (await run()).result]
  is(rs.join() === 'again,again,failed' && (await post(p.id)).note === 'not_ready' && M.publishes === 0 && mails().length === 1, 'a picture Meta cannot prepare: three tries, then the owner is told', rs)
  await fresh(); p = await add(); await now(p); await rig.sql(`update instagram_images set hash = repeat('0', 64)`)
  M.on.media = (res) => { err(res, 400, 9004, 2207052, 'The media could not be fetched') }
  rs = [(await run()).result, (await run()).result, (await run()).result]
  is(rs.join() === 'again,again,failed' && (await post(p.id)).note.startsWith('picture_unreachable'), 'a picture Meta cannot fetch, the same', rs)
  await fresh(); p = await add(); await now(p); M.on.publish = (res) => { err(res, 400, 9, 2207042, 'You reached maximum number of posts') }
  is((await run()).result === 'moved' && await row(p.id, 'status') === 'approved' && Date.parse((await post(p.id)).post_at) > Date.now(), 'the daily limit moves the post to the next free time')
  await fresh(); p = await add(); await now(p); M.on.media = (res) => { err(res, 400, 4, 2207051, 'We restrict certain activity to protect our community. ' + KEY) }
  is((await run()).result === 'failed' && /refused: We restrict certain activity/.test((await post(p.id)).note) && !(await post(p.id)).note.includes(KEY) && /We restrict/.test(mails()[0]) && !mails()[0].includes(KEY), 'a refusal is not tried again; Meta’s words reach the owner, a key in them does not', (await post(p.id)).note)
  p = await post(p.id); M.on = {}; await now(p)
  is((await run()).result === 'posted', 'approved again, it goes out')
  await fresh(); p = await add(); await now(p); M.keys.clear()
  is((await run()).result === 'reconnect' && await row(p.id, 'status') === 'approved' && (await get()).broken && !(await get()).connected && mails().length === 1, 'a dead key stops the posting, keeps the approved post and tells the owner')
  const before = M.calls.length
  is((await run()).result === 'reconnect' && M.calls.length === before && mails().length === 1, 'once')
  M.keys.add(KEY); await act('connect', { token: KEY })
  is((await run()).result === 'posted' && !(await get()).broken, 'connected again, the post goes out')

  head('late, off, and the key')
  await fresh(); const late = [await add(), await add()]; for (const x of late) await now(x)
  await rig.sql(`update instagram_posts set post_at = utc_timestamp() - interval 5 hour`)
  is((await run()).result === 'nothing_due' && M.publishes === 0, 'five hours late is not that evening any more')
  const slots = (await get()).posts.map((x) => x.post_at)
  is(new Set(slots).size === 2 && slots.every((s) => /20:00$/.test(kuwait(s)) && Date.parse(s) > Date.now()), 'each moves to a free time of its own', slots.map(kuwait))
  await fresh(); p = await add(); await now(p); await act('schedule', { on: false, days: [0, 2, 4], time: '20:00' })
  is((await run()).result === 'off' && M.calls.length === 0, 'switched off, nothing goes out')
  await rig.sql(`update instagram_posts set status = 'posting', container_id = '180055', started_at = utc_timestamp()`); M.boxes.set('180055', { f: {}, status: 'FINISHED' })
  is((await run()).result === 'again' && await row(p.id, 'status') === 'approved' && M.publishes === 0, 'switched off half way, the post goes back instead of out')
  await act('schedule', { on: true, days: [0, 2, 4], time: '20:00' })
  const age = (s) => rig.sql(`update settings set value = json_set(value, '$.key_at', unix_timestamp() - ${s}, '$.key_until', unix_timestamp() + 1000000, '$.key_tried', 0) where name = 'instagram'`)
  await fresh(); await age(3 * 86400); await run()
  is(M.calls.length === 0, 'a three-day-old key is left alone')
  await age(8 * 86400); await run()
  const ref = M.calls.find((c) => c.path === '/refresh_access_token')
  is(ref && !ref.versioned && ref.q.grant_type === 'ig_refresh_token' && ref.q.access_token === KEY && Date.parse((await get()).key_until) > Date.now() + 59 * 864e5, 'a week-old key is renewed for sixty more days', M.calls)
  p = await add(); await now(p); M.keys.delete(KEY)
  is((await run()).result === 'posted' && M.calls.at(-1).auth === `Bearer ${KEY2}`, 'and the new one is used')
  M.on.refresh = (res) => { res.statusCode = 500; res.end('') }; await age(8 * 86400); await run(); const n1 = M.calls.length; await run()
  is((await get()).connected && M.calls.length === n1, 'a renewal that fails is tried again hours later, and the key stays')
  M.on.refresh = (res) => { err(res, 400, 190, 0, 'expired') }; await age(8 * 86400); rig.mailClear()
  is((await run()).result === 'reconnect' && (await get()).broken && mails().length === 1, 'a key that can no longer be renewed is reported')
  M.keys.add(KEY); M.on = {}; await act('connect', { token: KEY })

  head('tidying up')
  await fresh(); p = await add({ images: [{ image: FEED }, { image: FEED2 }] }); await now(p); await run()
  const w = await add({ images: [{ image: FEED }, { image: FEED2 }] })
  await rig.sql(`update instagram_posts set posted_at = utc_timestamp() - interval 31 day where id = ${p.id}`); await run()
  is((await post(p.id)).images.length === 1 && (await post(w.id)).images.length === 2, 'a month after it went out only the first picture is kept here')
  p = await post(p.id); is(!(await act('delete', { id: p.id, version: p.version })).body.posts.some((x) => x.id === p.id) && await rig.num(`select count(*) from instagram_images where post_id = ${p.id}`) === 0, 'a post can be removed from the list, its pictures with it')
  await now(w); await rig.sql(`update instagram_posts set status = 'posting' where id = ${w.id}`)
  v = (await act('disconnect', {})).body
  is(!v.connected && !v.on && v.posts[0].status === 'failed' && v.posts[0].note === 'check_instagram' && !/IGQ/.test(await rig.one(`select value from settings where name = 'instagram'`)), 'disconnecting forgets the key and settles a post that was half way')
  is(!/PHP (Warning|Fatal|Notice|Deprecated)/.test(rig.phpErrors()), 'no PHP warning in the whole run', rig.phpErrors().slice(0, 400))

  head('the prepared posts of ops/instagram-posts')
  await fresh(); await act('connect', { token: KEY })
  const sets = readdirSync(join(WEB, 'ops/instagram-posts'))
  const load = (set, ...x) => execFileSync('php', [join(WEB, 'scripts/instagram-load-posts.php'), '--api', join(rig.STAGE, 'api'), '--set', join(WEB, 'ops/instagram-posts', set), ...x], { encoding: 'utf8', env: rig.phpEnv })
  for (const set of sets) {
    const posts = JSON.parse(readFileSync(join(WEB, 'ops/instagram-posts', set, 'posts.json'), 'utf8'))
    for (const c of posts.flatMap((x) => x.checks)) await rig.sql(`insert ignore into products (slug, name_en, name_ar, price, active) values ('${c.slug}', '${c.slug}', '${c.slug}', 1, 1);
      update products set price = ${c.price_fils / 1000}, sale_price = null, active = 1 where slug = '${c.slug}'; ${c.sizes.map((z) => `insert into product_variants (sku, slug, size, stock) values (left(concat('T', md5('${c.slug}${z}')), 20), '${c.slug}', '${z}', 2) on duplicate key update stock = 2;`).join(' ')}`)
    is(/PLAN_OK wrong=0/.test(load(set)) && await rig.num('select count(*) from instagram_posts') === 0, `${set}: the plan writes nothing`, load(set))
    const text = load(set, '--apply'), list = (await get()).posts
    is(new RegExp(`LOAD_OK added=${posts.length} wrong=0`).test(text) && list.length === posts.length && list.every((x) => x.status === 'waiting' && x.problems.length === 0), `${set}: every post passes the shop's own rules and waits for approval`, text)
    is(posts.every((x) => list.some((y) => y.title === x.title && y.caption === x.caption && y.images.length === x.images.length)), `${set}: with its own text and pictures`)
    is(/LOAD_OK added=0/.test(load(set, '--apply')), `${set}: running it again adds nothing`)
    for (const x of list) await now(x)
    const res = []; for (const x of list) res.push((await run()).result)
    is(res.every((x) => x === 'posted') && M.live.length === posts.length, `${set}: and Instagram takes every one`, res)
  }

  head('each rule cut must be noticed')
  await act('connect', { token: KEY })
  const cut = async (pairs, scene, name) => {
    await fresh(); let src = SOURCE
    for (const [from, to] of pairs) { if (!src.includes(from)) throw new Error('mutant does not apply: ' + from); src = src.replace(from, to) }
    writeFileSync(FILE, src); is(await scene(), 'MUTANT ' + name); restore()
  }
  await cut([["where status = 'approved' and post_at <= ? order by", "where status in ('approved', 'waiting') and coalesce(post_at, '2020-01-01') <= ? order by"], ["where id = ? and version = ? and status = 'approved'\");\n    $q->execute([$p['started_at']", "where id = ? and version = ?\");\n    $q->execute([$p['started_at']"]],
    async () => { await add(); await run(); return M.live.length === 1 }, 'without the approval rule a waiting post goes out')
  await cut([["status = 'waiting', post_at = null, approved_by = null,", "approved_by = null,"]], async () => { let x = await add(); await now(x); x = await post(x.id); await act('save', { ...base, id: x.id, version: x.version, caption: 'other' }); await run(); return M.live[0]?.box.f.caption === 'other' }, 'an edit that keeps the approval goes out unread')
  await cut([['if ($wrong !== []) {', 'if (false) {']], async () => { const x = await add({ checks: [HOOD] }); await now(x); await rig.sql(`update products set price = 12 where slug = 'ig-hood'`); await run(); await rig.sql(`update products set price = 10 where slug = 'ig-hood'`); return M.live.length === 1 }, 'without the truth check a wrong price goes out')
  await cut([["if (ig_state($s, $box) === 'PUBLISHED') return ig_done($db, $s, $p, '');\n    if (!$clear) return ig_unsure($db, $cfg, $p);", '']], async () => { const x = await add(); await now(x); M.on.publish = (res, publish) => { M.on.publish = null; publish(); res.statusCode = 500; res.end('') }; await run(); await run(); return M.live.length === 2 }, 'without asking Meta first a post goes out twice')
  await cut([["if ((string) $lock->fetchColumn() !== '1') return", 'if (false) return']], async () => { const x = await add(); await now(x); let g = 0; M.on.media = (res, f) => { const id = '18009' + ++g + '00'; setTimeout(() => { M.boxes.set(id, { f, status: 'FINISHED' }); res.end(JSON.stringify({ id })) }, 1000) }; const a = await Promise.all([run(), sleep(300).then(run)]); return !a.some((z) => z.result === 'busy') }, 'without the lock two runs work at once')
} catch (e) { fail++; console.log('FAIL', 'the run stopped:', e.stack) } finally { meta.close(); rig.stop() }
console.log(`\n${ok} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
