#!/usr/bin/env python3
"""The two Alexandria files declare how tall their letters are. Upstream they say .968 above the
line and .251 below it, while a final ي reaches .566 below.

    python3 design/font_files.py            # correct both files, and unpack them for the desktop app
    python3 design/font_files.py --check    # exit 1 if a letter reaches past what its file declares,
                                            # or the app's copy is not the site's

Text on a page has room round it and hides nothing. A field does not: Chrome drops the line
height of an input that has a fixed height, gives its text the declared height and cuts off the
rest, so every Arabic name typed on the site lost its dots («العلي» read «العلى»).

Both ends grow together, so the middle of a line stays where it was: these two values round to
the same pixel as upstream's at 13, 14, 16, 20 and 24. The site's files are fetched already cut
to the letters it uses; run this after replacing one. The licence allows it: the font reserves
no name.
"""
import io
import pathlib
import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = ROOT / "almuhallab" / "fonts"
APP = ROOT / "nokhatha_app" / "fonts"    # Flutter reads .ttf, the same tables without the packing
UP, DOWN = 1.274, .566                   # of an em


def main():
    bad, old = [], []
    for file in sorted(FONTS.glob("alexandria-*.woff2")):
        font = TTFont(file, recalcTimestamp=False)
        em, line, os2 = font["head"].unitsPerEm, font["hhea"], font["OS/2"]
        if "--check" not in sys.argv:
            up, down = round(UP * em), round(DOWN * em)
            line.ascent = os2.sTypoAscender = os2.usWinAscent = up
            line.descent = os2.sTypoDescender = -down
            os2.usWinDescent = down
            line.lineGap = os2.sTypoLineGap = 0
            font.save(file)
        glyphs = font.getGlyphSet()
        for name in font.getGlyphOrder():
            pen = BoundsPen(glyphs)
            glyphs[name].draw(pen)
            if pen.bounds and not (line.descent <= pen.bounds[1] and pen.bounds[3] <= line.ascent):
                bad.append(f"{file.name} {name} {pen.bounds[1] / em:.2f}…{pen.bounds[3] / em:.2f}")
        font.flavor, plain = None, io.BytesIO()
        font.save(plain)
        copy = APP / f"{file.stem}.ttf"
        if "--check" not in sys.argv:
            copy.write_bytes(plain.getvalue())
        elif not copy.is_file() or copy.read_bytes() != plain.getvalue():
            old.append(copy.name)
    print(f"{len(bad)} letters reach past the height their file declares: {', '.join(bad[:4])}" if bad
          else "every letter fits the height its file declares")
    if old:
        print(f"the desktop app's copy is not the site's: {', '.join(old)}")
    return bool(bad or old)


if __name__ == "__main__":
    sys.exit(main())
