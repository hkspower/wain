// LIVE PRODUCT PHOTOS PROBE - read-only (GET and HEAD only, no sign-in, no write). Run as a one-shot VPS job from a pushed commit.
// Reports: whether the small-copy list exists, how many listed products have copies, and the size of the original photographs.
const B = 'https://www.sporta.com.kw'
const get = async (p, m = 'GET') => { const r = await fetch(B + p, { method: m, redirect: 'manual' }); return r }
const v = await get('/images/products/responsive/variants.txt')
const vt = v.status === 200 ? await v.text() : ''
console.log('variants.txt', v.status, v.headers.get('content-type'), vt.length, 'bytes', vt.split('\n').filter(Boolean).length, 'lines')
console.log(vt.split('\n').slice(0, 3).join(' | '))
const p = await get('/api/api.php?r=products'); const rows = await p.json()
const list = Array.isArray(rows) ? rows : (rows.products || [])
console.log('products', list.length)
let withCopy = 0, origMax = 0, origs = []
const stems = new Set(vt.split('\n').map((l) => l.split(/\s+/)[0]).filter(Boolean))
for (const r of list) { const img = r.image || `/images/products/${r.slug}.jpg`; const stem = img.split('/').pop().replace(/\.[a-z]+$/i, ''); if (stems.has(stem) || stems.has(r.slug)) withCopy++ }
console.log('products with a copy listed', withCopy, 'of', list.length)
for (const r of list.slice(0, 40)) { const img = r.image || `/images/products/${r.slug}.jpg`; const h = await get(img, 'HEAD'); const len = Number(h.headers.get('content-length') || 0); origs.push([r.slug, h.status, len]); origMax = Math.max(origMax, len) }
console.log('original photos status', [...new Set(origs.map((o) => o[1]))].join(','), 'largest', origMax, 'avg', Math.round(origs.reduce((a, o) => a + o[2], 0) / origs.length))
const sample = origs.slice(0, 3).map((o) => o.join(' ')).join(' | ')
console.log('sample', sample)
const cp = await get('/images/products/responsive/' + (vt.split('\n')[0].split(/\s+/)[0] || 'x') + '-320.webp', 'HEAD')
console.log('one copy -320', cp.status, cp.headers.get('content-type'), cp.headers.get('content-length'))
