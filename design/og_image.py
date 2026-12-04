#!/usr/bin/env python3
"""Draw the social share card — almuhallab/og.png, 1200x630.

Every link to the site that lands in WhatsApp, Instagram, LinkedIn or a search
result's rich preview shows this image. Without it a share is a naked URL, and
واتساب is the company's main channel — so this is not decoration.

It is drawn from the wide lockup in almuhallab/logo.svg (the astrolabe beside
the name, built by design/lockup.py) and the page's own tokens, so it cannot
drift from the identity: re-run after any change to the mark and the card follows.
"""
import pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "almuhallab"
OUT = SITE / "og.png"
CHROMES = ("/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome")
CHROME = next((c for c in CHROMES if pathlib.Path(c).exists()), CHROMES[0])

BROWN = "#6f3f1c"


def wide_mark() -> str:
    """The wide lockup: the astrolabe and the name, lifted from almuhallab/logo.svg."""
    src = (SITE / "logo.svg").read_text(encoding="utf-8")
    m = re.search(r'<svg[^>]*viewBox="([^"]+)"[^>]*>(.*)</svg>', src, re.S)
    if not m:
        sys.exit("almuhallab/logo.svg has no viewBox — run design/lockup.py first")
    return f'<svg viewBox="{m.group(1)}" style="width:560px;height:auto;color:#fff">{m.group(2)}</svg>'


def build() -> str:
    font = (SITE / "fonts" / "cairo-800.woff2").resolve().as_uri()
    font7 = (SITE / "fonts" / "cairo-700.woff2").resolve().as_uri()
    return f"""<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>
      @font-face {{ font-family:"Cairo"; font-weight:800; src:url("{font}") format("woff2"); }}
      @font-face {{ font-family:"Cairo"; font-weight:700; src:url("{font7}") format("woff2"); }}
      * {{ margin:0; box-sizing:border-box; }}
      body {{ width:1200px; height:630px; background:{BROWN}; color:#fff;
             font-family:"Cairo",system-ui,sans-serif;
             display:flex; flex-direction:column; align-items:center;
             justify-content:center; gap:26px; }}
      .en {{ font-size:34px; font-weight:700; letter-spacing:.14em;
            direction:ltr; unicode-bidi:isolate; }}
      .sub {{ font-size:27px; font-weight:700; color:rgba(255,255,255,.84); }}
      .rule {{ width:132px; height:3px; background:rgba(255,255,255,.42); border-radius:2px; }}
    </style></head><body>
      {wide_mark()}
      <div class="en">Almuhallab&nbsp;Code</div>
      <div class="rule"></div>
      <div class="sub">شركة برمجة وأنظمة في الكويت</div>
    </body></html>"""


def main() -> None:
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME)
        pg = b.new_page(viewport={"width": 1200, "height": 630})
        pg.set_content(build())
        pg.wait_for_timeout(600)
        pg.screenshot(path=str(OUT))
        b.close()
    kb = OUT.stat().st_size / 1024
    print(f"{OUT.relative_to(ROOT)} — 1200x630, {kb:.0f} KB")


if __name__ == "__main__":
    main()
