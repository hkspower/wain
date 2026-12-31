#!/usr/bin/env python3
"""Write the small pages: what a visitor sees for a moment on the way somewhere else.

    python3 design/small_pages.py           # write them
    python3 design/small_pages.py --check   # exit 1 if any has drifted

Four old addresses kept alive, six clean ones (/safi, /nizam …) for a host that does
not rewrite them, and the not-found page. They were eleven pages written by hand, so
a change of identity passed them by: brown links and an emoji on four, no style at all
on six, and those six declared a font their own policy blocked. Now the words are
here, and the colours, the type and the fonts come out of `index.html`.
"""
from csp_hashes import rewrite as _csp
import html
import pathlib
import re
import sys

SITE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab"
BASE = "https://www.almuhallab-code.com"
HOME = (SITE / "index.html").read_text(encoding="utf-8")
STILL = "اضغط هنا إذا لم يتم التحويل"

# where · its title · where it leads · what it says · the link · why it exists
OLD = "is now a tab of the unified system. One implementation, one data core;\n       this page keeps old links and bookmarks working."
PAGES = [
    ("404.html", "الصفحة غير موجودة — المهلب كود", "/", "الصفحة غير موجودة", "العودة إلى الرئيسية",
     "Served in place of any address that is not there, so where it leads is written from\n"
     "       the root: «index.html» sent a wrong address inside a folder back to itself, forever."),
    ("safi.html", "صافي — SAFI — النوخذة", "nizam.html#/safi", "جارٍ التحويل إلى النظام الموحد…", STILL, "صافي — SAFI " + OLD),
    ("xbrl.html", "XBRL — التقارير المالية — النوخذة", "nizam.html#/xbrl", "جارٍ التحويل إلى النظام الموحد…", STILL,
     "XBRL — التقارير المالية " + OLD),
    ("delivery.html", "التوصيل — Delivery — النوخذة", "nizam.html#/delivery", "جارٍ التحويل إلى النظام الموحد…", STILL,
     "التوصيل — Delivery " + OLD),
    ("nokha1.html", "النوخذة", "nokhatha.html", "جارٍ التحويل إلى النوخذة…", STILL,
     "«نوخذة» was only ever a private shorthand; the system is النوخذة. This page\n"
     "       keeps old links and bookmarks working and is not linked from anywhere."),
] + [(f"{k}/index.html", f"{n} — المهلب كود", f"../{k}.html", f"جارٍ التحويل إلى {n}…", STILL,
      f"The extensionless address. /{k} is a rule in .htaccess, and a host that does not\n"
      "       read that file has the clean address only because this folder exists.\n"
      "       The fragment is why it is a script and not only a refresh: a fragment never\n"
      f"       reaches the server and a refresh drops it, so /{k}#/x would lose its tab.")
     for k, n in (("nokhatha", "النوخذة"), ("nizam", "النظام الموحد"), ("admin", "لوحة الإدارة"),
                  ("safi", "صافي"), ("xbrl", "الميزانية السنوية"), ("delivery", "التوصيل"))]


def token(name):
    """The page names the token; its value is set once, on :root, below."""
    return f"var(--{name})"


TOKENS = ("black", "bg", "text", "t-body", "t-name", "lh-text", "sans", "amber")


def root():
    """The values of the tokens this page uses, copied from the company page's own :root."""
    values = " ".join(f"--{n}: {re.search(rf'--{n}:\s*([^;]+);', HOME)[1].strip()};" for n in TOKENS)
    return f"    :root {{ {values} }}\n"


def faces():
    """The family's two files, Arabic and Latin, every weight in each."""
    out = re.findall(r"    @font-face \{.*?\}\n", HOME, re.S)
    assert len(out) == 2, len(out)
    return "".join(out).replace('url("fonts/', 'url("/fonts/')


def style(icon, mark):
    return f"""  <style>
{faces()}{root()}    html {{ -webkit-text-size-adjust: 100%; text-size-adjust: 100%; color-scheme: light only; }}
    /* the masthead's black, so the page it leads to opens under the same bar. Most
       redirects are done before they are read: the words wait half a second, and a
       visitor who is moved on at once sees nothing flash */
    body {{ margin: 0; box-sizing: border-box; min-height: 100vh; min-height: 100svh; padding: 24px;
      border-top: calc(64px + env(safe-area-inset-top, 0px)) solid {token("black")}; display: grid; place-content: center; justify-items: center; text-align: center;
      background: {token("bg")}; color: {token("text")}; font: 500 {token("t-body")}/{token("lh-text")} {token("sans")}; }}
    h1, p {{ margin: 0; animation: late .2s .5s both; }}
    @keyframes late {{ from {{ opacity: 0; }} }}
    h1 {{ font-size: {token("t-name")}; font-weight: 700; }}
{mark}    a {{ display: inline-block; padding: 8px 4px; color: inherit; font-weight: 700;
      text-decoration-color: {token("amber")}; text-decoration-thickness: 2px; text-underline-offset: 5px; }}
    a:focus-visible {{ outline: 3px solid {token("text")}; outline-offset: 2px; border-radius: 8px; }}
    @media (prefers-reduced-motion: reduce) {{
      *, *::before, *::after {{ animation: none !important; transition: none !important; }}
    }}
  </style>"""


# the not-found page keeps the company's own prompt above its words; a redirect carries no mark
MARK_LOST = """    /* the not-found page carries the company's own prompt, as the company page does */
    h1::before { content: ""; display: block; width: 56px; height: 56px; margin: 0 auto 16px; background: url("/favicon.svg") center / 100% no-repeat; }
"""


def page(path, title, to, says, link, why):
    clean, lost = path.endswith("/index.html"), path == "404.html"
    onward = f'"{to}" + location.search + location.hash' if clean else f'"{to}"'
    # one page, one indexable address: each of these is an entry point, never a copy
    canon = "" if lost else f'\n  <link rel="canonical" href="{BASE + "/" + to[3:] if clean else to}" />'
    icon = "/favicon.svg" if lost else "/icon.svg"
    mark = MARK_LOST if lost else ""
    upgrade = re.search(r"<script>\n  /\* Scheme upgrade\..*?</script>", HOME, re.S)[0]
    return f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<!-- written by design/small_pages.py -->
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; upgrade-insecure-requests" />
  <meta name="referrer" content="no-referrer" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="theme-color" content="{token("black")}" />
  <meta name="robots" content="noindex{", follow" if clean else ""}" />{canon}
  <link rel="icon" type="image/svg+xml" href="{icon}" />
  <title>{html.escape(title)}</title>
{upgrade}
  <!-- {why} -->
  <script>location.replace({onward});</script>
  <meta http-equiv="refresh" content="0; url={to}" />
{style(icon, mark)}
</head>
<body>
  <h1>{html.escape(says)}</h1>
  <p><a href="{to}">{html.escape(link)}</a></p>
</body>
</html>
"""


def main():
    stale = []
    for row in PAGES:
        f, text = SITE / row[0], _csp(page(*row))[0]
        if not f.exists() or f.read_text(encoding="utf-8") != text:
            stale.append(row[0])
            if "--check" not in sys.argv:
                f.write_text(text, encoding="utf-8")
    if "--check" in sys.argv:
        print("the small pages are stale: " + ", ".join(stale) if stale else "the small pages are current")
        return 1 if stale else 0
    print("small pages written" + (": " + ", ".join(stale) if stale else " — nothing changed"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
