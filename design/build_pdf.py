"""The PDF sample: the pictures capture.py took, on seven sheets in the site's own look.

    python3 design/capture.py && python3 design/build_pdf.py     # writes design/out/almuhallab-website-sample.pdf

The logo, the colours and the typeface are the site's files, read here and never copied, so the
sample cannot show a look the site has left. (The first one was drawn by hand. The site changed
twice and it did not, and it went on printing a name that may not be printed.)
"""
import datetime
import pathlib
import re

from playwright.sync_api import sync_playwright

from _browser import find_chrome

HERE = pathlib.Path(__file__).resolve().parent
SITE = HERE.parent / "almuhallab"
OUT = HERE / "out"
SHOTS = OUT / "shots"

WIDE = [("services", "الخدمات", "Services"), ("work", "أعمالنا", "Our work"),
        ("service", "صفحة خدمة", "A service page"), ("portal", "بوابة النوخذة", "The Nokhatha portal")]
TOOLS = [("position", "المركز المالي", "Position"), ("safi", "صافي", "Portfolio"),
         ("xbrl", "الميزانية السنوية", "Annual filing"), ("delivery", "التوصيل", "Delivery")]
PHONE = [("m-company", "الطلب", "The order"), ("m-services", "الخدمات", "Services"),
         ("m-work", "أعمالنا", "Our work"), ("m-end", "التواصل", "Contact")]
HAND = [("m-position", "المركز المالي", "Position"), ("m-safi", "صافي", "Portfolio"),
        ("m-xbrl", "الميزانية السنوية", "Annual filing"), ("m-delivery", "التوصيل", "Delivery")]
MONTHS = "يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر".split()

CSS = """
@font-face { font-family: A; src: url(FONTS/alexandria-arabic.woff2); font-weight: 400 800; unicode-range: U+0600-06FF, U+FB50-FEFF; }
@font-face { font-family: A; src: url(FONTS/alexandria-latin.woff2); font-weight: 400 800; }
@page { size: 297mm 210mm; margin: 0; }
* { box-sizing: border-box; margin: 0; }
body { font: 400 13px/1.6 A; color: TEXT; print-color-adjust: exact; }
section { width: 297mm; height: 210mm; padding: 12mm 16mm; break-after: page; overflow: hidden; }
h2 { font-size: 24px; font-weight: 800; line-height: 1.5; margin-bottom: 5mm; }
small { font-size: 13px; font-weight: 400; color: MUTED; margin-right: 3mm; }   /* it reads the other way: its start is its left */
.dark { background: BLACK; color: WHITE; display: grid; place-content: center; justify-items: center; text-align: center; box-shadow: 4px 0 0 BLACK; }   /* a printed page is a fraction wider than its body: the shadow reaches the edge, and the page clips the rest */
.dark small { color: SOFT; margin: 0; }
.dark b { font-size: 24px; font-weight: 800; }
.dark hr { width: 150mm; border: 0; border-top: .3mm solid #ffffff33; margin: 9mm 0; }
.dark img { width: 128mm; }
.dark table { border-spacing: 9mm 2mm; }
.dark td { font-size: 16px; } .dark td:last-child { color: AMBER; }
figure { display: grid; gap: 1.5mm; }
figure img { display: block; width: 100%; border: .3mm solid RULE; }
figcaption { font-weight: 700; }
.one img { height: 158mm; width: auto; margin: 0 auto; border-radius: 5mm; }
.four { display: grid; grid-template-columns: 119mm 119mm; justify-content: space-between; gap: 5mm 0; }
.four img { border-radius: 4mm; }
.phones { display: grid; grid-template-columns: repeat(4, 61mm); justify-content: space-between; margin-top: 12mm; }
.phones img { border-radius: 6mm; }
"""


def figure(shot):
    name, ar, en = shot
    return f'<figure><img src="{(SHOTS / f"{name}.jpg").as_uri()}" alt=""><figcaption>{ar}<small dir="ltr">{en}</small></figcaption></figure>'


def sheet(kind, ar, en, shots):
    return f'<section><h2>{ar}<small dir="ltr">{en}</small></h2><div class="{kind}">{"".join(map(figure, shots))}</div></section>'


def main():
    root = re.search(r":root \{(.*?)\n\s*--sans", (SITE / "index.html").read_text(encoding="utf-8"), re.S).group(1)
    ink = dict(re.findall(r"--([a-z-]+): (#[0-9a-f]{6})", root))
    css = CSS.replace("FONTS", (SITE / "fonts").as_uri())
    for word, token in (("TEXT", "text"), ("MUTED", "muted"), ("BLACK", "black"), ("WHITE", "on-black"),
                        ("SOFT", "on-black-soft"), ("AMBER", "amber"), ("RULE", "rule")):
        css = css.replace(word, ink[token])
    today = datetime.date.today()
    logo = f'<img src="{(SITE / "almuhallab-code.svg").as_uri()}" alt="">'
    html = f"""<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>المهلب كود، نموذج الموقع</title><style>{css}</style>
<section class="dark">{logo}<hr><b>نموذج الموقع</b><small dir="ltr">Website sample</small><p dir="ltr" style="margin-top:6mm">www.almuhallab-code.com</p><small>{MONTHS[today.month - 1]} {today.year}</small></section>
<section><h2>الصفحة الرئيسية<small dir="ltr">Home page</small></h2><div class="one"><img src="{(SHOTS / 'company.jpg').as_uri()}" alt="" style="display:block;border:.3mm solid {ink['rule']}"></div></section>
{sheet("four", "الموقع على الشاشة الكبيرة", "The site on a computer", WIDE)}
{sheet("phones", "الموقع على الجوال", "The site on a phone", PHONE)}
{sheet("four", "النوخذة، النظام الموحد", "Nokhatha, the unified system", TOOLS)}
{sheet("phones", "النوخذة على الجوال", "Nokhatha on a phone", HAND)}
<section class="dark" style="break-after:auto">{logo}<hr><table><tr><td>واتساب</td><td dir="ltr">+965 6589 4110</td></tr><tr><td>انستغرام</td><td dir="ltr">@almuhallab.code</td></tr><tr><td>البريد</td><td dir="ltr">hello@almuhallab-code.com</td></tr></table><hr><small>الأرقام والأسماء في صور النوخذة مثال، وليست لأحد.</small></section></html>"""
    page = OUT / "sample.html"
    page.write_text(html, encoding="utf-8")
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=find_chrome())
        pg = browser.new_page()
        pg.goto(page.as_uri(), wait_until="networkidle")
        pg.evaluate("document.fonts.ready")
        lost = pg.evaluate("[...document.images].filter(i => !i.naturalWidth).map(i => i.src)")
        if lost:
            raise SystemExit("run design/capture.py first, no picture at " + ", ".join(lost))
        pg.pdf(path=OUT / "almuhallab-website-sample.pdf", prefer_css_page_size=True, print_background=True)
        browser.close()
    page.unlink()
    print(f"almuhallab-website-sample.pdf, {(OUT / 'almuhallab-website-sample.pdf').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
