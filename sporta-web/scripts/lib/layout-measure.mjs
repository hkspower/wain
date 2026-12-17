// The in-page measurement shared by the phone scans (scripts/storefront-mobile-scan.mjs and scripts/admin-screens-scan.mjs).
// Run it with page.evaluate(measure): it reads the page and changes nothing. It must not refer to anything from Node.
//
//   sideways     the page is wider than the screen: the leaf-most element past the right edge, outside any scroller and not fixed
//   small        a control (link, button, field, tab, switch) under 44 x 44 px; footer links under 24 x 24 (WCAG 2.5.8). A link inside
//                running text is not counted (it is measured by its line). A checkbox or radio counts through its <label>.
//   smallText    visible text under 12 px (its own text nodes only; a 1 px screen-reader box is not text on screen)
//   cut          visible text cut off by its own box: overflow hidden with no ellipsis and no line clamp

export function measure() {
  const doc = document.documentElement
  const vw = doc.clientWidth
  const shown = (e) => {
    const cs = getComputedStyle(e)
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
    const r = e.getBoundingClientRect()
    return r.width > 1.5 && r.height > 1.5
  }
  const hidden = (e) => !!e.closest('[aria-hidden="true"], [inert], [hidden]')
  const inScroller = (e) => {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX
      if (o === 'auto' || o === 'scroll') return true
    }
    return false
  }
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 48)
  const label = (e) => {
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : ''
    const name = e.getAttribute('aria-label') || e.getAttribute('alt') || e.getAttribute('title') || e.textContent || e.getAttribute('placeholder') || e.getAttribute('name') || ''
    return e.tagName.toLowerCase() + (cls ? '.' + cls : '') + ' "' + clean(name) + '"'
  }
  const out = { vw, sideways: Math.max(0, doc.scrollWidth - doc.clientWidth), past: [], small: [], smallText: [], cut: [], zoom: [] }

  if (out.sideways > 0) {
    for (const e of document.body.querySelectorAll('*')) {
      if (!shown(e) || hidden(e) || inScroller(e)) continue
      const r = e.getBoundingClientRect()
      if (r.right <= vw + 0.5 || getComputedStyle(e).position === 'fixed') continue
      let inner = false
      for (const c of e.children) if (shown(c) && c.getBoundingClientRect().right > vw + 0.5) { inner = true; break }
      if (inner) continue
      out.past.push(label(e) + ' right ' + Math.round(r.right))
      if (out.past.length >= 5) break
    }
  }

  const controls = 'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], summary'
  for (const e of document.body.querySelectorAll(controls)) {
    if (!shown(e) || hidden(e)) continue
    if (e.tagName === 'A' && getComputedStyle(e).display === 'inline') continue
    let box = e
    if (e.matches('input[type="checkbox"], input[type="radio"]')) {
      const lab = e.closest('label') || (e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]'))
      if (lab && shown(lab)) box = lab
    }
    const r = box.getBoundingClientRect()
    if (r.right <= 0 || r.left >= vw) continue
    const min = e.closest('footer') ? 24 : 44
    if (r.width < min - 0.5 || r.height < min - 0.5) {
      out.small.push(label(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + (min === 24 ? ' (footer, 24)' : ''))
    }
  }

  for (const e of document.body.querySelectorAll('body *')) {
    if (!shown(e) || hidden(e)) continue
    let own = ''
    for (const n of e.childNodes) if (n.nodeType === 3) own += n.nodeValue
    if (!own.trim()) continue
    const r = e.getBoundingClientRect()
    if (r.right <= 0 || r.left >= vw) continue
    const fs = parseFloat(getComputedStyle(e).fontSize)
    if (fs < 11.99) out.smallText.push(label(e) + ' ' + fs.toFixed(1) + 'px')
  }

  for (const e of document.body.querySelectorAll('button, a, label, h1, h2, h3, h4, p, span, li, dt, dd, div')) {
    if (!shown(e) || hidden(e)) continue
    let own = ''
    for (const n of e.childNodes) if (n.nodeType === 3) own += n.nodeValue
    if (!own.trim()) continue
    const cs = getComputedStyle(e)
    const clamp = (cs.webkitLineClamp && cs.webkitLineClamp !== 'none') || cs.display === '-webkit-box'
    if (clamp || (cs.textOverflow && cs.textOverflow !== 'clip')) continue
    const cutX = cs.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1
    const cutY = cs.overflowY !== 'visible' && e.scrollHeight > e.clientHeight + 1
    if (cutX || cutY) out.cut.push(label(e) + (cutX ? ' cut across' : ' cut down'))
    if (out.cut.length >= 8) break
  }
  return out
}
