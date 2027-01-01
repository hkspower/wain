#!/usr/bin/env python3
"""Write /en/, the company page in English, from the Arabic page itself.

    python3 design/en_page.py           # write it
    python3 design/en_page.py --check   # exit 1 if it has drifted

The owner put an English page on the live site (2026-12-26), in the design that stood there
then. It is made here from `almuhallab/index.html`: the same markup, the same look and the
same script, with the words of `design/en_page.json` in place of the Arabic ones. So a change
to the first page is a change to both, and a new Arabic word with no English for it stops
the script: a page half in each language is never written.
"""
from csp_hashes import rewrite as _csp
import html
import json
import pathlib
import re
import sys

from css_tools import bare, cut, vocabulary

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "almuhallab"
OUT = SITE / "en" / "index.html"
WORDS = json.loads((ROOT / "design" / "en_page.json").read_text(encoding="utf-8"))
ARABIC = re.compile("[\u0600-\u06ff]")

# what is written for a page read from the right, and what this one says instead. Changed where
# it stands, so no rule is written only for a later one to undo
# the English links are longer than the Arabic ones: between a phone and a desk the bar's links and
# its two actions take less room each, or «How we work» ran under the AR button (2026-12-30)
ENGLISH_BAR = """
    @media (min-width: 641px) and (max-width: 1000px) { nav.site a:where(:not(.btn)) { padding-inline: 4px; font-size: var(--t-small); } header .bar-actions .btn { padding-inline: 8px; }
      .brand .logo { width: 128px; } }      /* its words are longer: at 192 a link ran under the language button */
    @media (min-width: 641px) and (max-width: 760px) { nav.site a:where(:not(.btn)) { font-size: var(--t-cap); } }
    h1 { line-height: var(--lh-head); }
    @media (max-width: 640px) and (max-height: 700px) { .chip { padding-inline: 12px; } }      /* three rows, or the order's button left the first screen */
"""
TURNED = (
    # English hangs no dots under a line: set as far apart as Arabic, its headlines came to pieces
    ("--lh-head: 1.5;", "--lh-head: 1.25;"),
    (".work .dom { margin-left: var(--in); }", ".work .dom { margin-right: var(--in); }"),
    # the two drawings of a written page start their lines where English does
    (".svc .scene { grid-column: 1 / -1; }", ".svc .scene { grid-column: 1 / -1; }\n    .written { transform: scaleX(-1); }"),
    # each half of the claim on a line of its own, as in Arabic: the English is longer
    ("font-size: clamp(30px, 9vw, 46px);", "font-size: clamp(26px, 8.4vw, 42px);"),
)


def say(text, kind=""):
    """The English for a piece of Arabic, its spaces kept. `kind` picks the word a sentence takes
    where a button and a sentence differ: «موقع» the button, «موقعاً» in the order."""
    core = re.sub(r"\s+", " ", html.unescape(text)).strip()
    if not ARABIC.search(core):
        return text
    if core not in WORDS and kind + core not in WORDS:
        missing.append(core)
        return text
    lead, tail = re.match(r"\s*", text)[0], re.search(r"\s*$", text)[0]
    return lead + html.escape(WORDS.get(kind + core, WORDS.get(core)), quote=kind != "") + tail


missing = []


