import { useCallback, useState } from 'react'

// A maker's logo on the shop's dark ground (PRODUCT PAGE 1224).
//
// The owner uploads whatever file the maker supplies, and most are dark ink on a transparent ground: the AHED and Vanquish
// logos drew as near-black on the charcoal box and the maker could not be seen on most product pages. So the picture is
// read once, when it has loaded (it comes from this site, so the browser allows it):
//   - almost all of its ink is dark      -> drawn in white, like the Sporta mark beside it;
//   - part of it is dark (a colour logo) -> its own colours are kept, on a light chip;
//   - anything else                      -> as it is.
// It stays invisible until it has been read, so a dark mark never flashes first. A browser that cannot read it shows it as is.
const DARK = 0.12 // relative luminance: under this, ink on the charcoal box is below about 2.5:1

function toneOf(img) {
  try {
    const w = 48
    const h = Math.max(1, Math.round((w * img.naturalHeight) / (img.naturalWidth || w)))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0, w, h)
    const { data } = ctx.getImageData(0, 0, w, h)
    let ink = 0
    let dark = 0
    const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255
      if (a < 0.2) continue
      ink += a
      if (0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2]) < DARK) dark += a
    }
    // A picture with no transparent ground is a finished tile of its own: a filter would turn it into a white block.
    if (!ink || ink > w * h * 0.97) return 'asis'
    const share = dark / ink
    return share > 0.85 ? 'white' : share > 0.25 ? 'chip' : 'asis'
  } catch {
    return 'asis'
  }
}

export default function BrandMark({ className = '', ...img }) {
  const [tone, setTone] = useState(null)
  const read = useCallback((e) => setTone(toneOf(e.currentTarget)), [])
  return (
    <img
      {...img}
      onLoad={read}
      onError={() => setTone('asis')}
      data-tone={tone || undefined}
      className={`brand-mark ${className}`}
    />
  )
}
