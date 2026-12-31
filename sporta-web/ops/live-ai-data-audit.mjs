// READ-ONLY audit of the shop data the Sporta AI answers from (owner, 2025-12-31: "improve sporta ai data").
// Only public GET routes are read (products, brands, content, stock). Nothing is written, nothing is sent to the assistant.
// It prints the gaps the assistant cannot answer from: products with no or a very short description, no material, no brand,
// no sizes in stock, and the shop content that is blank. The fix is the owner's entry in /backends (the shop's own facts).
const BASE = 'https://www.sporta.com.kw'

async function get(route) {
  const res = await fetch(`${BASE}/api/api.php?r=${route}`, { headers: { accept: 'application/json' } })
  if (!res.ok) return { error: res.status }
  return res.json()
}

const products = await get('products')
const list = Array.isArray(products) ? products : (products.products ?? [])
const brands = await get('brands')
const content = await get('content')
const stock = await get('stock')
// The stock route lists sizes; count, per slug, how many sizes are in stock (a size is any object with an in_stock flag).
const stockBySlug = new Map()
const walk = (node, slug) => {
  if (!node || typeof node !== 'object') return
  if (typeof node.slug === 'string') slug = node.slug
  if (typeof node.in_stock === 'boolean') {
    const e = stockBySlug.get(slug) ?? { total: 0, inStock: 0 }
    e.total += 1; if (node.in_stock) e.inStock += 1
    stockBySlug.set(slug, e)
  }
  for (const v of Array.isArray(node) ? node : Object.values(node)) walk(v, slug)
}
walk(stock, null)

const rows = list.map((p) => {
  const desc = String(p.desc_en ?? '').trim()
  const descAr = String(p.desc_ar ?? '').trim()
  const st = stockBySlug.get(p.slug) ?? { total: 0, inStock: 0 }
  return {
    slug: p.slug,
    descLen: desc.length,
    descArLen: descAr.length,
    fabric: p.fabric ? 'yes' : 'no',
    brand: p.brand_slug ? 'yes' : 'no',
    sizesInStock: st.inStock,
    sizesTotal: st.total,
    category: p.category ?? '',
  }
})

const noDesc = rows.filter((r) => r.descLen === 0)
const shortDesc = rows.filter((r) => r.descLen > 0 && r.descLen < 60)
const noFabric = rows.filter((r) => r.fabric === 'no')
const noBrand = rows.filter((r) => r.brand === 'no')
const noSizes = rows.filter((r) => r.sizesTotal === 0)
const noStock = rows.filter((r) => r.sizesInStock === 0)
const noArabic = rows.filter((r) => r.descArLen === 0)

console.log(`PRODUCTS ${rows.length} (listed on the shop)`)
console.log(`no description ${noDesc.length}: ${noDesc.map((r) => r.slug).join(', ') || 'none'}`)
console.log(`short description (<60 characters) ${shortDesc.length}: ${shortDesc.map((r) => r.slug).join(', ') || 'none'}`)
console.log(`no Arabic description ${noArabic.length}`)
console.log(`no material ${noFabric.length} of ${rows.length}`)
console.log(`no brand tag ${noBrand.length} of ${rows.length}`)
console.log(`no size in stock ${noStock.length}: ${noStock.map((r) => r.slug).join(', ') || 'none'}`)
console.log(`no sizes listed at all ${noSizes.length}`)
console.log(`brands: ${Array.isArray(brands) ? brands.length : (brands.brands ?? []).length}`)
const c = content && typeof content === 'object' ? content : {}
const keys = Object.keys(c)
console.log(`content keys: ${keys.slice(0, 30).join(', ')}`)
for (const k of ['contact', 'returns_policy', 'delivery', 'social']) {
  const v = c[k]
  console.log(`content.${k}: ${v === undefined ? 'absent' : (JSON.stringify(v).slice(0, 160))}`)
}
console.log('AUDIT_DONE')
