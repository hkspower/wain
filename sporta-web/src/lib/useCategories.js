import { useEffect, useState } from 'react'
import { CATEGORIES } from './products'
import { phpCategories } from './backend'

// THE SHOP'S CATEGORIES, from the owner's list in the backend.
//
// The bundled four (CATEGORIES in products.js) are the FIRST PAINT and the answer when the backend cannot be read, exactly as
// the product list is (see useCatalogue.js): the category bar draws at once and is replaced when the owner's list lands.
// "All" is the shop's own entry and is always first; a hidden category is left out. Names and order are the owner's.
export function fromApiCategories(rows) {
  const all = CATEGORIES[0]
  const mine = rows
    .filter((r) => r && !r.hidden && typeof r.slug === 'string' && r.slug)
    .map((r) => ({ id: r.slug, name: { en: r.name_en, ar: r.name_ar } }))
  return [all, ...mine]
}

export function useCategories() {
  const [categories, setCategories] = useState(CATEGORIES)
  useEffect(() => {
    let alive = true
    phpCategories()
      .then((rows) => { if (alive && rows?.length) setCategories(fromApiCategories(rows)) })
      .catch(() => {})
    return () => { alive = false }
  }, [])
  return categories
}
