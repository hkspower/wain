#!/usr/bin/env python3
"""Advertising creatives for المهلب كود — square posts and full-screen stories.

    python3 design/ads.py

Writes design/ads/<name>-post.png (1080×1080) and <name>-story.png (1080×1920),
their HTML sources beside them, and contact-sheet.png.

WHAT THIS IS NOT. design/instagram/ holds highlight covers — the little circles
under the profile that a visitor taps to navigate. They are signage. Nothing in
this repository was an advertisement until now: something a stranger scrolling
past has to be stopped by, told one thing, and given a way to answer.

TWO SIZES BECAUSE META TAKES TWO. 1080×1080 for the feed, 1080×1920 for stories
and reels. A square stretched to a story is letterboxed with grey; a story
cropped to a square loses its ends. They are laid out separately here, from the
same content, rather than one being resized into the other.

BUILT FROM THE SITE, NOT BESIDE IT. The logo is the site's own outlines of the
owner's picture, the colours are read out of the company page, the icons are
design/icons.py and the type is Alexandria. An advertisement drawn by hand drifts
from the product the first time either changes. Re-run this and the ads follow.

WHITE, BLACK AND AMBER, the way round the site has them: the logo on a black bar,
the words on white, and a black foot with the one amber button.

EVERY CLAIM IS ONE THE COMPANY CAN MAKE. النوخذة is free, it runs offline, the
records stay on the device, the XBRL file is filed through the Ministry of
Commerce portal, and there are seven services. No invented customers, no
invented figures, no "number one in Kuwait".
"""

import re
import sys
from pathlib import Path

from icons import symbol

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "almuhallab"
OUT = ROOT / "design" / "ads"

PAGE = (SITE / "index.html").read_text(encoding="utf-8")


def token(name: str) -> str:
    """A colour as the company page declares it, so an ad cannot keep an old one."""
    return re.search(r"--%s:\s*(#[0-9a-f]{6})" % name, PAGE).group(1)


BLACK, AMBER, TEXT, MUTED = map(token, ("black", "amber", "text", "muted"))
ARABIC, LATIN = re.findall(r"unicode-range:\s*([^;]+);", PAGE)[:2]

POST = (1080, 1080)
STORY = (1080, 1920)


def shape(name: str) -> str:
    """The drawing itself, out of the site's own family (design/icons.py)."""
    return re.search(r"<symbol[^>]*>(.*)</symbol>", symbol(name), re.S).group(1)


# ── the advertisements themselves ─────────────────────────────────────────
# (name, kicker, headline, lines, proof, symbol)
ADS = [
    ("nokhatha", "من المهلب كود", "نظامك المحاسبي كامل.<br><b>مجاناً.</b>",
     ["المحفظة والقيمة السوقية",
      "الميزانية السنوية وملف XBRL",
      "الطلبات من الطلب حتى التسليم"],
     "يعمل بلا إنترنت · سجلاتك لا تغادر جهازك", "anchor"),

    ("xbrl", "الميزانية السنوية", "ملف <b>XBRL</b> جاهز للبوابة.",
     ["الإجماليات تُحسب من سطورها",
      "تدقيق يريك ما يمنع الإيداع",
      "قبل أن تودعه لا بعده"],
     "الإيداع عبر بوابة وزارة التجارة", "report"),

    ("company", "شركة برمجة وأنظمة", "نبني الأنظمة التي<br><b>تُشغّل</b> عملك.",
     ["مواقع · تطبيقات · برمجيات مخصّصة",
      "ذكاء اصطناعي · UI/UX",
      "حلول سحابية · تطوير ألعاب"],
     "سبع خدمات تحت سقف واحد", "blocks"),
]

WHATSAPP = "+965 6589 4110"
SITE_URL = "www.almuhallab-code.com"


