// The shop that the fresh questions are asked of: the asker's live-shaped shop (32 branded pieces) with the settings of the
// live shop as read on 2026-12-22 (cash only, 1 KWD delivery, free from 20 KWD, every governorate open, 2-day returns,
// only Instagram saved in Site content), and eight orders in known states. Everything is TEMPORARY tables in one connection.
const copy = (table) => [`create temporary table copy_${table} like ${table}`, `insert into copy_${table} select * from ${table}`, `create temporary table ${table} like copy_${table}`, `insert into ${table} select * from copy_${table}`]
const order = (track, phone, pay, method, ful, ageH, deliveredH, amount = '9.000') =>
  `insert into orders (track_id, amount, subtotal, delivery_fee, payment_status, payment_method, fulfilment_status, customer_name, customer_phone, customer_governorate, customer_area, customer_lang, created_at, fulfilled_at) values ('${track}', ${amount}, ${(Number(amount) - 1).toFixed(3)}, 1.000, '${pay}', '${method}', '${ful}', 'Test Shopper', '${phone}', 'hawalli', 'Salmiya', 'ar', now() - interval ${ageH} hour, ${deliveredH === null ? 'null' : `now() - interval ${deliveredH} hour`})`
export const ORDERS = {
  received:  ['SPKW7A2B3C41', '96555511223', 'pending',  'cod',  'unfulfilled', 2, null],
  delivered: ['SPKW5D6E7F82', '96566600112', 'paid',     'cod',  'delivered',   30, 20],
  old:       ['SPKW9G0H1J23', '96599912345', 'paid',     'cod',  'delivered',   260, 240],
  shipped:   ['SPKW3K4L5M64', '96550012345', 'pending',  'cod',  'shipped',     20, null],
  cancelled: ['SPKW7N8P9Q05', '96551234567', 'pending',  'cod',  'cancelled',   72, null],
  late:      ['SPKW2R3S4T56', '96567770001', 'pending',  'cod',  'unfulfilled', 120, null],
  unpaid:    ['SPKW6U7V8W97', '96598765432', 'pending',  'knet', 'unfulfilled', 1, null],
  refunded:  ['SPKW0X1Y2Z38', '96594440099', 'refunded', 'knet', 'cancelled',   96, null],
}
export const SHOP_SQL = [
  "delete from settings where name in ('categories','checkout','shipping','site_content','returns_policy','loyalty')",
  `insert into settings (name, value) values ('checkout', '{"delivery_fee_fils":1000,"knet":false,"tpay":false,"cod":true,"default_method":"cod","notice_en":"","notice_ar":""}')`,
  `insert into settings (name, value) values ('shipping', '{"v":1,"free_over_fils":20000,"zones":{}}')`,
  `insert into settings (name, value) values ('site_content', '{"v":1,"overrides":[],"contact":{"instagram":"https://www.instagram.com/sporta.sportwear"}}')`,
  // Sizes like the live shop's for the five pieces the rig keeps no size rows for; one size of each of three pieces is sold out.
  ...[['sgomma-t-shirt-navy', { S: 5, M: 8, L: 6, XL: 0, '2XL': 3 }], ['tekno-shorts-black', { M: 4, L: 4, XL: 2 }], ['vanquish-tank-navy', { S: 2, M: 0, L: 5, XL: 3 }],
      ['cagliari-calcio-sweatshirt-navy', { M: 3, L: 3, XL: 1, '2XL': 1 }], ['denver-nuggets-cap-navy', { ONE: 6 }], ['sculpt-leggings-black', { S: 4, M: 0, XL: 2 }], ['define-jacket-onyx-black', { S: 3, XL: 2 }]]
    .flatMap(([slug, sizes]) => Object.entries(sizes).map(([size, stock]) => `insert into product_variants (sku, slug, size, stock) values ('Q-${slug.slice(0, 18)}-${size}', '${slug}', '${size}', ${stock})`)),
  ...copy('orders'), ...copy('order_items'),
  ...Object.values(ORDERS).map((o) => order(...o)),
  // The delivered order holds two pieces, so a return or an exchange has something to name.
  `insert into order_items (order_id, product_id, name_en, name_ar, qty, unit_price, size, fit) select o.id, p.id, p.name_en, p.name_ar, 1, p.price, 'M', 'normal' from orders o join products p on p.slug in ('sgomma-t-shirt-navy','sculpt-leggings-black') where o.track_id in ('SPKW5D6E7F82','SPKW9G0H1J23')`,
]