def page():
    s = (SITE / "index.html").read_text(encoding="utf-8")
    style = s[s.index("<style>") + 7:s.index("</style>")]
    head, tail = s[:s.index("<style>")], s[s.index("</style>") + 8:]

    def markup(t):
        t = re.sub(r"(?s)<!--.*?-->\s*", "", t)
        # what is beside its own English name already, and the line the title says again
        t = re.sub(r'\s*<small dir="ltr">[^<]*</small>', "", t)
        t = re.sub(r'\s*<span class="en" dir="ltr">[^<]*</span>', "", t)
        parts = re.split(r"(?s)(<script\b.*?</script>|<svg class=\"sprite\".*?</svg>)", t)
        return "".join(p if i % 2 else words(p) for i, p in enumerate(parts))

    def words(t):
        t = re.sub(r">([^<]+)(?=<)", lambda m: ">" + say(m[1]), t)
        t = re.sub(r'\b(content|aria-label|alt|title)="([^"]*)"', lambda m: f'{m[1]}="{say(m[2], "@")}"', t)
        return re.sub(r'\bdata-say="([^"]*)"', lambda m: f'data-say="{say(m[1], "say:")}"', t)

    def script(m):
        if "ld+json" in m[1]:
            graph = json.loads(m[2])
            def walk(x):
                return {k: walk(v) for k, v in x.items()} if isinstance(x, dict) else [walk(v) for v in x] if isinstance(x, list) \
                    else html.unescape(say(x)) if isinstance(x, str) else x
            return f"<script{m[1]}>\n{json.dumps(walk(graph), ensure_ascii=False, indent=2)}\n</script>"
        js = re.sub(r"(?s)/\*(?!\s*ignored on purpose\s*\*/).*?\*/\s*", "", m[2])  # a swallowed error says so, in both languages
        js = re.sub(r'"([^"\n]*[\u0600-\u06ff][^"\n]*)"', lambda q: json.dumps(html.unescape(say(q[1], "js:"))), js)
        return f"<script{m[1]}>{js}</script>"

    css = bare(style + ENGLISH_BAR)
    for old, new in TURNED:
        assert css.count(old) == 1, f"index.html says this another way now: {old}"
        css = css.replace(old, new)
    head, tail = markup(head), markup(tail)
    whole = head + "<style>\n" + cut(css, *vocabulary(head + tail)) + "\n  </style>" + tail
    whole = re.sub(r"(?s)<script\b([^>]*)>(.*?)</script>", script, whole)
    # links into the sentence's own message, and everything asked for from one folder down
    # the links alone: the script adds its own sentence to the same address, and greeted twice
    whole = re.sub(r'(href="https://wa\.me/96565894110)\?text=[^"]*', lambda m: f'{m[1]}?text={ASK}', whole)
    whole = re.sub(r'\b(href|src)="(?=(?:fonts|work|almuhallab-code|favicon|apple-touch-icon)[/.\w-])', r'\1="/', whole)
    whole = whole.replace('url("fonts/', 'url("/fonts/').replace('register("sw.js")', 'register("/sw.js")')

    def one(old, new, n=1):
        nonlocal whole
        assert whole.count(old) == n, (whole.count(old), old)
        whole = whole.replace(old, new)
    base = "https://www.almuhallab-code.com/"
    one('<html lang="ar" dir="rtl">', '<!-- Generated by design/en_page.py from index.html and design/en_page.json — edit those, not this. -->\n<html lang="en" dir="ltr">')
    one(f'<link rel="canonical" href="{base}" />', f'<link rel="canonical" href="{base}en/" />')
    one(f'property="og:url" content="{base}"', f'property="og:url" content="{base}en/"')
    one('content="ar_KW"', 'content="en_US"')
    one('<a class="btn lang" href="/en/" lang="en" hreflang="en" aria-label="EN · Show this page in English">EN</a>',
        '<a class="btn lang" href="/" lang="ar" hreflang="ar" aria-label="AR · Show this page in Arabic">AR</a>')
    one('<a href="/en/" lang="en" hreflang="en" dir="ltr">English</a>', '<a href="/" lang="ar" hreflang="ar">العربية</a>')
    if missing:
        sys.exit("no English in design/en_page.json for:\n  " + "\n  ".join(dict.fromkeys(missing)))
    return whole


ASK = "Hello%2C%20I%27d%20like%20to%20talk%20to%20you%20about%20a%20project."

if __name__ == "__main__":
    made = _csp(page())[0]
    if "--check" in sys.argv:
        if not OUT.is_file() or OUT.read_text(encoding="utf-8") != made:
            sys.exit("stale, re-run design/en_page.py")
        print("/en/ is current")
    else:
        OUT.parent.mkdir(exist_ok=True)
        OUT.write_text(made, encoding="utf-8")
        print(f"wrote almuhallab/en/index.html, {len(made) // 1024} KB")
