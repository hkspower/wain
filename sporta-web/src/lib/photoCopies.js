// THE SMALL COPIES OF A PRODUCT PHOTOGRAPH (owner, 2026-12-22: "check products images grids").
//
// make-image-variants.mjs writes <stem>-320.webp, <stem>-640.webp (and -800 for some) beside each original, and lists them in
// /images/products/responsive/variants.txt, one line per photograph: "<stem> 320,640[,800]". A grid card read the ORIGINAL before:
// on the live shop that is 128-390 kB (234 kB on average) for a slot of 150-300 px. The copy for that slot is 6-60 kB.
//
// The list is read once per page session, with a timeout: a missing or slow list means the cards show the original, as before.
import { useEffect, useState } from 'react'

const DIR = '/images/products/'
const LIST_TIMEOUT_MS = 3000

// Map<stem, widths[]>; null until the list has been read (or has failed).
let table = null
let loading = null

// Each line: "<stem> <w>[,<w>...]". Lines that do not match the shape are skipped, not guessed at.
export function parseCopyList(text) {
  const map = new Map()
  for (const line of String(text ?? '').split('\n')) {
    if (!line || line.startsWith('#')) continue
    const [stem, list] = line.trim().split(/\s+/)
    if (!stem || !list || !/^[A-Za-z0-9._-]{1,120}$/.test(stem)) continue
    const widths = list.split(',').map(Number).filter((w) => Number.isInteger(w) && w > 0 && w <= 4000)
    if (widths.length) map.set(stem, [...new Set(widths)].sort((a, b) => a - b))
  }
  return map
}

export function loadPhotoCopies() {
  if (!loading) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null
    const timer = setTimeout(() => ctl?.abort(), LIST_TIMEOUT_MS)
    loading = fetch(DIR + 'responsive/variants.txt', ctl ? { signal: ctl.signal } : undefined)
      .then((r) => (r.ok ? r.text() : ''))
      .then((t) => { table = parseCopyList(t) })
      .catch(() => { table = new Map() })
      .finally(() => clearTimeout(timer))
  }
  return loading
}

export const copyListReady = () => table !== null

// The stem of a photograph in the shop's own folder that has copies: "/images/products/cloudsoft-jacket.jpg" -> "cloudsoft-jacket".
export function copyStemOf(src) {
  if (!table || typeof src !== 'string' || !src.startsWith(DIR)) return null
  const file = src.split(/[?#]/)[0].slice(DIR.length)
  if (file.includes('/')) return null
  const stem = file.replace(/\.(jpe?g|png|webp)$/i, '')
  return table.has(stem) ? stem : null
}

export function copySrcSet(stem) {
  const widths = stem && table ? table.get(stem) : null
  if (!widths) return undefined
  return widths.map((w) => `${DIR}responsive/${stem}-${w}.webp ${w}w`).join(', ')
}

// The width a card is drawn at, as a share of the screen: two columns on a phone, six on the widest screens (ProductGrid.jsx).
export const CARD_SIZES = '(min-width: 112.5rem) 16vw, (min-width: 96rem) 18vw, (min-width: 64rem) 22vw, (min-width: 48rem) 30vw, 48vw'

// True once the list has been read, so a card can choose its picture without a second request for the original.
export function usePhotoCopies() {
  const [ready, setReady] = useState(copyListReady())
  useEffect(() => {
    if (ready) return undefined
    let live = true
    loadPhotoCopies().then(() => { if (live) setReady(true) })
    return () => { live = false }
  }, [ready])
  return ready
}
