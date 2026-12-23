// A product's photograph, small, beside its name in the back-office lists (ADMIN UX 1223).
//
// A row is recognised by its picture before its name is read, and a product WITHOUT a photograph is worth seeing too:
// the shop hides such a product (product-listable.php), so the empty plate here is the first sign of why one is missing.
//
// WHERE THE ADDRESS COMES FROM. Most products carry no `image` in their own row: the shop finds the file named after the
// web name, and only the server knows which files exist. The public product list already answers that for every product
// the shop shows (api.php?r=products fills `image` in), so it is read ONCE per page and kept, and a row that names no
// picture of its own takes the shop's. A product the shop does not list gets the plate, never a guessed address (a guess
// is a 404 in the owner's console for every hidden product).
//
// The bundled gradient squares of lib/products.js are never used here: in a list they read as broken photographs.
import { useEffect, useState } from 'react'
import { phpProducts } from '../lib/backend'
import { productImages } from '../lib/products'
import { copySrcSet, copyStemOf, usePhotoCopies } from '../lib/photoCopies'
import { IcShirt } from './ui'

const EMPTY = new Map()
const real = (row) => productImages(row).find((s) => !s.startsWith('data:')) ?? null

let once = null
function readShopPhotos() {
  if (!once) {
    once = phpProducts()
      .then((rows) => new Map((Array.isArray(rows) ? rows : []).map((p) => [p.slug, real(p)]).filter(([, src]) => src)))
      // A failed read is forgotten, so the next screen asks again; this one shows plates.
      .catch(() => { once = null; return EMPTY })
  }
  return once
}

// Map<web name, address>: empty until the shop's list has answered.
export function useShopPhotos() {
  const [map, setMap] = useState(EMPTY)
  useEffect(() => {
    let live = true
    readShopPhotos().then((m) => { if (live) setMap(m) })
    return () => { live = false }
  }, [])
  return map
}

// `row` is any object with a slug and, perhaps, image / images. The picture is decoration (the name stands beside it),
// so it has no alternative text. The small copy made for the shop's cards is used where the server lists one: a 44px
// tile was downloading the 128-390 kB original.
export function Thumb({ row, photos }) {
  const ready = usePhotoCopies()
  const [broken, setBroken] = useState(null)
  const src = real(row) ?? photos?.get(row?.slug) ?? null
  // Until the list of small copies has answered (or failed, at most 3 s) nothing is requested: asking for the original
  // first and the copy a moment later is the photograph downloaded twice.
  if (!src || !ready || broken === src) return <span className="ax-thumb ax-thumb--none" data-photo={src ? 'wait' : 'none'} aria-hidden="true"><IcShirt size={18} /></span>
  const srcSet = copySrcSet(copyStemOf(src))
  return (
    <img
      className="ax-thumb" src={src} srcSet={srcSet} sizes={srcSet ? '44px' : undefined} alt="" width="44" height="44"
      loading="lazy" decoding="async" onError={() => setBroken(src)}
    />
  )
}
