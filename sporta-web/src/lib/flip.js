// FLIP for a grid (First, Last, Invert, Play): when a deliberate change moves the cards (a layout switch, a new sort order), each
// card glides from where it WAS to where it IS, instead of jumping. Used by the shop grid; it needs no browser API beyond
// Element.animate, so it runs everywhere, and it does nothing at all when the visitor asks for reduced motion.
//
// How it is used: the handler of the change calls readPositions(grid) BEFORE it changes state (First); the component's layout
// effect, which runs after React has written the new DOM and before the browser paints (Last), calls playFlip(grid, before).
// Only a change the visitor made on purpose is animated: a window resize or a re-render that nobody asked for moves cards too,
// and animating those would make the page swim.
//
// Positions are offsetLeft / offsetTop (relative to the grid, which must be positioned), not getBoundingClientRect: they do not
// change when the page scrolls between the two readings, and they are physical (left / top), so the same maths holds in a
// right-to-left page.

export const DURATION_MS = 320
const EASING = 'cubic-bezier(.2,.8,.2,1)'

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// { slug -> {x, y} } for every card in the grid. A child with no data-slug (an empty placeholder box) is not a card.
export function readPositions(grid) {
  const map = new Map()
  if (!grid) return map
  for (const el of grid.children) {
    const key = el.dataset && el.dataset.slug
    if (key) map.set(key, { x: el.offsetLeft, y: el.offsetTop })
  }
  return map
}

// Plays the glide for every card that moved, and a short rise-and-fade for a card that was not there before. Returns how many
// animations it started (0 when there was nothing to move, no "before" reading, or reduced motion).
export function playFlip(grid, before) {
  if (!grid || !before || before.size === 0 || prefersReducedMotion()) return 0
  let started = 0
  for (const el of grid.children) {
    const key = el.dataset && el.dataset.slug
    if (!key || typeof el.animate !== 'function') continue
    const from = before.get(key)
    if (!from) {
      el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: DURATION_MS, easing: EASING, fill: 'backwards' })
      started++
      continue
    }
    const dx = from.x - el.offsetLeft
    const dy = from.y - el.offsetTop
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: DURATION_MS, easing: EASING })
    started++
  }
  return started
}