def page(w, h, kicker, headline, lines, proof, mark, story):
    """One creative. Sizes are absolute px against a fixed canvas, so the
    layout cannot reflow differently on another machine."""
    # Relative, never an absolute path of the machine that ran this: the committed
    # .html files must open from any checkout.
    site = "../../almuhallab"
    # A story is read at arm's length on a phone and a post inside a feed, so
    # the story is not the post scaled up: it is set larger and breathes more.
    head = 96 if story else 72
    lead = 42 if story else 32
    bar = 300 if story else 176
    pad = 88 if story else 72
    gap = 44 if story else 26
    disc = 176 if story else 104
    # the logo is 36 scan lines tall; only at these widths does each fall on whole pixels
    logo = 640 if story else 384

    items = "".join(f"<li>{t}</li>" for t in lines)

    return f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>
  @font-face {{ font-family:"Alexandria"; src:url("{site}/fonts/alexandria-arabic.woff2") format("woff2"); font-weight:400 800; font-display:block; unicode-range:{ARABIC}; }}
  @font-face {{ font-family:"Alexandria"; src:url("{site}/fonts/alexandria-latin.woff2") format("woff2"); font-weight:400 800; font-display:block; unicode-range:{LATIN}; }}
  * {{ box-sizing:border-box; margin:0; padding:0; }}
  html,body {{ width:{w}px; height:{h}px; overflow:hidden; }}
  body {{ font-family:"Alexandria",sans-serif; background:#fff; color:{TEXT}; line-height:1.6;
          display:flex; flex-direction:column; }}
  svg {{ fill:none; stroke:currentColor; stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; flex:none; }}

  .top {{ height:{bar}px; background:{BLACK}; flex:none; display:flex; align-items:center; padding:0 {pad}px; }}
  .top img {{ width:{logo}px; display:block; }}

  .body {{ flex:1; padding:0 {pad}px; display:flex; flex-direction:column; justify-content:center; gap:{gap}px; }}
  .what {{ display:flex; align-items:center; gap:{gap - 6}px; font-weight:600; font-size:{lead}px; }}
  .disc {{ width:{disc}px; height:{disc}px; border-radius:50%; background:{BLACK}; color:{AMBER}; display:grid; place-items:center; flex:none; }}
  .disc svg {{ width:{disc // 2}px; height:{disc // 2}px; }}
  h1 {{ font-size:{head}px; font-weight:800; line-height:1.4; }}
  /* amber is a fill with black on it: as a word on white it is 1.9:1 */
  h1 b {{ font-weight:800; background:{AMBER}; color:{BLACK}; border-radius:20px; padding:.2em .22em .04em;
           display:inline-block; line-height:1.4; margin-top:.3em; }}  /* clear of the tails of the line above */
  ul {{ list-style:none; display:grid; gap:{gap // 3}px; }}
  li {{ font-size:{lead}px; font-weight:500; }}
  .proof {{ font-size:{lead - 6}px; color:{MUTED}; }}

  .cta {{ height:{bar}px; background:{BLACK}; color:#fff; flex:none; display:flex; align-items:center;
          justify-content:space-between; padding:0 {pad}px; border-radius:64px 64px 0 0; }}
  .wa {{ display:flex; align-items:center; gap:16px; background:{AMBER}; color:{BLACK}; border-radius:999px;
         padding:0 {38 if story else 34}px; height:{116 if story else 92}px; font-weight:700; font-size:{lead}px; white-space:nowrap; }}
  .wa svg {{ width:{lead + 12}px; height:{lead + 12}px; }}
  .site {{ font-size:{27 if story else 26}px; }}
  .ltr {{ direction:ltr; unicode-bidi:isolate; }}
</style></head><body>
  <div class="top"><img src="{site}/almuhallab-code.svg" alt="المهلب كود"></div>
  <div class="body">
    <div class="what"><span class="disc"><svg viewBox="0 0 24 24">{shape(mark)}</svg></span>{kicker}</div>
    <h1>{headline}</h1>
    <ul>{items}</ul>
    <div class="proof">{proof}</div>
  </div>
  <div class="cta">
    <div class="wa"><svg viewBox="0 0 24 24">{shape("whatsapp")}</svg><span class="ltr">{WHATSAPP}</span></div>
    <div class="site ltr">{SITE_URL}</div>
  </div>
</body></html>"""


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    written = []
    for name, kicker, headline, lines, proof, sid in ADS:
        for kind, (w, h) in (("post", POST), ("story", STORY)):
            src = page(w, h, kicker, headline, lines, proof, sid, kind == "story")
            f = OUT / f"{name}-{kind}.html"
            f.write_text(src, encoding="utf-8")
            written.append((f"{name}-{kind}", w, h))

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("playwright missing — HTML written, PNGs skipped")
        return 0

    from _browser import find_chrome
    chrome = find_chrome()
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=chrome)
        for name, w, h in written:
            pg = br.new_context(viewport={"width": w, "height": h},
                                device_scale_factor=1).new_page()
            pg.goto((OUT / f"{name}.html").as_uri())
            pg.wait_for_timeout(150)
            pg.evaluate("document.fonts.ready")
            pg.wait_for_timeout(150)
            # what does not fit pushes the foot off the picture, and nothing says so
            room = pg.evaluate("""() => { const b = document.querySelector('.body').getBoundingClientRect(), k = [...document.querySelector('.body').children].map(e => e.getBoundingClientRect());
              return [k[0].top - b.top, b.bottom - k.at(-1).bottom, innerHeight - document.querySelector('.cta').getBoundingClientRect().bottom,
                      ...[...document.querySelectorAll('h1, li, .what, .proof, .cta')].map(e => e.clientWidth - e.scrollWidth)] }""")
            if min(room[:2]) < 32 or min(room[2:]) < 0:
                raise SystemExit(f"{name}: the words do not fit, {room}")
            pg.screenshot(path=str(OUT / f"{name}.png"))
            pg.close()
            print(f"  {name}.png  {w}×{h}")

        # Shown at the size a phone actually renders them, because an ad that
        # only works at 1080px wide is an ad nobody sees working.
        cells = "".join(
            f'<figure><img src="{n}.png" style="width:{160 if h > w else 200}px">'
            f'<figcaption>{n}</figcaption></figure>' for n, w, h in written)
        sheet = f"""<!doctype html><meta charset="utf-8"><body style="margin:0;
          padding:36px; background:#fff; font-family:system-ui; display:flex;
          flex-wrap:wrap; gap:28px; align-items:flex-end">
          <style>figure{{margin:0;text-align:center}}
                 img{{border:1px solid #dfe2e6;display:block}}
                 figcaption{{font-size:12px;color:#45494f;margin-top:8px}}</style>
          {cells}</body>"""
        (OUT / "contact-sheet.html").write_text(sheet)
        pg = br.new_context(viewport={"width": 1180, "height": 900}).new_page()
        pg.goto((OUT / "contact-sheet.html").as_uri())
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(OUT / "contact-sheet.png"), full_page=True)
        br.close()

    print(f"\n  {len(written)} creatives in {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
