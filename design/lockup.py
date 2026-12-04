#!/usr/bin/env python3
"""Build the wide lockup: the astrolabe beside the name المهلب in Cairo.

    python3 design/lockup.py          # writes almuhallab/logo.svg

The mark is lifted from #i-mark in almuhallab/index.html, so the lockup cannot
drift from the page. The name is shaped with HarfBuzz (Arabic joining needs
it) and outlined from the bundled Cairo Bold, so the file has no font
dependency: printers and Illustrator read the same letters the page shows.

Layout, in the mark's own units (the mark is 48 × 52): the mark sits at the
start of the line (right, in Arabic) and the name runs to its left, with the
name's ink centred on the mark's visual centre.
"""
import io
import re
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "almuhallab" / "index.html"
FONT = ROOT / "almuhallab" / "fonts" / "cairo-800.woff2"
OUT = ROOT / "almuhallab" / "logo.svg"
NAME = "المهلب"

MARK_W, MARK_H = 48, 52
MARK_CENTRE_Y = 24.0     # the mark's visual centre: its ink runs from ~0.5 to ~47.6
GAP = 12.0               # space between the name and the mark
NAME_INK_H = 26.0        # the name's ink height, in mark units


def mark_body() -> str:
    html = PAGE.read_text(encoding="utf-8")
    m = re.search(r'<symbol id="i-mark" viewBox="0 0 48 52">(.*?)</symbol>', html, re.S)
    if not m:
        raise SystemExit("#i-mark not found in almuhallab/index.html")
    return m.group(1).strip()


def ttf_from_woff2(path: Path) -> bytes:
    font = TTFont(str(path))
    font.flavor = None
    buf = io.BytesIO()
    font.save(buf)
    return buf.getvalue()


def shaped_name(ttf: bytes):
    """Return (glyph draw-list, ink bounds) for NAME, in font units, left to right."""
    face = hb.Face(hb.Blob(ttf))
    font = hb.Font(face)
    buf = hb.Buffer()
    buf.add_str(NAME)
    buf.guess_segment_properties()
    hb.shape(font, buf, {"kern": True, "liga": True})
    tt = TTFont(io.BytesIO(ttf))
    glyphs = tt.getGlyphSet()
    order = tt.getGlyphOrder()
    items, x = [], 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        items.append((order[info.codepoint], x + pos.x_offset, pos.y_offset))
        x += pos.x_advance
    return glyphs, items, x, face.upem


def name_path(ttf: bytes):
    glyphs, items, advance, upem = shaped_name(ttf)
    # first pass: ink bounds in font units, y up
    bp = BoundsPen(glyphs)
    for name, gx, gy in items:
        glyphs[name].draw(TransformPen(bp, (1, 0, 0, 1, gx, gy)))
    xmin, ymin, xmax, ymax = bp.bounds
    ink_h = ymax - ymin
    scale = NAME_INK_H / ink_h
    # second pass: write SVG path data, flipped (SVG y runs down), scaled, ink centred on MARK_CENTRE_Y
    spen = SVGPathPen(glyphs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    ink_mid = (ymin + ymax) / 2
    for name, gx, gy in items:
        # font point (fx, fy) of this glyph lands at x = (gx + fx - xmin) * scale,
        # y = MARK_CENTRE_Y - (gy + fy - ink_mid) * scale, so the matrix is:
        t = (scale, 0, 0, -scale, (gx - xmin) * scale, MARK_CENTRE_Y - (gy - ink_mid) * scale)
        glyphs[name].draw(TransformPen(spen, t))
    width = (xmax - xmin) * scale
    return spen.getCommands(), width


def build() -> str:
    ttf = ttf_from_woff2(FONT)
    d, text_w = name_path(ttf)
    mark_x = text_w + GAP
    total_w = mark_x + MARK_W
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total_w:.2f} {MARK_H}" role="img" aria-label="المهلب">
  <!-- The wide lockup: the astrolabe beside the name المهلب. Built by design/lockup.py
       from #i-mark (the mark) and the bundled Cairo Bold (the name, outlined so the
       file needs no font). Colour follows currentColor: brown on white, white on brown. -->
  <title>المهلب</title>
  <path fill="currentColor" d="{d}"/>
  <g transform="translate({mark_x:.2f} 0)" fill="none" stroke="currentColor" stroke-linecap="round">
    {mark_body()}
  </g>
</svg>
'''
    return svg


def main() -> int:
    svg = build()
    OUT.write_text(svg, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({len(svg)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
