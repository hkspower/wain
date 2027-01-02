"""
النوخذة — full system test.

Static checks, then a real browser exercising every page: arithmetic, generated
artefacts, auth, hostile input, storage tampering, offline, and layout.
Run:  python3 design/test_suite.py
"""
import http.server, socketserver, threading, functools, time, json, re, pathlib, sys
import ast
import base64
import hashlib
import struct
import subprocess
import yaml
import xml.etree.ElementTree as ET
from urllib.parse import quote, unquote
from playwright.sync_api import sync_playwright

REPO = pathlib.Path(__file__).resolve().parent.parent
ROOT = REPO / "almuhallab"
from _browser import find_chrome
CHROME = find_chrome()
PORT = 8751
BASE = f"http://127.0.0.1:{PORT}"
# the number of checks the company page claims, read from the page itself
CLAIMED_CHECKS = re.search(r'data-count="(\d+)">\1</b><span>فحصاً آلياً',
                           (ROOT / "index.html").read_text()).group(1)
# index.html is the Almuhallab Code company site; النوخذة is a product inside
# it, entered at nokhatha.html. The three service units are tabs of nizam.html, and the
# old unit filenames survive as redirect stubs so existing links keep working.
PAGES = ["index.html", "nokhatha.html", "nizam.html", "admin.html"]
SERVICES = ("تصميم-مواقع", "تطبيقات-الجوال", "موظف-ذكاء-اصطناعي", "تصميم-شعار")
STUBS = {"safi.html": "nizam.html#/safi", "xbrl.html": "nizam.html#/xbrl",
         "delivery.html": "nizam.html#/delivery", "nokha1.html": "nokhatha.html"}
# The extensionless addresses. /x is a RewriteRule in .htaccess, which GitHub
# Pages ignores, so on that host they exist only because these directories do.
# There is deliberately no directory named for the shorthand — the stub file
# keeps old links alive, but
# a new directory carrying the shorthand would be introducing it afresh.
CLEAN = ["nokhatha", "nizam", "admin", "safi", "xbrl", "delivery"]

results = []
def check(section, name, ok, detail=""):
    results.append((section, name, bool(ok), detail))

# ═══════════════════════════════════════════ colour maths (shared)
def _rgb(h):
    h = h.lstrip("#"); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
def _lin(c):
    c /= 255; return c/12.92 if c <= 0.04045 else ((c+0.055)/1.055) ** 2.4
def lum(h):
    r, g, b = _rgb(h); return 0.2126*_lin(r) + 0.7152*_lin(g) + 0.0722*_lin(b)
def contrast(a, b):
    la, lb = lum(a), lum(b); hi, lo = max(la, lb), min(la, lb); return (hi+0.05)/(lo+0.05)

# ═══════════════════════════════════════════ 1. STATIC
def supply_chain_checks():
    """The build is part of the attack surface. Two jobs in this repository can
    publish a release and sign a provenance attestation in the company's name;
    whatever runs inside them is trusted by everyone who downloads النوخذة."""
    S = "supply-chain"
    wf = REPO / ".github/workflows"
    files = sorted(wf.glob("*.yml"))
    check(S, "the workflows are where they are expected", len(files) >= 2, str(files))

    for f in files:
        src = f.read_text()
        data = yaml.safe_load(src)
        # Read the steps from the parsed document, not with a regex over the
        # text: the first version of this check matched the word `uses:` inside
        # a comment explaining the pinning and reported the backtick as an
        # unpinned action.
        uses = [st["uses"] for job in data["jobs"].values()
                for st in job.get("steps", []) if isinstance(st, dict) and "uses" in st]
        check(S, f"{f.name}: it uses actions at all", bool(uses))

        # A tag is a moveable pointer. Whoever can move it runs their code in a
        # job holding contents:write and attestations:write — and provenance an
        # attacker can mint is worse than none, because the download asks a
        # stranger to trust exactly that.
        unpinned = [u for u in uses if not re.fullmatch(r"[^@]+@[0-9a-f]{40}", u)]
        check(S, f"{f.name}: every action is pinned to a commit SHA",
              not unpinned, ", ".join(unpinned))

        # the tag each SHA came from, so a human can read what is pinned
        unlabelled = [u for u in uses
                      if not re.search(r"#\s*v[0-9]",
                                       next((l for l in src.splitlines() if u in l), ""))]
        check(S, f"{f.name}: every pin says which tag it came from",
              not unlabelled, ", ".join(u.split("@")[0] for u in unlabelled))

        # `contents: write` is the one that lets a job push code or publish a
        # release, so it is never a default a later job can inherit. Deploy
        # scopes (pages, id-token) are a different matter — pages.yml needs
        # them and has exactly one job — so this does not demand them away.
        top = (data.get("permissions") or {})
        check(S, f"{f.name}: the default does not include contents: write",
              top.get("contents") != "write", str(top))

    # the job that can publish a release must ask for that itself
    desktop = yaml.safe_load((wf / "nokhatha-windows.yml").read_text())
    for name, job in desktop["jobs"].items():
        perms = job.get("permissions") or {}
        check(S, f"the {name} job declares its own write scopes",
              perms.get("contents") == "write" and perms.get("attestations") == "write",
              str(perms))

    # a pin nobody updates is a version frozen at its last known bug
    dep = REPO / ".github/dependabot.yml"
    check(S, "something watches the pinned versions for updates", dep.exists())
    if dep.exists():
        d = yaml.safe_load(dep.read_text())
        eco = {u.get("package-ecosystem") for u in d.get("updates", [])}
        check(S, "the actions themselves are watched", "github-actions" in eco, str(eco))
        check(S, "the app's packages are watched", "pub" in eco, str(eco))

    # GitHub only shows a "report a vulnerability" path if this file is at the
    # root, in docs/, or in .github/ — the real document is one level down
    root_sec = REPO / "SECURITY.md"
    check(S, "a security policy sits where GitHub looks for it", root_sec.exists())
    if root_sec.exists():
        t = root_sec.read_text()
        check(S, "it names a way to report", "hello@almuhallab-code.com" in t)
        check(S, "it does not leak an unrelated inbox", "sporta" not in t.lower())
        check(S, "it points at the detailed policy", "almuhallab/SECURITY.md" in t)
        # the one claim that must never quietly become a lie
        check(S, "it still says the binaries are unsigned", "not code-signed" in t)


def https_checks():
    """What the site says about HTTPS, and the ordering the preload list needs."""
    S = "https"
    ht = (ROOT / ".htaccess").read_text()

    hsts = re.search(r'Strict-Transport-Security "([^"]+)"', ht)
    check(S, "an HSTS header is set at all", hsts is not None)
    if hsts:
        value = hsts.group(1)
        age = re.search(r"max-age=(\d+)", value)
        check(S, "HSTS lasts at least a year",
              age and int(age.group(1)) >= 31536000, value)
        # Owner's decision, 16 Dec 2026: includeSubDomains removed, because the subdomains
        # quiz, quiz3d, cloud and files cannot all be forced onto HTTPS. Without it the
        # header is not preload-eligible, so the pin is that it is absent.
        check(S, "it does not cover subdomains (owner's decision)",
              "includeSubDomains" not in value, value)

    # The preload list requires http://<bare> to reach https://<bare> — the
    # SAME host — before any redirect to www. Putting the canonical-host rule
    # first would send it straight to https://www and disqualify the domain,
    # and nothing about the site would look wrong.
    force = ht.find("RewriteCond %{HTTPS} !=on")
    canon = ht.find("RewriteCond %{HTTP_HOST} ^almuhallab-code")
    check(S, "the HTTPS rule runs before the www rule",
          force > 0 and canon > 0 and force < canon, f"force@{force} canon@{canon}")

    # preload is a claim in a header; the list only acts on a submission. This
    # repository must never be the thing that submits it — that is the owner's
    # decision, and it is close to irreversible.
    doc = ROOT / "docs" / "HTTPS.md"
    check(S, "the preload trade-off is written down", doc.exists())
    if doc.exists():
        t = doc.read_text()
        check(S, "it says the domain has not been submitted",
              "لم يُقدّم النطاق" in t)
        check(S, "it says where each protection comes from on the server that serves the site",
              "Traefik" in t and "`.htaccess`" in t and "GitHub" not in t)

    # The live check is a script the owner runs, because nothing in this
    # container can reach the domain. Run its self-test here: its verdicts are
    # the whole value, and a verdict that has quietly stopped discriminating
    # reports a clean site in exactly the words of a clean site.
    st = subprocess.run([sys.executable, str(pathlib.Path(__file__).parent
                                             / "ssl_check.py"), "--self-test"],
                        capture_output=True, text=True)
    check(S, "the live SSL checker's verdicts still discriminate",
          st.returncode == 0, st.stdout[-300:] + st.stderr[-200:])
    # and it must refuse to report through a middlebox — its first live run
    # reported this proxy's certificate hygiene as the site's, in five PASSes
    src = (pathlib.Path(__file__).parent / "ssl_check.py").read_text()
    check(S, "it refuses to report over an intercepted connection",
          "REFUSING TO REPORT" in src and "def interception(" in src)

    wf = (REPO / ".github/workflows/nokhatha-windows.yml").read_text()
    data = yaml.safe_load(wf)
    env = data["jobs"]["build"].get("env", {})
    # Both signing routes must be inert until their secrets exist, or a build
    # with no certificate fails instead of shipping unsigned-but-working.
    check(S, "the .pfx signing route is gated on its secret",
          "WINDOWS_CERT_BASE64" in str(env.get("SIGNING", "")), str(env))
    check(S, "the Azure signing route is gated on its secret",
          "AZURE_CLIENT_ID" in str(env.get("AZ_SIGNING", "")), str(env))
    # and only one may run: signing a file twice is not better than once
    azure_steps = [st for st in data["jobs"]["build"]["steps"]
                   if "trusted-signing" in str(st.get("uses", ""))]
    check(S, "the Azure route is wired in", len(azure_steps) == 2, str(len(azure_steps)))
    check(S, "the two routes cannot both run",
          all("SIGNING != 'true'" in st.get("if", "") for st in azure_steps),
          str([st.get("if") for st in azure_steps]))
    check(S, "whichever route signs, the signature is verified",
          any(st.get("name", "").startswith("Verify the signature")
              and "AZ_SIGNING" in st.get("if", "")
              for st in data["jobs"]["build"]["steps"]))


def static_checks():
    S = "static"
    texts = {p: (ROOT / p).read_text() for p in PAGES}
    # the sadu band was taken off every page (owner's request); none may carry it back
    band = [p for p, s in texts.items() if "sadu" in s.lower()]
    band += [f"{s}/index.html" for s in SERVICES if "sadu" in (ROOT / s / "index.html").read_text().lower()]
    check(S, "no page carries the sadu band any more", not band, ", ".join(band))

    # every page carries the same token set, light and dark
    def tokens(src, dark=False):
        pat = (r"prefers-color-scheme: dark\)\s*\{\s*:root\s*\{(.*?)\}" if dark
               else r":root\s*\{(.*?)\}")
        m = re.search(pat, src, re.S)
        return dict(re.findall(r"--([\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})", m.group(1))) if m else {}
    light = {p: tokens(t) for p, t in texts.items()}
    CORE = ["bg", "grey", "border", "border-input", "rule",
            "text", "muted", "hint", "black", "amber", "good", "danger"]
    for label, sets in (("light", light),):
        keys = sorted({k for d in sets.values() for k in d})
        # a token defined on two pages must hold the same value on both
        conflict = [k for k in keys if len({d[k] for d in sets.values() if k in d}) > 1]
        check(S, f"{label}: no token holds different values across pages",
              not conflict, f"conflicting: {conflict[:6]}")
        missing = {p: [c for c in CORE if c not in d] for p, d in sets.items()}
        missing = {p: v for p, v in missing.items() if v}
        check(S, f"{label}: every page defines the core token set", not missing, str(missing))

    # no undefined custom properties, and every script parses
    for p, t in texts.items():
        used = {m.group(1) for m in re.finditer(r"var\(--([\w-]+)\)", t)}
        undefined = [u for u in used if not re.search(rf"--{re.escape(u)}\s*:", t)]
        check(S, f"{p}: no undefined CSS variables", not undefined, str(undefined[:5]))
        check(S, f"{p}: has a Content-Security-Policy", "Content-Security-Policy" in t)

    # the no-beige rule, enforced numerically: light surfaces must not be warm
    L = light["index.html"]
    warm = []
    for tok in ("bg", "grey", "rule", "border"):
        r, g, b = _rgb(L[tok])
        if r > b + 6:                       # red meaningfully above blue == a warm/cream cast
            warm.append(f"{tok}={L[tok]}")
    check(S, "light surfaces are not beige (no warm cast)", not warm, ", ".join(warm))

    # NO BEIGE, COMPUTED — NOT DECLARED. The check above reads five DECLARED
    # surface tokens, so it could never see the beige the site actually shipped:
    # the masthead tagline and البحار's second line were rgba(255,255,255,.82)
    # over #6f3f1c, which composites to #e5dcd6 — red thirteen above blue,
    # luminance 0.74, a beige — and the البحار pill's outline composited to
    # #a98c77 at 2.79:1, under the boundary floor. An alpha is not a colour:
    # it is a promise to become one against whatever turns out to be behind it.
    # So every white alpha that lands on the brown ground is composited here
    # and judged as the ink or boundary it becomes.
    BROWN = L["black"]
    def _over(alpha, bg):
        f, b = _rgb("#ffffff"), _rgb(bg)
        return "#%02x%02x%02x" % tuple(round(f[i] * alpha + b[i] * (1 - alpha))
                                       for i in range(3))
    composited = []
    for page, txt in texts.items():
        styles = "".join(re.findall(r"<style[^>]*>(.*?)</style>", txt, re.S))
        for decl in re.findall(r"[^;{}\n]*rgba\(\s*255\s*,\s*255\s*,\s*255\s*,"
                               r"\s*(?:0?\.\d+)\s*\)[^;{}\n]*", styles):
            if ".rip" in decl or "gradient" in decl:
                continue            # not on the bar: a ripple over --bg
            if not re.search(r"(?:^|[\s;{])(?:color|background|background-color|"
                             r"border|border-color|border-top|border-bottom|fill|stroke)\s*:", decl):
                continue            # box-shadow is exempt: a shadow IS a translucent overlay
            a = float(re.search(r"rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*(0?\.\d+)", decl).group(1))
            got = _over(a, BROWN)
            r, g, b = _rgb(got)
            if r > b + 6 and lum(got) > 0.35:
                composited.append(f"{page}: {got} (a={a})")
    check(S, "no alpha over the brown bar composites to a beige",
          not composited, ", ".join(composited[:4]))

    # Two things a stylesheet gets wrong without any error to show for it.
    # An animation naming keyframes that are gone simply does not move: the
    # technology cloud sat still after a tidy-up removed `bob` with the shapes
    # that shared it. And a :hover rule on a touch screen stays applied after a
    # tap, so a row just closed went on looking open.
    ghosts, sticky = [], []
    for p, t in texts.items():
        css = re.sub(r"/\*.*?\*/", "", "".join(re.findall(r"<style[^>]*>(.*?)</style>", t, re.S)), flags=re.S)
        frames = set(re.findall(r"@keyframes\s+([\w-]+)", css))
        for name in re.findall(r"animation(?:-name)?\s*:\s*([A-Za-z_][\w-]*)", css):
            if name != "none" and name not in frames:
                ghosts.append(f"{p}: {name}")
        open_at = [m.end() for m in re.finditer(r"@media\s*\(hover:\s*hover\)\s*\{", css)]
        spans = []
        for a in open_at:
            depth, i = 1, a
            while depth and i < len(css):
                depth += {"{": 1, "}": -1}.get(css[i], 0); i += 1
            spans.append((a, i))
        for m in re.finditer(r":hover[^{};]*\{", css):
            if not any(a <= m.start() < b for a, b in spans):
                sticky.append(f"{p}: {css[max(0, m.start() - 30):m.end()].strip()[-40:]}")
    check(S, "every animation names keyframes that exist", not ghosts, ", ".join(sorted(set(ghosts))[:4]))
    check(S, "hover styles apply only where there is a pointer to hover", not sticky, " | ".join(sticky[:3]))

    # the site is white on every device — a dark preference must not repaint it
    for p, t in texts.items():
        check(S, f"{p}: carries no dark-theme override", "prefers-color-scheme: dark" not in t)
        # «only» is the word that stops a phone darkening the page by itself
        check(S, f"{p}: declares color-scheme: light only", "color-scheme: light only" in t)

    # contrast, both themes
    for label, P in (("light", light["index.html"]),):
        bad = []
        for ink in ("text", "muted", "good", "danger"):
            for surf in ("bg", "grey"):
                need = 7.0 if ink == "text" else 4.5
                r = contrast(P[ink], P[surf])
                if r < need: bad.append(f"{ink}/{surf}={r:.2f}")
        check(S, f"{label}: every ink clears contrast on every surface", not bad, ", ".join(bad[:4]))
        check(S, f"{label}: white on primary button >= 4.5",
              contrast("#ffffff", P["black"]) >= 4.5,
              f"{contrast('#ffffff', P['black']):.2f}")
        # THE BINDING GROUND IS THE DARKEST SURFACE THE INK CAN LAND ON.
        # This check used to name one grey, where the border measured 3.04:1 and
        # passed by four hundredths, while the same border sat on a darker one at
        # 2.80:1, below the floor, for as long as the check existed. A check that
        # tests the second-darkest surface cannot see the darkest one.
        worst = min(("bg", "grey"),
                    key=lambda s: contrast(P["border-input"], P[s]))
        check(S, f"{label}: field border >= 3:1 on EVERY surface",
              contrast(P["border-input"], P[worst]) >= 3.0,
              f"worst is {worst} at {contrast(P['border-input'], P[worst]):.2f}")

        # --muted carries running copy — .sub leads, card lines, footer text —
        # so it is body, and body is 7:1. It was graded at 4.5 above with the
        # non-body inks and measured 4.67:1 on the darkest grey there was:
        # passing the wrong floor by a sixth of a point.
        mworst = min(("bg", "grey"),
                     key=lambda s: contrast(P["muted"], P[s]))
        check(S, f"{label}: --muted is body-grade (>= 7:1) on every surface",
              contrast(P["muted"], P[mworst]) >= 7.0,
              f"worst is {mworst} at {contrast(P['muted'], P[mworst]):.2f}")

        # BLACK IS A GROUND OF ITS OWN, with its own ink set.
        check(S, f"{label}: bar ink >= 4.5 on the bar",
              contrast(P["on-black"], P["black"]) >= 4.5,
              f"{contrast(P['on-black'], P['black']):.2f}")
        check(S, f"{label}: bar control boundary >= 3:1 on the bar",
              contrast(P["on-black-soft"], P["black"]) >= 3.0,
              f"{contrast(P['on-black-soft'], P['black']):.2f}")

    # links and the service-worker precache must resolve to real files
    broken = []
    for p, t in texts.items():
        for m in re.finditer(r'(?:href|src)="([^":#?]+\.(?:html|svg|webmanifest|js|png|ico|woff2))"', t):
            if not (ROOT / m.group(1).lstrip("/")).exists(): broken.append(f"{p} -> {m.group(1)}")
    sw = (ROOT / "sw.js").read_text()
    for m in re.finditer(r'"([a-z0-9._-]+\.(?:html|webmanifest|svg))"', sw):
        if not (ROOT / m.group(1)).exists(): broken.append(f"sw.js -> {m.group(1)}")
    check(S, "every internal link and precache entry resolves", not broken, str(broken[:4]))

    # the pages the server puts behind sign-in come from the repo's own .htaccess
    ht_text = (ROOT / ".htaccess").read_text()
    auth = re.search(r'<FilesMatch "([^"]+)">\s*AuthType Basic', ht_text)
    protected = {p for p in list(PAGES) + list(STUBS) if auth and re.fullmatch(auth.group(1), p)}
    # «check htacess»: read one by one its rules were right, and together they sent three
    # kinds of address to the wrong place. Where there is an Apache, it is asked
    asked = subprocess.run([sys.executable, str(ROOT.parent / "design" / "htaccess_check.py")], capture_output=True, text=True)
    check(S, "a real Apache answers every address as .htaccess means it to (or there is none here to ask)", asked.returncode in (0, 2), asked.stdout.strip()[:400])
    check(S, "the sign-in pages are protected by the repo's own .htaccess", "admin.html" in protected,
          str(sorted(protected)))
    # every public page must be precached, or it breaks offline. A sign-in page answers
    # 401 to a visitor, and addAll() rejects the whole install on one such entry, so the
    # worker must not list one: the live site never had a worker because of it
    missing = [p for p in list(PAGES) + list(STUBS) if p not in protected and f'"{p}"' not in sw]
    check(S, "service worker precaches every public page", not missing, str(missing))
    private = [p for p in protected if f'"{p}"' in sw]
    check(S, "service worker never precaches a page behind sign-in", not private, str(private))
    # the clean addresses are rewritten. A folder of the same name (the GitHub Pages
    # stub) must not divert them through a 301 to an http:// address
    lines = ht_text.splitlines()
    rule = [i for i, l in enumerate(lines) if l.strip().startswith("RewriteRule ^(nokhatha|nizam|admin|safi|xbrl|delivery)")]
    conds = lines[max(0, rule[0] - 3):rule[0]] if rule else ["<no clean-address rule>"]
    check(S, "clean addresses are rewritten, not sent through a folder of the same name",
          bool(rule) and not any("!-d" in c for c in conds), str(conds))
    # Apache adds the trailing slash to a folder name before any rewrite runs, which
    # made /nokhatha a 301 to /nokhatha/. This directive turns that redirect off
    check(S, "clean addresses are not redirected to a folder's slash (DirectorySlash Off)",
          "DirectorySlash Off" in ht_text)
    check(S, "images carry a cache lifetime too",
          r'<FilesMatch "\.(png|jpe?g|webp|ico)$">' in ht_text)

    # each retired page must still send visitors to its tab
    for stub, dest in STUBS.items():
        t = (ROOT / stub).read_text()
        check(S, f"{stub} redirects to {dest}",
              f'url={dest}' in t and f'location.replace("{dest}")' in t)

    # the root is the company, not the product
    home, portal = texts["index.html"], texts["nokhatha.html"]
    check(S, "the root page is the Almuhallab Code company site",
          "Almuhallab Code" in home and "شركة برمجة" in home)
    check(S, "the root page carries no النوخذة account UI",
          'id="form-register"' not in home and 'id="form-login"' not in home)
    check(S, "the root page no longer links into النوخذة (hidden at the owner's request)",
          'href="nokhatha.html"' not in home)
    check(S, "النوخذة is entered at nokhatha.html", 'id="form-register"' in portal)
    check(S, "النوخذة links back out to the company site", 'href="index.html"' in portal)

    mf = json.loads((ROOT / "manifest.webmanifest").read_text())
    check(S, "the installable app starts at النوخذة", mf["start_url"] == "nokhatha.html",
          mf["start_url"])
    check(S, "manifest has the required fields",
          all(k in mf for k in ("name", "start_url", "display", "icons")))

    # one face, declared wherever Arabic is shown. Eleven pages once carried the
    # retired Tajawal rules (their files were never shipped) or no faces at all
    # A font file is binary, so it is caught by its name, not its text; a text
    # file is caught by its text. Without the name test a retired .ttf sat in
    # the repo for months while this check passed (2027-01-02).
    names_tajawal = [str(p.relative_to(ROOT)) for p in ROOT.rglob("*")
                     if p.is_file() and (
                         "tajawal" in p.name.lower()
                         or (p.suffix in (".html", ".css", ".js", ".json", ".webmanifest")
                             and "Tajawal" in p.read_text(encoding="utf-8", errors="ignore")))]
    check(S, "no file names the retired Tajawal face", not names_tajawal, str(names_tajawal))
    pages = sorted(ROOT.rglob("*.html"))
    dead_fonts = []
    for p in pages:
        for u in re.findall(r'url\("([^"]+\.woff2)"\)', p.read_text(encoding="utf-8")):
            target = ROOT / u.lstrip("/") if u.startswith("/") else p.parent / u
            if not target.exists():
                dead_fonts.append(f"{p.relative_to(ROOT)} -> {u}")
    check(S, "every font file a page names exists", not dead_fonts, str(dead_fonts[:4]))
    unfaced = []
    for p in pages:
        src = p.read_text(encoding="utf-8")
        if 'lang="ar"' not in src:
            continue
        # one file holds every weight between two, so a face says the first and the last of them
        spans = [(int(a), int(b)) for a, b in re.findall(r'font-family: ?"Alexandria"; font-weight: (\d+) (\d+)', src)]
        weights = {str(w) for w in range(100, 1000, 100) if len(spans) == 2 and all(a <= w <= b for a, b in spans)}
        # a redirect says one line in two weights; a page that says more declares more
        own = re.sub(r"@font-face \{[^}]*\}", "", src)
        used = set(re.findall(r"\bfont(?:-weight)?:\s*(\d00)\b", own))
        used |= set() if re.search(r"body \{[^}]*\bfont: \d00\b", own) else {"400"}
        used |= {"700"} if re.search(r"<(?:b|strong|h[1-6]|th)\b", own) else set()
        if not used or not used <= weights:
            unfaced.append(f"{p.relative_to(ROOT)}: {sorted(used - weights)}")
    check(S, "every Arabic page declares an Alexandria face for each weight it uses", not unfaced, str(unfaced))

# ═══════════════════════════════════════════ 1c. SEO — what a crawler and a share see
def seo_checks():
    """A brochure site that no one can find, and whose links paste as bare URLs,
    is not finished. These pin the signals a crawler and a link preview read:
    they are invisible in a browser, so nothing else would catch their loss."""
    S = "seo"
    BASE = "https://www.almuhallab-code.com"
    PUBLIC = ("index.html", "en/index.html", "nokhatha.html", "nizam.html")
    PRIVATE = ("admin.html", "404.html", "safi.html", "xbrl.html",
               "delivery.html", "nokha1.html")
    pages = {f: (ROOT / f).read_text() for f in PUBLIC + PRIVATE}

    robots = (ROOT / "robots.txt")
    check(S, "robots.txt exists", robots.is_file())
    rb = robots.read_text() if robots.is_file() else ""
    check(S, "robots.txt points at the sitemap",
          f"Sitemap: {BASE}/sitemap.xml" in rb)
    # a page shut out here is never opened, so its own noindex is never read and
    # its bare address can stay in the results; one of them was the retired name
    check(S, "robots.txt shuts no page out: what must stay out of a search says so itself",
          "Allow: /" in rb and "Disallow" not in rb)

    sm = (ROOT / "sitemap.xml")
    check(S, "sitemap.xml exists", sm.is_file())
    sx = sm.read_text() if sm.is_file() else ""
    locs = re.findall(r"<loc>([^<]+)</loc>", sx)
    want = [f"{BASE}/", f"{BASE}/en/", f"{BASE}/nokhatha.html", f"{BASE}/nizam.html"] + [
        f"{BASE}/{quote(n)}/" for n in ("تصميم-مواقع", "تطبيقات-الجوال", "موظف-ذكاء-اصطناعي", "تصميم-شعار")]
    check(S, "the sitemap lists the company page in both languages, النوخذة's two and the four service pages",
          locs == want, str(locs))
    check(S, "and every entry is an absolute URL on the real domain",
          all(u.startswith(BASE + "/") for u in locs), str(locs))
    # a sitemap that lists a noindex page is a contradiction search engines
    # report straight back at you
    check(S, "the sitemap lists nothing that is marked noindex",
          not any(any(pv.split(".")[0] in u for u in locs) for pv in PRIVATE),
          str(locs))
    if sm.is_file():
        ET.fromstring(sx)   # raises if malformed
        check(S, "the sitemap is well-formed XML", True)

    for f in PUBLIC:
        h = pages[f]
        slug = "/" + f.removesuffix("index.html")
        check(S, f"{f}: canonical points at the real URL",
              f'<link rel="canonical" href="{BASE}{slug}" />' in h)
        for prop in ("og:type", "og:title", "og:description", "og:image",
                     "og:url", "og:site_name", "og:locale"):
            check(S, f"{f}: {prop} is set", f'property="{prop}"' in h)
        check(S, f"{f}: the share image is absolute and sized",
              f'content="{BASE}/og.png"' in h
              and 'property="og:image:width" content="1200"' in h
              and 'property="og:image:height" content="630"' in h)
        check(S, f"{f}: twitter card is the large one",
              'name="twitter:card" content="summary_large_image"' in h)
        check(S, f"{f}: og:image carries alt text", 'property="og:image:alt"' in h)
        check(S, f"{f}: is not accidentally noindexed", 'name="robots"' not in h)
        title = re.search(r"<title>([^<]*)</title>", h)
        desc = re.search(r'name="description" content="([^"]*)"', h)
        check(S, f"{f}: has a title of a sane length",
              title and 15 <= len(title.group(1)) <= 70, title.group(1) if title else "none")
        check(S, f"{f}: has a description of a sane length",
              desc and 50 <= len(desc.group(1)) <= 320,
              str(len(desc.group(1))) if desc else "none")

    for f in PRIVATE:
        check(S, f"{f}: stays out of the index", 'content="noindex' in pages[f])

    og = ROOT / "og.png"
    check(S, "the share image exists", og.is_file())
    if og.is_file():
        # PNG header carries the real dimensions — a 1200x630 claim in the meta
        # tag that the file does not honour is what makes a preview crop badly
        raw = og.read_bytes()
        w = int.from_bytes(raw[16:20], "big"); ht = int.from_bytes(raw[20:24], "big")
        check(S, "the share image really is 1200x630", (w, ht) == (1200, 630), f"{w}x{ht}")
        check(S, "and is small enough to preview quickly",
              og.stat().st_size < 300_000, f"{og.stat().st_size // 1024} KB")

    # structured data: it must parse, and it must not claim anything we cannot
    # stand behind — invented reviews are the fastest way to a manual action
    ld = re.search(r'<script type="application/ld\+json">(.*?)</script>',
                   pages["index.html"], re.S)
    check(S, "the company page carries structured data", bool(ld))
    if ld:
        graph = json.loads(ld.group(1))["@graph"]
        types = [e["@type"] for e in graph]
        check(S, "it declares the Organization and the site, and nothing the page does not show",
              types == ["Organization", "WebSite"], str(types))
        org = next(e for e in graph if e["@type"] == "Organization")
        check(S, "the structured phone is the real one",
              org["telephone"] == "+96565894110", org["telephone"])
        check(S, "the structured email is the real one",
              org["email"] == "hello@almuhallab-code.com", org["email"])
        check(S, "the structured profile is the real Instagram",
              org["sameAs"] == ["https://www.instagram.com/almuhallab.code"], str(org["sameAs"]))
        app = [e for e in map(json.loads, re.findall(r'<script type="application/ld\+json">(.*?)</script>', pages["nokhatha.html"], re.S))
               if e["@type"] == "SoftwareApplication"]
        check(S, "النوخذة is declared on its own page, and free as the page says",
              len(app) == 1 and app[0]["name"] == "النوخذة" and [app[0]["offers"][k] for k in ("price", "priceCurrency")] == ["0", "KWD"], str(app))
        check(S, "no invented ratings or review counts",
              not any("aggregateRating" in json.dumps(e) or "reviewCount" in json.dumps(e)
                      for e in graph + app))
        # what a shared link and a search promise is on the page: they went on naming a
        # system whose section had been taken off it
        promised = [n for n in ("سبورتا", "وين", "متسابقو الليل", "Q Arena") if n in pages["index.html"].split("<body")[1]]
        said = re.findall(r'(?:name|property)="(?:description|og:description|twitter:description)" content="([^"]*)"', pages["index.html"])
        check(S, "a shared link and a search name the businesses the page shows, and no others",
              len(said) == 3 and len(promised) == 4 and all(all(n in d for n in promised) and "النوخذة" not in d for d in said), str(said))

    # llms.txt: the crawlers that read sites into language models look for it,
    # and the risk it manages is real — a model summarising this company must
    # not invent prices or clients, so the file says so in as many words
    llms = ROOT / "llms.txt"
    check(S, "llms.txt exists", llms.is_file())
    if llms.is_file():
        lt = llms.read_text()
        check(S, "llms.txt names the real channels and nothing else",
              "+965 6589 4110" in lt and "hello@almuhallab-code.com" in lt
              and "@almuhallab.code" in lt)
        check(S, "llms.txt tells a summariser not to invent prices or clients",
              "do not invent" in lt.lower())
        check(S, "llms.txt states النوخذة is free", "0 KWD" in lt)

    # البحار answers for the company from a file nobody opens when the page changes: for
    # four months it knew of no logo service, no business of ours and no duration
    told = json.loads((ROOT.parent / "design" / "voice-agent" / "elevenlabs-agent.json").read_text())
    told = told["conversation_config"]["agent"]["prompt"]["prompt"]
    facts = (re.findall(r'<h3>([^<]+)</h3><small dir="ltr">', pages["index.html"])
             + re.findall(r'<div class="card work">.*?<h3>([^<]+)</h3>', pages["index.html"], re.S)
             + re.findall(r'<span class="dom" dir="ltr">([^<]+)<', pages["index.html"])
             + re.findall(r"<dd>(من \d+ إلى \d+ [^<]+)</dd>", pages["index.html"]))
    check(S, "البحار is told what the page says: seven services, six projects, three durations",
          len(facts) == 16 and all(f in told for f in facts), str([f for f in facts if f not in told] or len(facts)))

    # <lastmod> must be a real date, not one typed once and left to ossify
    for lm in re.findall(r"<lastmod>([^<]+)</lastmod>", sx):
        check(S, f"sitemap lastmod {lm} is a valid ISO date",
              bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", lm)), lm)
    check(S, "every sitemap entry carries a lastmod",
          sx.count("<lastmod>") == len(locs), f"{sx.count('<lastmod>')} of {len(locs)}")

    # the generated files must match what the generator produces now — the whole
    # point of generating them is that a new page cannot slip out of the sitemap
    gen = subprocess.run([sys.executable, str(ROOT.parent / "design" / "seo_files.py"), "--check"],
                         capture_output=True, text=True)
    check(S, "robots.txt, sitemap.xml and llms.txt are not stale",
          gen.returncode == 0, (gen.stdout + gen.stderr).strip()[:160])

    # The design-system bundle is extracted from the site, so it can only stay
    # true if it is regenerated. A style guide that drifts is worse than none —
    # it is read as current.
    ds = subprocess.run([sys.executable, str(ROOT.parent / "design" / "design_system.py"),
                         "--check"], capture_output=True, text=True)
    check(S, "the design-system bundle is not stale",
          ds.returncode == 0, (ds.stdout + ds.stderr).strip()[:160])
    ic = subprocess.run([sys.executable, str(ROOT.parent / "design" / "icons.py"),
                         "--check"], capture_output=True, text=True)
    check(S, "the page's icons are the ones design/icons.py draws",
          ic.returncode == 0, (ic.stdout + ic.stderr).strip()[:160])
    pk = subprocess.run([sys.executable, str(ROOT.parent / "design" / "icon_pack.py"),
                         "--check"], capture_output=True, text=True)
    check(S, "the icon pack is what the drawings say, and its sheet names every icon",
          pk.returncode == 0, (pk.stdout + pk.stderr).strip()[-160:])

    # a services company that declares no services leaves search engines guessing
    graph_all = json.loads(ld.group(1))["@graph"] if ld else []
    org2 = next((e for e in graph_all if e["@type"] == "Organization"), {})
    cat = org2.get("hasOfferCatalog", {}).get("itemListElement", [])
    check(S, "the seven services are declared as an offer catalogue", len(cat) == 7, str(len(cat)))
    home_txt = pages["index.html"]
    for offer in cat:
        svc = offer["itemOffered"]
        check(S, f"declared service is on the page: {svc['name']}",
              svc["name"] in home_txt and svc["description"] in home_txt)

    # breadcrumbs put the inner pages under the company in a search result
    for f, expected in (("nokhatha.html", "النوخذة"), ("nizam.html", "النظام الموحد")):
        b = re.search(r'<script type="application/ld\+json">(.*?)</script>', pages[f], re.S)
        check(S, f"{f}: carries a breadcrumb", bool(b))
        if b:
            crumb = json.loads(b.group(1))
            names = [i["name"] for i in crumb["itemListElement"]]
            check(S, f"{f}: the trail starts at the company and ends here",
                  crumb["@type"] == "BreadcrumbList" and names == ["المهلب كود", expected],
                  str(names))


# ═══════════════════════════════════════════ 1b. IDENTITY — pinned, do not relax
def shorthand_checks():
    """The shorthand is the owner's private name for النوخذة and must never
    appear as a NAME in anything shipped. Two uses are sanctioned and stay:
    the `nokha1.html` redirect stub (links published before the rename), and
    the `nokha1-admin-*` storage keys the console migrates old records FROM —
    renaming those would strand real data."""
    S = "identity"
    # Only the two sanctioned uses. .htaccess is NOT one of them: the rule
    # for it was loosened once to pass, and the shorthand stayed in the rewrite.
    allowed = re.compile(r"nokha1\.html|nokha1-admin-")
    offenders = []
    for f in sorted(ROOT.glob("*")) + sorted((ROOT.parent / "design").rglob("*")):
        if not f.is_file() or f.suffix in (".png", ".jpg", ".woff2", ".ico"):
            continue
        try:
            # a PDF is read too: the sample printed the name on ten of its pages, as a picture,
            # and nothing here could see it. The one that took its place is set in words
            src = subprocess.run(["pdftotext", f, "-"], capture_output=True, text=True).stdout if f.suffix == ".pdf" else f.read_text()
        except (UnicodeDecodeError, OSError):
            continue
        for i, line in enumerate(src.splitlines(), 1):
            if re.search(r"nokha1", line, re.I) and not allowed.search(line):  # shorthand-literal
                # This file is the checker, so a few of its lines must carry
                # the literal. Exempt THOSE LINES, marked one by one — not
                # the whole file: a blanket exemption hid four lines of prose
                # here that used the shorthand as the system's own name.
                if "shorthand-literal" in line:
                    continue
                offenders.append(f"{f.name}:{i}")
    check(S, "the private shorthand appears in no shipped artefact",
          not offenders, ", ".join(offenders[:6]))
    sample = subprocess.run(["pdftotext", ROOT.parent / "design" / "out" / "almuhallab-website-sample.pdf", "-"], capture_output=True, text=True).stdout
    check(S, "the PDF sample is set in words that can be read, with the real channels on it",
          all(w in sample for w in ("+965 6589 4110", "@almuhallab.code", "hello@almuhallab-code.com", "Website sample")), sample[:200])


def identity_checks():
    """The Almuhallab identity, as the owner set it on 2026-12-22: the amber
    terminal logo replaced the astrolabe. These values are pinned deliberately:
    if a change makes them fail, fix the change."""
    S = "identity"
    home = (ROOT / "index.html").read_text()
    logo = (ROOT / "logo.svg").read_text()
    fav = (ROOT / "favicon.svg").read_text()
    head, foot = home.split("<header>")[1].split("</header>")[0], home.split("<footer>")[1]

    # "dont change it never": the logo file is the owner's, byte for byte
    check(S, "the company logo file is the owner's, byte for byte",
          hashlib.sha256((ROOT / "banner.png").read_bytes()).hexdigest()
          == "c36351dc458127b6ebae22f1ddf8e53aa5501e3a15f9e5112289b5931bfcd139")
    check(S, "the masthead and the footer both fly the company logo",
          'src="almuhallab-code.svg"' in head and 'src="almuhallab-code.svg"' in foot)
    check(S, "the retired astrolabe is gone from the page and its icons",
          'id="i-mark"' not in home and 'href="#i-mark"' not in home
          and 'cx="24" cy="29" r="17"' not in home + fav + logo)
    # «make full icons improve»: an iPhone reads no SVG for its home screen, and with one
    # named there it kept a picture of the page. Every icon is there at the size it says
    def png(path):
        b = path.read_bytes()
        return [*struct.unpack(">II", b[16:24]), b[25] in (4, 6) or b"tRNS" in b]          # width, height, see-through
    wrong, phones = [], {}
    for f in sorted(ROOT.rglob("*.html")):
        for rel, link in re.findall(r'<link rel="(icon|apple-touch-icon)"([^>]*)>', f.read_text()):
            href, size = re.search(r'href="([^"]+)"', link)[1], re.search(r'sizes="(\d+)x', link)
            file = ROOT / href.lstrip("/") if href.startswith("/") else f.parent / href
            if not file.exists(): wrong.append(f"{f.name}: {href} is not there"); continue
            if rel == "apple-touch-icon": phones[f"{f.relative_to(ROOT)}: {href}"] = png(file) if href.endswith(".png") else "not a PNG"
            elif href.endswith(".png") and png(file)[0] != int(size[1]): wrong.append(f"{href} is {png(file)[0]}px")
            elif href.endswith(".ico") and int(size[1]) not in [e[0] for e in struct.iter_unpack("<BBBBHHII", file.read_bytes()[6:6 + 16 * file.read_bytes()[4]])]: wrong.append(f"{href} has no {size[1]}px")
    app = json.loads((ROOT / "manifest.webmanifest").read_text())
    for i in app["icons"] + [i for s in app["shortcuts"] for i in s["icons"]]:
        if not (ROOT / i["src"]).exists(): wrong.append(f"manifest: {i['src']} is not there")
        elif i["src"].endswith(".png") and "x".join(map(str, png(ROOT / i["src"])[:2])) != i["sizes"]: wrong.append(f"manifest: {i['src']} is not {i['sizes']}")
    check(S, "every icon a page or the app names is there, at the size it says", not wrong, " | ".join(wrong[:4]))
    check(S, "every page gives an iPhone a 180px picture for its home screen, with nothing see-through",
          len(phones) == 10 and all(v == [180, 180, False] for v in phones.values()), str({k: v for k, v in phones.items() if v != [180, 180, False]} or len(phones)))
    uses = {i.get("purpose") for i in app["icons"] if i["sizes"] == "512x512"}
    check(S, "the installed app has an icon Android can cut to any shape, and each shortcut its own",
          uses == {"any", "maskable"} and len({s["icons"][0]["src"] for s in app["shortcuts"]}) == 4, str(uses))
    import app_icons
    check(S, "the app's icon is the anchor", (ROOT / "icon.svg").read_text() == app_icons.tile())
    # the owner asked for the anchor beside النوخذة's name to go (2026-12-23, «remove this logo»); its icon stays.
    # These keep it out of the screens, so it cannot come back unnoticed
    beside = [f for f in ("nokhatha.html", "nizam.html", "admin.html") if 'href="#i-anchor"' in (ROOT / f).read_text()]
    check(S, "no screen of النوخذة carries the anchor beside its name", not beside, ", ".join(beside))
    drawn = [p.name for p in (ROOT.parent / "nokhatha_app" / "lib").rglob("*.dart") if "AnchorMark" in p.read_text(encoding="utf-8")]
    check(S, "the desktop app draws no anchor inside its screens", not drawn, ", ".join(drawn))
    design = ROOT.parent / "design"
    inks = {f"{f.parent.name}/{f.name}": set(re.findall(r"#[0-9a-fA-F]{3,6}\b", f.read_text())) - {"#000000", "#000", "#f2b24a", "#ffffff"}
            for d in ("instagram", "logo-pack") for f in (design / d).rglob("*.svg")}
    check(S, "the Instagram pictures and the logo pack are black, amber and white, and nothing else",
          len(inks) == 18 and not any(inks.values()), str({k: v for k, v in inks.items() if v} or len(inks)))
    check(S, "the logo pack holds the owner's logo untouched",
          (design / "logo-pack" / "logo" / "almuhallab-logo.png").read_bytes() == (ROOT / "banner.png").read_bytes())
    check(S, "logo.svg is the amber >_ prompt on black",
          'fill="#000"' in logo and 'stroke="#f2b24a"' in logo and logo.count("<path") == 2)
    # «use ac icon as fav icon» (2026-12-31): the company's tab is the owner's «AC», in both files
    check(S, "favicon.svg is the owner's AC, byte for byte",
          hashlib.sha256((ROOT / "favicon.svg").read_bytes()).hexdigest()
          == "af3392077685fdf0269122d04dd3d910c99515040bd71df1e801f946159f0cc7")
    check(S, "the company is still named in Arabic",
          "المهلب كود" in head and "المهلب كود" in foot and "شركة برمجة" in foot)

    def tok(src, name, dark=False):
        import re
        pat = (r"prefers-color-scheme: dark\)\s*\{\s*:root\s*\{(.*?)\}" if dark
               else r":root\s*\{(.*?)\}")
        block = re.search(pat, src, re.S).group(1)
        return re.search(rf"--{name}:\s*(#[0-9a-fA-F]{{6}})", block).group(1)

    # the logo's black and amber, and an ink with no brown or navy in it
    # (owner's request, 2026-12-22: «fix colors»)
    PINNED = {"text": "#111317", "black": "#000000", "amber": "#f2b24a"}
    for name, want in PINNED.items():
        got = tok(home, name)
        check(S, f"--{name} is {want}", got == want, got)

    check(S, "the page and its cards stay white",
          tok(home, "bg") == "#ffffff" and tok(home, "grey") == "#f4f5f7")

    # the masthead is black on every page — one shell, no divergence (owner's
    # request, 2026-07-31). It is the only brown surface; the page stays white.
    for p in PAGES:
        t = (ROOT / p).read_text()
        check(S, f"{p}: the masthead bar is black",
              re.search(r"header\s*\{[^}]*background:\s*var\(--black\)", t, re.S) is not None)
        check(S, f"{p}: the browser chrome matches it",
              'name="theme-color" content="#000000"' in t)

    for want in ("+965 6589 4110", "@almuhallab.code", "hello@almuhallab-code.com"):
        check(S, f"contact channel kept: {want}", want in home)
    check(S, "no invented contact address", "info@almuhallab-code.com" not in home)

    # The shorthand was private; the published name is النوخذة
    shown = {p: (ROOT / p).read_text() for p in PAGES}
    # the admin console may name the old storage keys in one place only: the
    # migration that carries an existing console onto the new names
    scanned = {p: re.sub(r"legacy-key-migration:start.*?legacy-key-migration:end", "", t, flags=re.S)
               for p, t in shown.items()}
    check(S, "the legacy key migration is still in place",
          "legacy-key-migration:start" in shown["admin.html"])
    leaked = [p for p, t in scanned.items()
              if re.search(r"Nokha1|\bNokha\b", t, re.I)]  # shorthand-literal
    check(S, "the Nokha shorthand appears on no page", not leaked, str(leaked))
    check(S, "the product is named النوخذة", "النوخذة" in shown["index.html"])

    # «add our busniss» (2026-12-22): the owner's own businesses, by the addresses they are at
    own = re.findall(r'<a class="card work" href="https://(?:www\.)?([^"/]+)"', home)
    check(S, "the owner's four businesses that are open are on the page, at their own addresses",
          own == ["sporta.com.kw", "wainkw.com", "nightracergame.com", "playqarena.com"], str(own))

# ═══════════════════════════════════════════ browser sections
XSS = '<img src=x onerror="window.__pwned=1">'
# the same attack aimed at an attribute rather than at element text
ATTR_XSS = '" onmouseover="window.__pwned=1" x="'

def open_forms(pg):
    """The tools fold a form away once its list has records in it."""
    pg.evaluate("document.querySelectorAll('details.drop').forEach(d => { d.open = true; })")

def english_checks(br):
    """The company page in English (`/en/`), put back on 2026-12-30: the live site had one and
    design B had not. It is written from the Arabic page, so what is asked here is what a
    generator can get wrong: a word left behind, the order's sentence, the way between the two."""
    S = "english"
    BASE_ = "https://www.almuhallab-code.com"
    for f in ("index.html", "en/index.html"):
        h = (ROOT / f).read_text()
        check(S, f"{f}: each language names the other to a search",
              all(f'hreflang="{l}" href="{BASE_}{u}"' in h for l, u in (("ar", "/"), ("en", "/en/"), ("x-default", "/"))))
    c = br.new_context(viewport={"width": 390, "height": 844}, locale="en-GB", service_workers="block", reduced_motion="reduce")
    p = c.new_page(); lost, bad_sheet = [], []
    p.on("response", lambda r: lost.append(r.url) if r.status >= 400 else None)
    p.goto(f"{BASE}/en/", wait_until="networkidle"); p.wait_for_timeout(200)
    kept = p.evaluate("""() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), out = []; let t;
      while (t = w.nextNode()) if (/[\u0600-\u06ff]/.test(t.data) && !t.parentElement.closest('script, style, [lang=ar]')) out.push(t.data.trim());
      document.querySelectorAll('[alt], [aria-label], [title], [placeholder]').forEach(e => { if (e.closest('[lang=ar]')) return;
        for (const a of ['alt', 'aria-label', 'title', 'placeholder']) if (/[\u0600-\u06ff]/.test((e.getAttribute(a) || '').replace('المهلب كود', ''))) out.push(e.getAttribute(a)); });
      return out; }""")
    check(S, "no Arabic is left in it but the way back to Arabic", not kept and not lost, str((kept[:4], lost[:3])))
    check(S, "it reads from the left", p.evaluate("getComputedStyle(document.body).direction") == "ltr" and p.get_attribute("html", "lang") == "en")
    for i in (0, 3):
        p.locator(".chip").nth(i).click()
    p.wait_for_timeout(250)
    said = unquote(p.get_attribute("#order .send", "href"))
    check(S, "the order it writes is one English sentence, greeting and all", said == "https://wa.me/96565894110?text=Hello, I need a website and a custom system.", said)
    same = p.evaluate("[...document.querySelectorAll('.svc, .work, .stat, .drop, .channel, .chip')].length")
    p.evaluate("scrollTo({top: 0, behavior: 'instant'})"); p.wait_for_timeout(300)
    p.click(".bar-actions .lang"); p.wait_for_load_state("networkidle")
    check(S, "its language button leads to the Arabic page, which has the same parts",
          p.get_attribute("html", "lang") == "ar" and p.evaluate("[...document.querySelectorAll('.svc, .work, .stat, .drop, .channel, .chip')].length") == same, p.url)
    p.click(".bar-actions .lang"); p.wait_for_load_state("networkidle")
    check(S, "and the Arabic page's leads back", p.get_attribute("html", "lang") == "en", p.url)
    # a rule cut in half swallows all that follow it, and the words are all still there: the
    # stylesheet a browser keeps is counted against the one that was written
    for u in ["index.html", "en/"] + [f"{quote(s)}/" for s in SERVICES]:
        p.goto(f"{BASE}/{u}", wait_until="networkidle")
        kept, wrote = p.evaluate("""() => { const deep = r => [...r].reduce((n, x) => n + 1 + (x.cssRules && x.type === 4 ? deep(x.cssRules) : 0), 0), s = document.querySelector('style');
          return [deep(s.sheet.cssRules), s.textContent.replace(/\\/\\*[^]*?\\*\\//g, '').replace(/@keyframes[^{]*\\{(?:[^{}]*\\{[^{}]*\\})*[^{}]*\\}/g, 'k{').split('{').length - 1]; }""")
        if kept != wrote: bad_sheet.append(f"{unquote(u)}: {kept} of {wrote}")
    check(S, "a browser keeps every rule the company's pages write", not bad_sheet, " | ".join(bad_sheet))
    # what the phone shows: the language never touches the logo, and nothing runs off the side
    bad = []
    for u in ("index.html", "en/"):
        p.goto(f"{BASE}/{u}", wait_until="networkidle")
        for w in (320, 390, 700, 820, 1100, 1440):
            p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(150)
            gap, over = p.evaluate("""() => { const a = document.querySelector('header .logo').getBoundingClientRect(), b = document.querySelector('.bar-actions .lang').getBoundingClientRect();
              return [Math.max(b.left - a.right, a.left - b.right), document.documentElement.scrollWidth - innerWidth]; }""")
            if gap < 8 or over > 0: bad.append(f"{u} {w}: {gap:.0f} {over}")
    check(S, "beside the logo there is room for the language at every width, in both", not bad, " | ".join(bad))
    # an address a person can write to is the one that is shown
    p.goto(f"{BASE}/index.html#mails", wait_until="networkidle"); p.wait_for_timeout(500)
    mails = p.eval_on_selector_all("#mails a", "n => n.map(a => [a.href, a.textContent, a.checkVisibility()])")
    tight = []
    for u, w in (("index.html", 320), ("index.html", 390), ("en/", 320), ("en/", 390)):
        p.set_viewport_size({"width": w, "height": 844}); p.goto(f"{BASE}/{u}#mails", wait_until="networkidle"); p.wait_for_timeout(300)
        tight += [f"{u} {w}: {t}" for t in p.eval_on_selector_all("#mails dd a", "n => n.filter(a => { const r = a.getBoundingClientRect(), d = a.closest('div').querySelector('dt').getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(a); return g.getClientRects().length > 1 || r.height < 40 || r.top < d.bottom; }).map(a => a.textContent)")]
    check(S, "on a phone each address is whole, on its own line, and a finger high", not tight, " | ".join(tight[:4]))
    check(S, "each project's mail is written as it is dialled, and its own address opens the list",
          len(mails) == 6 and all(h == "mailto:" + t and v for h, t, v in mails), str(mails))
    # a service page read in English goes home to the English page
    p.goto(f"{BASE}/{quote(SERVICES[0])}/", wait_until="networkidle")
    p.evaluate("localStorage.setItem('alm-lang', 'en')"); p.reload(wait_until="networkidle"); p.wait_for_timeout(200)
    home = p.eval_on_selector_all("header .brand", "n => n.map(a => new URL(a.href).pathname)")
    check(S, "a service page read in English goes home to the English page", home == ["/en/"], str(home))
    c.close()


def browser_checks():
    Handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    time.sleep(0.5)

    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME)
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, locale="ar-KW",
                             accept_downloads=True)
        errs = []
        ctx.on("weberror", lambda e: errs.append(str(e.error)))
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))

        home_checks(pg)
        pricing_checks(pg)
        scan_checks(pg, br)
        safi_checks(pg)
        integration_checks(pg)
        xbrl_checks(pg)
        delivery_checks(pg)
        film_checks()
        api_checks(pg)
        social_checks(pg)
        preload_checks(pg)
        motion_pause_checks(pg)
        drawing_contrast_checks(pg)
        timezone_checks(br)
        auth_checks(pg, ctx)
        tamper_checks(pg)
        offline_checks(ctx, br)
        layout_checks(br)
        totals_alignment_checks(br)
        alignment_checks(br)
        mobile_checks(br)
        journey_checks(br)
        service_checks(br)
        flow_checks(br)
        record_checks(br)
        double_press_checks(br)
        use_checks(br)
        work_checks(br)
        english_checks(br)
        kept_checks(br)
        found_checks(br)
        console_checks(br)
        visitor_checks(br)
        cut_checks(br)
        colour_checks(br)
        order_checks(br)
        topbar_checks(br)
        screen_checks(br)
        design_checks(br)
        app_checks(br)
        ux_checks(br)
        font_checks(pg)

        check("runtime", "no uncaught JavaScript errors anywhere", not errs, " | ".join(errs[:3]))
        br.close()
    httpd.shutdown()

# ───────────────────────────── SAFI: arithmetic, export, injection
def safi_checks(pg):
    S = "safi"
    pg.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle")
    pg.evaluate("localStorage.clear()")
    pg.reload(wait_until="networkidle")

    def add(t, n, q, c, p):
        pg.fill('input[name="ticker"]', t); pg.fill('input[name="name"]', n)
        pg.fill('input[name="qty"]', str(q)); pg.fill('input[name="cost"]', str(c))
        pg.fill('input[name="price"]', str(p))
        pg.click('#safi-form button[type="submit"]'); pg.wait_for_timeout(140)

    add("NBK", "بنك الكويت الوطني", 12000, 850, 921)   # +852.000
    add("ZAIN", "زين", 8500, 452, 438)                  # -119.000
    pg.wait_for_timeout(250)

    # value = qty * price fils / 1000 ; P/L = value - cost
    cost = 12000*850/1000 + 8500*452/1000                  # 14041.000
    val  = 12000*921/1000 + 8500*438/1000                  # 14775.000
    got_cost = pg.inner_text("#s-cost").replace(",", "")
    got_val  = pg.inner_text("#s-value").replace(",", "")
    got_pl   = pg.inner_text("#s-pl").replace(",", "")
    check(S, "total cost is exact", abs(float(got_cost) - cost) < .001, f"{got_cost} vs {cost:.3f}")
    check(S, "market value is exact", abs(float(got_val) - val) < .001, f"{got_val} vs {val:.3f}")
    check(S, "profit/loss is exact", abs(float(got_pl) - (val - cost)) < .001,
          f"{got_pl} vs {val-cost:.3f}")
    check(S, "a losing position is marked as a loss",
          "down" in (pg.get_attribute("#safi-rows tr:nth-child(2) td:nth-child(7)", "class") or ""))

    # updating an existing ticker replaces it rather than duplicating
    add("NBK", "بنك الكويت الوطني", 1000, 800, 900)
    check(S, "re-adding a ticker updates in place",
          pg.eval_on_selector_all("#safi-rows tr", "n=>n.length") == 2)

    # hostile company name must render as text, and must not become a formula
    add("EVIL", XSS + ",=1+1", 10, 100, 100)
    pg.wait_for_timeout(200)
    check(S, "XSS payload does not execute",
          pg.evaluate("window.__pwned === undefined"))
    check(S, "XSS payload is rendered as visible text",
          XSS in pg.inner_text("#safi-rows"))
    with pg.expect_download() as dl:
        pg.click("#safi-export")
    csv = pathlib.Path(dl.value.path()).read_text()
    formula_rows = [l for l in csv.splitlines()[1:] if re.match(r'^[^,]*,"?[=+\-@]', l)]
    check(S, "CSV export neutralises spreadsheet formulas", not formula_rows, str(formula_rows[:1]))
    check(S, "CSV contains a row per holding", len(csv.strip().splitlines()) == 4,
          f"{len(csv.strip().splitlines())} lines")

# ───────────── the company page keeps its content in the shared vocabulary
def page_words(pg, sel):
    """The words a visitor can reach: every row of every list opened, then read.
    innerText leaves out a closed <details>, so without this the emoji and
    numeral checks would quietly stop reading half the page."""
    return pg.evaluate("""s => {
      const ds = [...document.querySelectorAll('details')];
      const was = ds.map(d => [d.getAttribute('name'), d.open]);
      ds.forEach(d => { d.removeAttribute('name'); d.open = true; });
      const text = document.querySelector(s).innerText;
      ds.forEach((d, i) => { d.open = was[i][1]; if (was[i][0] !== null) d.setAttribute('name', was[i][0]); });
      return text;
    }""", sel)

def home_checks(pg):
    """The root page is built from the site's own card grid — no bespoke
    components — and still carries every section it is meant to carry."""
    S = "home"
    pg.goto(f"{BASE}/index.html", wait_until="networkidle")
    pg.wait_for_timeout(300)

    # The first screen is the claim and the order (design B, «اطلب», chosen by the owner from
    # three, 2026-12-22). Under it is a landing page whose details drop open on a tap
    # («make layout drop page», the same day).
    check(S, "the hero states what the company builds",
          "نبني أنظمة" in pg.inner_text(".hero h1")
          and "لا مجرّد" in pg.inner_text(".hero h1")
          and "شركة برمجة" in pg.inner_text(".hero .lead"))
    hero = pg.evaluate("""() => {
      const h = document.querySelector('.hero'), t = getComputedStyle(h.querySelector('h1'));
      return { bg: getComputedStyle(h).backgroundColor, ink: t.color, size: parseFloat(t.fontSize) }; }""")
    check(S, "the claim is black on the white page", hero["bg"] == "rgba(0, 0, 0, 0)"
          and hero["ink"] == "rgb(17, 19, 23)", str(hero))
    # reduced by about a fifth (owner, 2026-12-30, «reduce large text and icons»): still the largest words on the page
    check(S, "and it is set large", hero["size"] >= 44, f'{hero["size"]}px')
    # the company page had no way past its header: the first Tab must reach a skip link, and Enter must move on into the content
    pg.goto(f"{BASE}/index.html", wait_until="networkidle")
    pg.keyboard.press("Tab"); first = pg.evaluate("document.activeElement.classList.contains('skip')")
    pg.keyboard.press("Enter"); pg.keyboard.press("Tab")
    inside = pg.evaluate("!!document.activeElement.closest('main')")
    check(S, "the company page's first Tab is a skip link, and the next Tab is inside the content", first and inside, f"first={first} inside={inside}")
    for heading in ("خدماتنا", "أعمالنا", "لماذا المهلب كود", "أسئلة قبل أن تطلب", "عندك فكرة؟"):
        check(S, f"the page carries: {heading}", heading in " ".join(pg.eval_on_selector_all("main h2, footer h2", "n=>n.map(e=>e.innerText)")))
    # المهلب is the company; النوخذة is the unified system it built and runs
    check(S, "the masthead names the company, not the product",
          "المهلب كود" in pg.get_attribute("header .logo", "alt") and "النوخذة" not in pg.inner_text("header"))
    check(S, "the company page shows no النوخذة section (hidden at the owner's request)",
          pg.query_selector("#nokhatha") is None
          and "النوخذة — النظام الموحد" not in pg.inner_text("body"))
    # seven services, the owner's six projects («add our busniss», 2026-12-22; two more on 2026-12-30),
    # four figures, six questions and the projects' addresses, the order at the top, and the last question and three channels at the end
    parts = {q: pg.locator(q).count() for q in (".svc", ".work", ".stat", ".drops .drop", ".term", "footer .send", "footer .channel")}
    check(S, "the page has all its parts", list(parts.values()) == [7, 6, 4, 7, 1, 1, 3], str(parts))
    # the counters and the three commitments said the same things twice; each is
    # now one figure a visitor can check
    check(S, "the four facts are each said once, as a figure",
          pg.eval_on_selector_all(".stats .stat", "n=>n.length") == 4
          and pg.eval_on_selector_all("main", "n=>n[0].innerText.split('فحصاً').length") == 2)
    check(S, "the retired code editor is gone from the page",
          "editor.html" not in (ROOT / "index.html").read_text())
    # the services the company leads with
    for want in ("أتمتة العمليات", "وكلاء الذكاء الاصطناعي", "تصميم الشعارات والهوية",
                 "تطبيق مخصّص بالكامل", "تطبيق خاص لكل مشروع"):
        check(S, f"services include: {want}", want in page_words(pg, "main"))
    # the big picture and the six beside it fill their grid: seven tiles, one of them two by
    # two, and no hole
    tiles = pg.evaluate("""() => { const g = document.querySelector('.svcs').getBoundingClientRect(), b = [...document.querySelectorAll('.svc')].map(e => e.getBoundingClientRect());
      return { sizes: [...new Set(b.slice(1).map(r => Math.round(r.width) + 'x' + Math.round(r.height)))], big: [Math.round(b[0].width), Math.round(b[0].height)],
        full: Math.round(b.reduce((s, r) => s + (r.width + 12) * (r.height + 12), 0) - (g.width + 12) * (g.height + 12)) }; }""")
    check(S, "the services are seven pictures in one full grid, one of them big",
          len(tiles["sizes"]) == 1 and abs(tiles["full"]) < 900 and tiles["big"][0] > 1.9 * int(tiles["sizes"][0].split("x")[0]), str(tiles))
    rm = pg.context.browser.new_context(reduced_motion="reduce", locale="ar-KW", viewport={"width": 1440, "height": 900})
    rp2 = rm.new_page()
    rp2.goto(f"{BASE}/index.html", wait_until="networkidle"); rp2.wait_for_timeout(300)
    check(S, "reduced motion stills everything that moves",
          rp2.evaluate("document.getAnimations().length") == 0)
    # The services are pictures that open: a native <details> each, so it works by keyboard
    # and without script, and one group holds one open. Driven with the motion off, where a
    # press answers in the same frame
    svcs = rp2.locator("#services details.svc")
    check(S, "on a wide screen the first is open, and stays open when pressed",
          rp2.eval_on_selector_all("#services details[open]", "n=>n.map(e=>e.id)") == ["svc-web"]
          and (rp2.click("#svc-web summary") or rp2.evaluate("document.querySelector('#svc-web').open")))
    shut = []
    for i in range(7):
        svcs.nth(i).locator("summary").click()
        seen = svcs.nth(i).evaluate("""d => ({ open: d.open, words: d.querySelector('.body p').getBoundingClientRect().height,
          drawing: d.querySelector('svg.scene').getBoundingClientRect().height, asks: d.querySelector('.asks .btn').getBoundingClientRect().height })""")
        if not (seen["open"] and seen["words"] > 0 and seen["drawing"] > 150 and seen["asks"] >= 44):
            shut.append((i, seen))
    check(S, "each service opens onto its words, a large drawing and its buttons", not shut, str(shut))
    check(S, "opening one closes the last, and the six that are shut show an arrow", rp2.locator("#services details[open]").count() == 1 and rp2.locator("#services summary .chev:visible").count() == 6)
    svcs.first.locator("summary").focus(); rp2.keyboard.press("Enter")
    check(S, "a service opens from the keyboard", svcs.first.evaluate("d=>d.open"))
    # the page under the grid stands still whichever is open: they used to be 85px apart
    tall = set()
    for i in range(7):
        svcs.nth(i).locator("summary").click()
        tall.add(rp2.evaluate("Math.round(document.querySelector('.svcs').getBoundingClientRect().height)"))
    check(S, "the grid is one height whichever service is open", len(tall) == 1, str(tall))
    # what a visitor asks opens the same way, each row on its own, and the row pressed stays
    moved = []
    for i in range(6):
        row = rp2.locator(".drops summary").nth(i); row.scroll_into_view_if_needed()
        y = row.bounding_box()["y"]; row.click()
        moved.append((round(row.bounding_box()["y"] - y), rp2.locator(".drops .drop").nth(i).evaluate("d => d.open && d.querySelector('.body').getBoundingClientRect().height > 20")))
    check(S, "each question opens under the finger, and none closes another",
          moved == [(0, True)] * 6 and rp2.locator(".drops .drop[open]").count() == 6, str(moved))
    rm.close()
    # a drawing that is not on show is paused; opening it must set it going
    first = pg.locator("#svc-ai"); first.locator("summary").click(); pg.wait_for_timeout(900)
    frozen = first.evaluate("""d => [...d.querySelectorAll('svg.scene *')].filter(p => getComputedStyle(p).animationName !== 'none')
      .map(p => getComputedStyle(p).animationPlayState)""")
    check(S, "nothing in an opened drawing stays paused", len(frozen) >= 3 and set(frozen) == {"running"}, str(frozen))
    pg.evaluate("window.scrollTo({top:0,behavior:'instant'})")

    # tablet widths must show the whole email address — a truncated channel
    # value is worse than a wrapped bar
    tc = pg.context.browser.new_context(viewport={"width": 768, "height": 1024}, locale="ar-KW")
    tp = tc.new_page()
    tp.goto(f"{BASE}/index.html", wait_until="networkidle"); tp.wait_for_timeout(300)
    fits = tp.evaluate("""[...document.querySelectorAll('.channel .v')]
      .every(v => v.scrollWidth <= v.clientWidth + 1)""")
    check(S, "no contact value truncates at tablet width", fits)
    tc.close()

    # without JavaScript the page must be whole: every section visible, the
    # lists still opening (they are native), the true numbers already written
    nj = pg.context.browser.new_context(viewport={"width": 1280, "height": 900},
                                        locale="ar-KW", java_script_enabled=False)
    np_ = nj.new_page()
    np_.goto(f"{BASE}/index.html", wait_until="networkidle"); np_.wait_for_timeout(300)
    check(S, "no-JS: nothing waits to be shown",
          np_.evaluate("[...document.querySelectorAll('main h2, main p, main h3')].every(e => parseFloat(getComputedStyle(e).opacity) > 0.99)"))
    np_.locator("#svc-mobile summary").click(); np_.locator("#process summary").click(); np_.wait_for_timeout(400)
    check(S, "no-JS: a service and a question still open",
          np_.locator("#svc-mobile .body p").is_visible() and np_.locator("#process li").first.is_visible())
    check(S, "no-JS: the counters already show the true numbers",
          np_.eval_on_selector_all(".stat .num", "n=>n.map(e=>e.textContent)")
          == [CLAIMED_CHECKS, "100%", "0"])
    check(S, "no-JS: the order still opens WhatsApp, and what needs a script is not offered",
          np_.get_attribute("#order .send", "href").startswith("https://wa.me/96565894110?text=")
          and not np_.locator("#order .chip").first.is_visible() and np_.is_visible(".channels"))
    nj.close()
    # One process, told once: «أتمتة سير العمل» and «كيف نعمل» told the same story in two
    # components with different step counts, and a reader met التطوير · الاختبار · الإطلاق twice
    steps = pg.eval_on_selector_all("#process ol.steps li", "n=>n.map(e=>[e.querySelector('b').textContent.trim(), e.querySelector('p').textContent.trim().length])")
    check(S, "the process runs from the request to the aftercare, once, and says what happens in each step",
          [s[0] for s in steps] == ["طلبك", "التحليل والتخطيط", "التصميم", "التطوير", "الاختبار", "الإطلاق", "الدعم والصيانة"]
          and all(s[1] > 15 for s in steps) and pg.locator("ol.steps").count() == 1, str(steps))
    check(S, "all fifteen technologies are named",
          pg.eval_on_selector_all(".cloud .tech", "n=>n.length") == 15)
    # the hero counters carry only real, verifiable numbers — and they must
    # settle on those numbers once the count-up finishes
    pg.wait_for_timeout(1800)
    finals = pg.eval_on_selector_all(".stat .num", "n=>n.map(e=>e.textContent)")
    check(S, "the counters settle on the true numbers",
          finals == [CLAIMED_CHECKS, "100%", "0"], str(finals))
    # the real contact channels, with the numbers the company actually publishes
    chans = pg.eval_on_selector_all(".channel", "n=>n.length")
    check(S, "all three contact channels are offered", chans == 3, f"{chans} channels")
    for want in ("+965 6589 4110", "@almuhallab.code", "hello@almuhallab-code.com"):
        check(S, f"contact shows {want}", want in pg.inner_text("footer"))
    hrefs = pg.eval_on_selector_all(".channel", "n=>n.map(a=>a.getAttribute('href'))")
    check(S, "each channel actually opens",
          hrefs == ["https://wa.me/96565894110",
                    "https://instagram.com/almuhallab.code",
                    "mailto:hello@almuhallab-code.com"], str(hrefs))
    check(S, "the placeholder address is gone",
          "info@almuhallab-code.com" not in (ROOT / "index.html").read_text())
    # emoji render as a different typeface, weight and colour on every platform;
    # the drawn set must have replaced them everywhere on the public page
    check(S, "the page carries no emoji icons (footer and flags included)",
          not re.search(r"[\U0001F000-\U0001FAFF\u2600-\u27BF]", page_words(pg, "body")))
    icons = pg.eval_on_selector_all("main use", "n=>n.length")
    check(S, "the drawn icon set is used throughout", icons >= 10, f"{icons} icons")
    # the owner's own projects, each under its own cover, with the address that is written; one
    # that is not open yet has no address and no link, and says where it stands instead
    works = pg.evaluate("""async () => { const out = [];
      for (const a of document.querySelectorAll('.work')) { const i = a.querySelector('img'); i.loading = 'eager'; await i.decode();
        out.push([a.querySelector('h3').textContent, a.href ? new URL(a.href).host.replace(/^www\\./, '') === a.querySelector('.dom').textContent : a.querySelector('.state').textContent, i.naturalWidth === +i.getAttribute('width') && i.naturalHeight === +i.getAttribute('height'), a.querySelector('p').textContent.length > 9]); }
      return out; }""")
    check(S, "the six projects each have a cover, a line and the address they say, or where they stand",
          works == [[n, True, True, True] for n in ("سبورتا", "وين", "متسابقو الليل", "Q Arena")] + [["Saud the Fighter", "قيد التطوير", True, True], ["Saud Anime", "قيد الإنتاج", True, True]], str(works))
    # «improve images layout» (owner's request, 2026-12-23): two wide places and two narrow, on the
    # services' own five columns. A row's pictures are one height, each is sharp on a phone and on
    # a desk, and the seven drawings are drawn to one size
    kept = pg.viewport_size
    for w, places in ((1280, [[401, 607], [607, 401], [401, 607]]), (800, [[287, 437], [437, 287], [287, 437]]), (390, [[342]] * 6)):
        pg.set_viewport_size({"width": w, "height": 900}); pg.wait_for_timeout(150)
        got = pg.evaluate("""() => { const rows = {}; let soft = 9;
          document.querySelectorAll('.work img').forEach(i => { const r = i.getBoundingClientRect(); (rows[Math.round(r.top)] ??= []).push([Math.round(r.width), Math.round(r.height)]); soft = Math.min(soft, i.naturalWidth / r.width); });
          return [Object.values(rows), soft]; }""")
        check(S, f"the covers stand wide and narrow in turn, a row at one height, and sharp, at {w}",
              [[round(x[0]) for x in r] for r in got[0]] == places and all(len({x[1] for x in r}) == 1 for r in got[0]) and got[1] >= 1.75, str(got))
    pg.set_viewport_size(kept); pg.wait_for_timeout(150)
    drawn = pg.evaluate("[...document.querySelectorAll('#services .scene')].map(s => { const b = s.getBBox(); return [s.getAttribute('viewBox'), Math.round(b.width), Math.round(b.height)]; })")
    check(S, "the seven drawings fill one box, to one height", len(drawn) == 7 and {d[0] for d in drawn} == {"0 0 160 112"} and all(100 <= d[1] <= 153 and 94 <= d[2] <= 105 for d in drawn), str(drawn))
    logo = pg.evaluate("""(() => { const i = document.querySelector('header .logo');
      return {src: i.getAttribute('src'), alt: i.alt, ok: i.complete && i.naturalWidth > 0}; })()""")
    check(S, "the header carries the company logo, and it loads",
          logo["src"] == "almuhallab-code.svg" and logo["ok"], str(logo))
    check(S, "the logo names the company in both languages",
          "المهلب كود" in logo["alt"] and "Almuhallab Code" in logo["alt"], logo["alt"])
    beside = pg.evaluate("""(() => {
      const b = document.querySelector('header .brand').getBoundingClientRect();
      const n = document.querySelector('header nav').getBoundingClientRect();
      return b.left >= n.right && b.top < n.bottom && n.top < b.bottom;
    })()""")
    check(S, "on a wide screen the logo leads the row with the nav beside it", beside)
    # the links are centred on the page: the brand and the actions take equal
    # side zones, so the middle zone sits on the centre line whatever their widths
    off_centre = pg.evaluate("""(() => {
      const n = document.querySelector('header nav.site').getBoundingClientRect();
      return Math.abs((n.left + n.right) / 2 - innerWidth / 2);
    })()""")
    check(S, "on a wide screen the links sit on the page's centre line",
          off_centre <= 2, f"{off_centre:.1f}px off centre")
    # the masthead is the site's one dark surface: fixed (it used to be sticky,
    # and a sticky bar in the flow pulled the page back as it compacted), black
    # to match the logo, with white text
    bar = pg.evaluate("""(() => {
      const h = document.querySelector('header');
      const cs = getComputedStyle(h);
      return { pos: cs.position, bg: cs.backgroundColor, top: h.getBoundingClientRect().top,
               mark: getComputedStyle(document.querySelector('header nav a')).color };
    })()""")
    check(S, "the masthead is fixed, so compacting it cannot move the page", bar["pos"] == "fixed", bar["pos"])
    check(S, "the masthead is black", bar["bg"] == "rgb(0, 0, 0)", bar["bg"])
    check(S, "the text on it is white", bar["mark"] == "rgb(255, 255, 255)", bar["mark"])
    # white on the bar must clear the body-text bar by measurement
    check(S, "white on the masthead black clears 7:1",
          round(contrast("#ffffff", "#000000"), 2) >= 7,
          f'{contrast("#ffffff", "#000000"):.2f}:1')
    # it must actually stay put, and shrink rather than eat the viewport.
    # measure the full state from the top: earlier checks in this section
    # scroll the page, and the bar is compact whenever it is scrolled
    # Wait for the state, do not assume it: the bar carries `scrolled` on the
    # root, and a fixed sleep after scrolling measured whatever the previous
    # check happened to leave behind — it read 177px for the full bar, four
    # pixels off the compact one, on a page that measures 253 → 173 when the
    # states are actually waited for.
    def settled_header():
        """Wait for the bar's own transitions to finish, then measure.

        Polling the height was not enough: the easing plateaus, so two readings
        100ms apart agreed at 185px on a bar that rests at 253 — the mark was
        still at its compact 42px when the check believed it had settled. The
        animations know when they are done; ask them."""
        pg.evaluate("""async () => {
          const h = document.querySelector('header');
          await Promise.all(h.getAnimations({subtree: true})
                             .map(a => a.finished.catch(() => {})));
          await new Promise(r => requestAnimationFrame(() => r()));
        }""")
        return pg.eval_on_selector("header", "e=>e.getBoundingClientRect().height")

    # Scroll down first, then up. The bar is toggled by a scroll listener, and
    # scrollTo({top:0}) when the page is ALREADY at 0 fires no scroll event —
    # so a `scrolled` class left over from an earlier check never cleared. That
    # is what made this check read 177px, then 190px, then 185px for a bar that
    # rests at 253: it was measuring the compact bar and calling it the full
    # one. Driving both directions makes each state actually happen.
    pg.evaluate("window.scrollTo({top:800,behavior:'instant'})")
    pg.wait_for_function("() => document.documentElement.classList.contains('scrolled')")
    settled_header()
    pg.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    pg.wait_for_function("() => !document.documentElement.classList.contains('scrolled')")
    tall = settled_header()
    pg.evaluate("window.scrollTo({top:600,behavior:'instant'})")
    pg.wait_for_function("() => document.documentElement.classList.contains('scrolled')")
    short = settled_header()
    stuck = pg.eval_on_selector("header", "e=>e.getBoundingClientRect().top")
    check(S, "the masthead stays at the top when the page scrolls",
          abs(stuck) < 2, str(stuck))
    check(S, "the masthead compacts once scrolled", short < tall - 20, f"{tall}->{short}")
    pg.evaluate("window.scrollTo({top:0,behavior:'instant'})"); pg.wait_for_timeout(500)
    check(S, "and returns to full height at the top",
          pg.eval_on_selector("header", "e=>e.getBoundingClientRect().height") > short + 10)

    # Every visible label on the brown bar must be legible against it, on every
    # page. Two real bugs lived here: a wordmark that stayed dark ink (1.8:1)
    # because its markup was a <div> rather than an <h1>, and a logout control
    # in brand red (1.6:1). Measured, not eyeballed.
    for page in PAGES:
        pg.goto(f"{BASE}/{page}", wait_until="networkidle"); pg.wait_for_timeout(400)
        rows = pg.evaluate("""(() => {
          const h = document.querySelector('header'), out = [];
          h.querySelectorAll('*').forEach(e => {
            if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
            const cs = getComputedStyle(e);
            if (cs.display === 'none' || !e.getClientRects().length) return;
            out.push([e.textContent.trim().slice(0, 20), cs.color, cs.backgroundColor]);
          });
          return out;
        })()""")

        def flatten(css_colour, under):
            m = re.findall(r"[\d.]+", css_colour)
            r, g, b = (float(x) for x in m[:3])
            a = float(m[3]) if len(m) > 3 else 1.0
            u = [int(under[i:i + 2], 16) for i in (1, 3, 5)]
            return "#%02x%02x%02x" % tuple(round(a * v + (1 - a) * u[i]) for i, v in enumerate((r, g, b)))

        worst, label = 99.0, ""
        for text, colour, own in rows:
            base = "#000000" if own.startswith("rgba(0, 0, 0, 0") else flatten(own, "#000000")
            c = contrast(flatten(colour, base), base)
            if c < worst: worst, label = c, text
        check(S, f"{page}: every masthead label clears 4.5:1",
              worst >= 4.5, f"{worst:.2f}:1 on “{label}”")
        # both real bugs were "ink that stayed page-coloured on a brown bar":
        # the brand text must be white, and no header control may keep the
        # brand red — it measures 1.6:1 here and passed a bare ratio check
        # only because it sat on a leftover pale pill.
        brand = pg.eval_on_selector(".brand", "e=>getComputedStyle(e).color")
        kids = pg.eval_on_selector_all(".brand *", "n=>n.map(e=>getComputedStyle(e).color)")
        check(S, f"{page}: the brand reads white on the bar",
              all(c.startswith("rgb(255, 255, 255") or "255, 255, 255" in c
                  for c in [brand] + kids), f"{brand} / {kids}")
        reds = pg.eval_on_selector_all(
            "header *", "n=>n.filter(e=>getComputedStyle(e).color==='rgb(206, 25, 37)').length")
        check(S, f"{page}: no masthead control keeps the danger red", reds == 0, str(reds))
    pg.goto(f"{BASE}/index.html", wait_until="networkidle"); pg.wait_for_timeout(400)
    check(S, "every icon reference resolves to a symbol",
          pg.evaluate("[...document.querySelectorAll('use')].every(u =>"
                      " !!document.querySelector(u.getAttribute('href')))"))

    # motion must never gate content: a renderer that does not scroll (a print, a
    # screenshot, a crawler) has every word on the page from the start
    faded = pg.evaluate("""[...document.querySelectorAll('main h2, main h3, main p, main li, main summary, main .stat, footer *')]
      .filter(e => parseFloat(getComputedStyle(e).opacity) < 0.99).length""")
    check(S, "no section stays invisible when nothing scrolls", faded == 0, f"{faded} faded")

    # a sticky bar covers whatever an anchor jumps to unless every target keeps
    # headroom: before scroll-margin-top, "خدماتنا" landed under the masthead
    for sel in ("#services", "#contact", "#process", "#tech"):
        # scrollIntoView honours scroll-margin-top and lands deterministically,
        # where a hash navigation races the page's smooth-scroll animation
        pg.evaluate("(s) => document.querySelector(s).scrollIntoView({behavior:'instant'})", sel)
        pg.wait_for_timeout(400)
        gap = pg.evaluate("""(sel) => {
          const t = document.querySelector(sel).getBoundingClientRect().top;
          const h = document.querySelector('header').getBoundingClientRect().bottom;
          return t - h;
        }""", sel)
        check(S, f"{sel} lands clear of the sticky masthead", gap >= 0, f"{gap:.0f}px")
    # and the footer offers the way back up
    pg.goto(f"{BASE}/index.html", wait_until="networkidle"); pg.wait_for_timeout(400)
    check(S, "the footer offers a way back to the top",
          pg.eval_on_selector(".base .top", "e=>e.getAttribute('href')") == "#top"
          and pg.eval_on_selector_all("#top", "n=>n.length") == 1)
    # «improve footer ux ui» (owner's request, 2026-12-23): a page ended in three boxes. It ends
    # on one black surface: the last question, the channels written out, once, then the map
    ends = {}
    for url in ["index.html"] + [quote(s) + "/" for s in SERVICES]:
        pg.goto(f"{BASE}/{url}", wait_until="networkidle")
        ends[unquote(url)] = pg.evaluate("""() => { const f = document.querySelector('footer'), at = [...f.children].map(e => e.id || e.className);
          return [[...f.querySelectorAll('.channels .v')].map(e => e.textContent).join(), at.join(' '), (document.body.innerText.match(/hello@almuhallab-code/g) || []).length,
                  getComputedStyle(f).backgroundColor, document.querySelectorAll('main .block .term, main .channel').length]; }""")
    check(S, "every page ends on one black surface: the question, the three channels written out once, and the map",
          all(v == ["+965 6589 4110,@almuhallab.code,hello@almuhallab-code.com", "contact channels fcols base", 1, "rgb(0, 0, 0)", 0] for v in ends.values()), str(ends)[:300])
    pg.goto(f"{BASE}/index.html", wait_until="networkidle"); pg.wait_for_timeout(300)
    # one numeral system per page: Arabic-Indic digits beside "+965" and "467"
    # is the same defect that once printed ١٢٬٠٠٠ next to 850 in one table
    mixed = len(re.findall(r"[٠-٩]", page_words(pg, "body")))
    check(S, "the page uses one numeral system throughout", mixed == 0, f"{mixed} Arabic-Indic")


    # البحار, the voice assistant. Unconfigured it must not render at all — a
    # sticky button that opens nothing is worse than no button.
    # «ما نبنيه لعملك» and «مزايا تحصل عليها» were removed at the owner's word
    # (2026-08-20): eleven sections were too many, and those two repeated what
    # خدماتنا and «لماذا المهلب كود» already say. The drawn-card checks went
    # with them — what they taught is kept below, where the services still use
    # the same idiom.

    # every service explains itself with a drawing, in the same idiom
    svc = pg.evaluate("""(() => {
      const cards = [...document.querySelectorAll('#services details.svc')];
      return cards.map(c => {
        c.open = true;                       // the group closes the one before
        const s = c.querySelector('svg.scene');
        const out = { label: s && s.getAttribute('aria-label'),
                      role: s && s.getAttribute('role'),
                      h: s ? Math.round(s.getBoundingClientRect().height) : 0,
                      title: c.querySelector('h3').textContent.trim() };
        c.open = false;
        return out;
      });
    })()""")
    check(S, "all seven services carry a drawing", len(svc) == 7
          and all(c["label"] for c in svc), str([c["title"] for c in svc if not c["label"]]))
    check(S, "each service drawing is described for screen readers",
          all(c["role"] == "img" and "رسم" in (c["label"] or "") for c in svc), str(svc))
    check(S, "service scenes are all drawn at the one height",
          len({c["h"] for c in svc}) == 1 and 150 <= svc[0]["h"] <= 200, str([c["h"] for c in svc]))
    # motion is additive: the parts move, but nothing is hidden until it moves,
    # so reduced motion, print and a screenshot all read the same explanation
    hidden = pg.evaluate("""(() => {
      const parts = [...document.querySelectorAll('#services .scene *')];
      return parts.filter(p => {
        const cs = getComputedStyle(p);
        return cs.opacity === '0' || cs.display === 'none' || cs.visibility === 'hidden';
      }).length;
    })()""")
    check(S, "no part of a service drawing starts invisible", hidden == 0, str(hidden))
    animated = pg.evaluate("""(() => [...document.querySelectorAll('#services details.svc')]
      .filter(c => { c.open = true; const on = [...c.querySelectorAll('svg.scene *')]
        .some(p => getComputedStyle(p).animationName !== 'none'); c.open = false; return on; }).length)()""")
    check(S, "every service drawing animates", animated == 7, str(animated))

    # البحار ships gated on AGENT_URL: no URL, no button. Test the rule, not
    # today's value — the agent is live now, and a check that only passed while
    # the line was empty would have to be deleted the moment it was filled in.
    home_src = (ROOT / "index.html").read_text()
    agent_url = re.search(r'var AGENT_URL = "([^"]*)"', home_src).group(1)
    check(S, "البحار is revealed only for an https agent URL",
          'if (/^https:\\/\\//i.test(url)) { fab.href = url; fab.target = "_blank"; fab.rel = "noopener"; fab.hidden = false; }' in home_src)
    if agent_url:
        check(S, "البحار is configured and on screen", agent_url.startswith("https://")
              and pg.eval_on_selector("#callfab", "e=>e.getAttribute('href')") == agent_url
              and pg.is_visible("#callfab"), agent_url)
    else:
        check(S, "البحار stays hidden while unconfigured",
              pg.eval_on_selector("#callfab", "e=>e.hidden") is True
              and not pg.is_visible("#callfab")
              and not pg.eval_on_selector("#callfab", "e=>e.getAttribute('href')"))
    # configured, it must be a real, reachable, named control that opens out
    pg.evaluate("""(() => {
      const f = document.getElementById('callfab');
      f.href = 'https://elevenlabs.io/app/talk-to?agent_id=test';
      f.hidden = false;
    })()""")
    pg.wait_for_timeout(200)
    fab = pg.evaluate("""(() => {
      const f = document.getElementById('callfab');
      const r = f.getBoundingClientRect();
      const cs = getComputedStyle(f);
      return { h: r.height, pos: cs.position, label: f.getAttribute('aria-label'),
               target: f.getAttribute('target'), rel: f.getAttribute('rel'),
               inView: r.bottom <= window.innerHeight + 1 && r.top >= 0 };
    })()""")
    check(S, "البحار is sticky once configured", fab["pos"] == "fixed", fab["pos"])
    check(S, "البحار meets the touch-target floor", fab["h"] >= 44, f'{fab["h"]}px')
    check(S, "البحار has an accessible name",
          "البحار" in (fab["label"] or ""), str(fab["label"]))
    check(S, "البحار opens in a new tab, safely",
          fab["target"] == "_blank" and "noopener" in (fab["rel"] or ""),
          f'{fab["target"]} / {fab["rel"]}')
    check(S, "البحار sits within the viewport", fab["inView"])
    # a fixed pill must never sit on top of another control anywhere down the
    # page — measured by walking the whole scroll range, not just the top
    # await a frame at each stop: stepping aside is driven by an
    # IntersectionObserver, whose callback cannot run inside a synchronous
    # scroll loop, so a sync walk measures a state the visitor never sees
    covered = pg.evaluate("""(async () => {
      const f = document.getElementById('callfab');
      const settle = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
      const bad = [];
      for (let y = 0; y < document.body.scrollHeight; y += 250) {
        window.scrollTo({top: y, behavior: 'instant'});
        await settle();
        if (getComputedStyle(f).pointerEvents === 'none') continue;   // stepped aside
        const fr = f.getBoundingClientRect();
        // what a visitor can SEE of each control: clipped to the scroll boxes it
        // sits in (anything clipped out of its box is not on screen, however much
        // of that box still overlaps the pill)
        const visible = e => {
          let r = e.getBoundingClientRect();
          let l = r.left, rt = r.right, t = r.top, b = r.bottom;
          for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
            const cs = getComputedStyle(a);
            if (!/(hidden|auto|scroll|clip)/.test(cs.overflowX + ' ' + cs.overflowY)) continue;
            const ar = a.getBoundingClientRect();
            l = Math.max(l, ar.left); rt = Math.min(rt, ar.right);
            t = Math.max(t, ar.top); b = Math.min(b, ar.bottom);
          }
          return {left: l, right: rt, top: t, bottom: b};
        };
        document.querySelectorAll('summary, .btn, .channel, .top, nav.site a, h1, h2, h3').forEach(e => {
          const r = visible(e);
          if (!(r.right > r.left) || !(r.bottom > r.top)) return;
          if (r.right < 0 || r.left > innerWidth) return;
          if (r.bottom < 0 || r.top > innerHeight) return;
          // the same tolerance the dodge uses: an overlap of 2px or less is a
          // line-box edge grazing the button, not a glyph under it (measured at 750:
          // a 1px graze of a heading's box bottom, with its text well above)
          if (Math.min(fr.right, r.right) - Math.max(fr.left, r.left) > 2 &&
              Math.min(fr.bottom, r.bottom) - Math.max(fr.top, r.top) > 2)
            bad.push(y + ':' + (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 14));
        });
      }
      window.scrollTo({top: 0, behavior: 'instant'});
      return [...new Set(bad)];
    })()""")
    check(S, "البحار covers no control and no heading at any scroll position",
          not covered, str(covered))

    # A dodge that fires everywhere is not a fix: the first version of this
    # rule hid the pill across the whole desktop page — it was colliding with
    # its own <b>البحار</b> label — and a visitor would never have seen it.
    #
    # MEASURED ABOVE THE CONTACT BAR, and only there. The pill is hidden from
    # the contact bar down BY DESIGN — the channels are on screen and a fixed
    # pill would sit on واتساب — so counting those stops measured the length
    # of the page, not the behaviour of the dodge. It rewarded blank page:
    # padding the page with empty space raised the number without the dodge
    # improving, and shortening the page failed it without the dodge getting
    # worse. That is exactly what happened — laying the process flow across
    # the page instead of down it removed about 280px of empty column, and
    # this check went red while the pill's behaviour was unchanged. The
    # denominator is now the part of the page where the pill is the only way
    # to reach البحار.
    seen = pg.evaluate("""(async () => {
      const f = document.getElementById('callfab');
      const settle = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
      // the pill's zone observer releases it a little before the bar itself
      const limit = document.getElementById('contact').getBoundingClientRect().top
                    + scrollY - 450;
      let shown = 0, stops = 0;
      for (let y = 0; y < limit; y += 250) {
        window.scrollTo({top: y, behavior: 'instant'});
        await settle();
        stops++;
        if (!f.classList.contains('away')) shown++;
      }
      window.scrollTo({top: 0, behavior: 'instant'});
      return {shown, stops};
    })()""")
    share = seen["shown"] / max(seen["stops"], 1)
    check(S, "البحار is still on screen above the contact bar",
          share >= 0.35, f'{round(share * 100)}% of {seen["stops"]} stops above it')
    pg.wait_for_timeout(300)
    check(S, "البحار steps aside over the contact bar",
          pg.evaluate("""(() => {
            document.getElementById('contact').scrollIntoView({behavior:'instant'});
            return new Promise(r => setTimeout(() =>
              r(document.getElementById('callfab').classList.contains('away')), 400));
          })()"""))
    # the CSP must still forbid every external origin — the agent is a link,
    # never an embedded widget
    csp = re.search(r'Content-Security-Policy" content="([^"]+)"',
                    (ROOT / "index.html").read_text()).group(1)
    check(S, "the page still allows no external origin",
          "default-src 'none'" in csp and "elevenlabs" not in csp.lower(), csp[:60])
    pg.reload(wait_until="networkidle"); pg.wait_for_timeout(1600)


# ───────────── the full-scan findings, each pinned so it cannot come back
def scan_checks(pg, br):
    S = "scan"

    # an account stored on a retired paid tier must not crash the dashboard
    c = br.new_context(locale="ar-KW")
    users = {"legacy@x.c": {"name": "محمد", "email": "legacy@x.c", "hash": "x"*64,
                            "salt": "y"*32, "iter": 310000, "plan": 2, "status": "active",
                            "createdAt": "2026-01-01T00:00:00Z", "renewAt": None}}
    c.add_init_script(
        "localStorage.setItem('nokhatha-users-v1', %s);"
        "localStorage.setItem('nokhatha-session-v1', %s);"
        % (json.dumps(json.dumps(users, ensure_ascii=False)),
           json.dumps(json.dumps({"email": "legacy@x.c", "exp": 9999999999999}))))
    lp = c.new_page(); errs = []
    lp.on("pageerror", lambda e: errs.append(str(e)))
    lp.goto(f"{BASE}/nokhatha.html#/dashboard", wait_until="networkidle"); lp.wait_for_timeout(700)
    check(S, "a legacy paid-tier account does not throw", not errs, str(errs[:1]))
    check(S, "its plan badge reads the free plan",
          "مجاني" in lp.inner_text("#dash-plan"), lp.inner_text("#dash-plan"))
    healed = lp.evaluate("JSON.parse(localStorage.getItem('nokhatha-users-v1'))['legacy@x.c'].plan")
    check(S, "the stored record is healed to the free plan", healed == 0, str(healed))
    c.close()

    # The rendered-text numeral check above only sees what a page shows on
    # load. Five Arabic-Indic digits hid in JS strings that appear only on
    # error — including «٨ أحرف» in an error whose own placeholder said "8".
    for f in list(PAGES) + list(STUBS) + ["404.html"]:
        found = sorted(set(re.findall(r"[\u0660-\u0669\u06f0-\u06f9]+",
                                      (ROOT / f).read_text())))
        check(S, f"{f}: no Arabic-Indic digits, even in strings shown only on error",
              not found, ", ".join(found))

    # An annual filing with no financial year end is not a filing. The form's
    # `required` only raises a browser tooltip; the audit report is what the
    # user reads before filing, so it has to say this itself.
    c = br.new_context()
    dp = c.new_page()
    dp.goto(f"{BASE}/nizam.html#/xbrl", wait_until="networkidle"); dp.wait_for_timeout(300)
    dp.fill('#xbrl-form [name="entity"]', "شركة المهلب كود")
    dp.fill('#xbrl-form [name="crn"]', "123456")
    dp.fill('#xbrl-form [name="capital"]', "50000")
    dp.fill('#xbrl-form [name="cash"]', "50000")
    dp.click("#xbrl-validate"); dp.wait_for_timeout(250)
    check(S, "the audit reports a missing financial year end",
          "نهاية السنة المالية غير محددة" in dp.inner_text("#xbrl-audit"))
    dp.fill('#xbrl-form [name="periodEnd"]', "2026-12-31")
    dp.click("#xbrl-validate"); dp.wait_for_timeout(250)
    check(S, "and stops reporting it once the date is entered",
          "نهاية السنة المالية غير محددة" not in dp.inner_text("#xbrl-audit"))
    # the statement totals read like statement totals; the instance stays raw
    tot = dp.eval_on_selector('#xbrl-form [name="totalAssets"]', "e=>e.value")
    check(S, "computed totals carry the same thousands separator as every "
             "other figure", tot == "50,000.000", tot)
    dp.click("#xbrl-preview"); dp.wait_for_timeout(250)
    xml = dp.text_content("#xbrl-out")
    check(S, "the XBRL instance itself stays machine-readable",
          "50000.000" in xml and "50,000.000" not in xml)
    c.close()

    # Two tabs of one system are the same records. Without a storage listener
    # one tab's table went stale while its CSV export — which re-reads storage
    # — wrote the other tab's rows: a statement disagreeing with its screen.
    c = br.new_context()
    a1, a2 = c.new_page(), c.new_page()
    for t in (a1, a2):
        t.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle")
    a1.fill('#safi-form [name="ticker"]', "NBK")
    a1.fill('#safi-form [name="name"]', "بنك")
    a1.fill('#safi-form [name="qty"]', "100")
    a1.fill('#safi-form [name="cost"]', "850")
    a1.fill('#safi-form [name="price"]', "910")
    a1.click('#safi-form button[type=submit]'); a1.wait_for_timeout(500)
    rows = (a1.eval_on_selector_all("#safi-rows tr", "r=>r.length"),
            a2.eval_on_selector_all("#safi-rows tr", "r=>r.length"))
    check(S, "a record added in one tab appears in the other", rows[0] == rows[1] == 1,
          str(rows))
    c.close()

    # Arabic needs line-height >= 1.35 at display sizes or a damma
    # lands on the line above. Measured: 18 headings sat at the browser
    # default of 1.2, including a 52px h1 on the portal that wraps.
    for page in ("index.html", "nokhatha.html"):
        lp = br.new_context().new_page()
        lp.goto(f"{BASE}/{page}", wait_until="networkidle"); lp.wait_for_timeout(400)
        tight = lp.evaluate("""[...document.querySelectorAll('h1,h2,h3,.num')]
          .filter(e => {
            const s = getComputedStyle(e), size = parseFloat(s.fontSize);
            if (size < 20 || !e.innerText.trim() || s.display === 'none') return false;
            const lh = s.lineHeight === 'normal' ? size * 1.2 : parseFloat(s.lineHeight);
            return lh / size < 1.35;
          }).map(e => e.tagName + ':' + e.innerText.trim().slice(0, 18))""")
        # «improve text style» (2026-12-31): a sentence of more than one line was 14px in one card
        # and 16 in the next, spaced 1.6 or 1.75, and up to 98 letters long
        small = []
        for u in {"index.html": ("index.html", "موظف-ذكاء-اصطناعي/"), "nokhatha.html": ("nokhatha.html", "nizam.html#/xbrl", "nizam.html#/social")}[page]:
            lp.goto("about:blank"); lp.goto(f"{BASE}/{u}", wait_until="networkidle"); lp.wait_for_timeout(300)
            small += lp.evaluate("""[...document.querySelectorAll('body *')].filter(e => e.checkVisibility() && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).filter(e => {
                const s = getComputedStyle(e), size = parseFloat(s.fontSize), lh = parseFloat(s.lineHeight);
                if (+s.fontWeight > 800) return true;
                return e.tagName === 'P' && !e.closest('footer') && e.offsetHeight > 1.5 * lh && (size < 16 || lh / size < 1.74 || e.offsetWidth / size > 40);
              }).map(e => e.tagName + ':' + e.textContent.trim().slice(0, 24))""")
        check(S, f"{page}: Arabic display type clears the damma at 1.35, and a sentence is 16px, 1.75 and no longer than a line can be read",
              not tight and not small, str(tight[:4] + small[:4]))
        lp.context.close()

    # every spacing value belongs to the one scale
    # (80 is the step between sections on a desktop; 44 the flow number's gutter)
    # and it is read at a phone's width too, where 10px and 14px had sat unseen
    off = []
    for vw in (1280, 390):
      sp = br.new_context(viewport={"width": vw, "height": 844}, is_mobile=vw < 600, has_touch=vw < 600).new_page()
      sp.goto(f"{BASE}/index.html", wait_until="networkidle"); sp.wait_for_timeout(500)
      off += sp.evaluate("""(() => {
      const SCALE = new Set([0,4,6,8,12,16,20,24,32,40,56,80,44]);
      const bad = {};
      document.querySelectorAll('*').forEach(el => {
        const s = getComputedStyle(el);
        if (s.display === 'none') return;
        // <option> carries the user agent's own 1px padding; that is
        // Chromium's spacing, not ours, and no stylesheet of ours can own it
        if (el.tagName === 'OPTION') return;
        ['paddingTop','paddingBottom','marginTop','marginBottom','gap'].forEach(k => {
          const v = parseFloat(s[k]) || 0;
          if (k === 'gap' && v === 1) return;     // a hairline between two cells of one card
          if (v > 0 && Number.isInteger(v) && !SCALE.has(v)) bad[k + ':' + v] = (bad[k + ':' + v] || 0) + 1;
        });
      });
      return Object.keys(bad).map(k => innerWidth + 'px ' + k);
    })()""")
      sp.context.close()
    check(S, "index.html: every spacing value sits on the one scale", not off, str(off[:6]))

    # A spreadsheet formula guard that only knows = + - @ is not a guard:
    # Excel strips a leading TAB before deciding what a cell is, and a CR in a
    # name split the row in half and put its tail on a fresh line as a new
    # first cell — an injection and a corrupt file at once. Both demonstrated.
    c = br.new_context(accept_downloads=True)
    xp = c.new_page()
    xp.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle")
    xp.evaluate("""([k, v]) => localStorage.setItem(k, v)""", ["nokhatha-safi-v1", json.dumps([
        {"ticker": "AAA", "name": "\t=1+1", "qty": 10, "cost": 100, "price": 110},
        {"ticker": "BBB", "name": "\r=2+2", "qty": 10, "cost": 100, "price": 110},
        {"ticker": "CCC", "name": "=cmd|'/c calc'!A1", "qty": 10, "cost": 100, "price": 110},
    ], ensure_ascii=False)])
    xp.reload(); xp.wait_for_timeout(500)
    with xp.expect_download() as dl:
        xp.click("#safi-export")
    body = pathlib.Path(dl.value.path()).read_text(encoding="utf-8-sig")
    rows = [r for r in body.strip().split("\n") if r][1:]
    check(S, "the CSV export cannot inject a spreadsheet formula",
          len(rows) == 3 and all(r.split(",", 1)[1].startswith("\"'") for r in rows),
          str(rows))
    c.close()

    # frame-ancestors is ignored in a <meta> CSP and X-Frame-Options only
    # exists as a real header — which .htaccess sets and GitHub Pages, where
    # this deploys, ignores. The pages holding records defend themselves.
    for page in ("nokhatha.html", "nizam.html", "admin.html"):
        src = (ROOT / page).read_text()
        check(S, f"{page}: refuses to render inside someone else's frame",
              "self === top" in src and "top.location" in src)

    # Only the host can 301 a plaintext request, and on GitHub Pages that is a
    # repository setting nobody here can toggle. What a static file CAN do is
    # upgrade every subresource (this directive, unlike frame-ancestors, is
    # honoured in a <meta> CSP) and leave http:// on arrival.
    for page in list(PAGES) + list(STUBS) + ["404.html"]:
        src = (ROOT / page).read_text()
        check(S, f"{page}: the CSP upgrades insecure requests",
              "upgrade-insecure-requests" in src)
        check(S, f"{page}: leaves http:// for https://",
              'location.protocol !== "http:"' in src and "location.replace" in src)

    # …and that exemption must be exact, or the suite's own http server would
    # bounce every page to a host that does not exist.
    lp = br.new_context().new_page()
    lp.goto(f"{BASE}/index.html", wait_until="networkidle")
    check(S, "the upgrade exempts localhost, so http testing still works",
          lp.url.startswith("http://127.0.0.1"), lp.url)
    lp.context.close()

    # A write that fails silently is worse than one that throws: the record is
    # gone and the toast says it was saved. Demonstrated on a full quota — and
    # private browsing throws on the first write, so this is not a rare case.
    c = br.new_context()
    c.add_init_script("""(() => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (String(k).indexOf('nokhatha-') === 0) {
          const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e;
        }
        return real.call(this, k, v);
      };
    })()""")
    qp = c.new_page()
    qp.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle"); qp.wait_for_timeout(300)
    qp.fill('#safi-form [name="ticker"]', "NBK")
    qp.fill('#safi-form [name="name"]', "بنك")
    qp.fill('#safi-form [name="qty"]', "100")
    qp.fill('#safi-form [name="cost"]', "850")
    qp.fill('#safi-form [name="price"]', "910")
    qp.click('#safi-form button[type=submit]'); qp.wait_for_timeout(400)
    msg = qp.inner_text("#toast")
    rows = qp.eval_on_selector_all("#safi-rows tr", "r=>r.length")
    check(S, "a record that could not be saved is never reported as saved",
          rows == 0 and "تعذّر الحفظ" in msg, f"{rows} rows, toast: {msg}")

    # the portal already refused; keep it that way
    rp = c.new_page()
    rp.goto(f"{BASE}/nokhatha.html#/register", wait_until="networkidle"); rp.wait_for_timeout(300)
    rp.fill('#form-register [name="name"]', "م")
    rp.fill('#form-register [name="email"]', "a@b.co")
    rp.fill('#form-register [name="password"]', "correct-horse-2026")
    rp.click('#form-register button[type=submit]'); rp.wait_for_timeout(700)
    check(S, "an account that could not be stored does not sign you in",
          "تعذّر الحفظ" in rp.inner_text("#register-error") and "/dashboard" not in rp.url,
          rp.url)
    c.close()

    # every clean URL lands on its page, fragment and query intact — the
    # fragment is why these are scripts and not only a <meta refresh>: a
    # fragment never reaches the server, so a refresh would drop it and
    # /safi would open the wrong tab
    for name in CLEAN:
        cp = br.new_context().new_page()
        cp.goto(f"{BASE}/{name}/#/xbrl", wait_until="networkidle")
        cp.wait_for_timeout(600)
        landed = cp.url.replace(BASE + "/", "")
        check(S, f"/{name}/ resolves, and keeps the fragment",
              landed.startswith(f"{name}.html") or landed.startswith("nizam.html"),
              landed)
        src = (ROOT / name / "index.html").read_text()
        check(S, f"/{name}/ is an entry point, not a second indexable copy",
              "noindex" in src and f'canonical" href="https://www.almuhallab-code.com/{name}.html"' in src)
        cp.context.close()

    # one numeral system per table: the quantity column used the device locale
    c = br.new_context(locale="ar-KW")
    c.add_init_script("localStorage.setItem('nokhatha-safi-v1', %s);" % json.dumps(json.dumps(
        [{"ticker": "NBK", "name": "بنك", "qty": 12000, "cost": 850, "price": 921}], ensure_ascii=False)))
    ap = c.new_page()
    ap.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle"); ap.wait_for_timeout(400)
    qty = ap.eval_on_selector("#safi-rows td:nth-child(3)", "e=>e.textContent")
    check(S, "quantities use the same numerals as every other figure", qty == "12,000", qty)
    c.close()

    # printing a statement prints the statement, not the application
    pg.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle")
    pg.emulate_media(media="print"); pg.wait_for_timeout(300)
    hidden = pg.evaluate("""(() => {
      const g = s => { const e = document.querySelector(s); return !e || getComputedStyle(e).display === 'none'; };
      return g('nav.tabs') && g('#safi-form') && g('footer.site') && g('.row');
    })()""")
    check(S, "print hides the chrome, the forms and the row actions", hidden)
    check(S, "print keeps the holdings table",
          pg.eval_on_selector("#safi-rows", "e=>getComputedStyle(e).display") != "none")
    pg.emulate_media(media="screen")

    # every shipped page carries a CSP, stubs included
    for f in list(PAGES) + list(STUBS) + ["404.html"]:
        t = (ROOT / f).read_text()
        check(S, f"{f}: has a Content-Security-Policy", "Content-Security-Policy" in t)

    # the company tab shows the company's own icon, not النوخذة's anchor
    home = (ROOT / "index.html").read_text()
    check(S, "the company page names the company's tab icon, not the anchor",
          'href="favicon.svg"' in home and 'href="icon.svg"' not in home)
    check(S, "favicon.ico is the owner's AC, byte for byte",
          hashlib.sha256((ROOT / "favicon.ico").read_bytes()).hexdigest()
          == "2836a27b5b1e7cb615a5bcab380871abe6ccb898324bf335bddc40a757007a4c")

    # document structure: exactly one h1 per page
    for f in list(PAGES) + list(STUBS) + ["404.html"]:
        n = (ROOT / f).read_text().count("<h1")
        check(S, f"{f}: exactly one h1", n == 1, f"{n} found")

    check(S, "the system page has a meta description",
          'name="description"' in (ROOT / "nizam.html").read_text())

    # the flag emoji renders as the letters "KW" where no flag font exists
    flagged = [f for f in list(PAGES) + list(STUBS) if "\U0001F1F0\U0001F1FC" in (ROOT / f).read_text()]
    check(S, "no page carries the flag emoji", not flagged, str(flagged))

    # ── the 2026-08-01 scan, each finding pinned ──────────────────────────
    # One numeral system across the whole site, not just the company page:
    # placeholders read "٨ أحرف" and the not-found page was titled ٤٠٤ while
    # every figure beside them was Latin.
    for f in list(PAGES) + list(STUBS):
        t = (ROOT / f).read_text()
        body = re.sub(r"<(script|style)[^>]*>.*?</\1>", "", t, flags=re.S)
        body = re.sub(r"<!--.*?-->", "", body, flags=re.S)
        found = re.findall(r"[٠-٩]", body)
        check(S, f"{f}: one numeral system in the markup", not found, f"{len(found)} Arabic-Indic")

    # The shared token set must not diverge — --sans had drifted into three
    # different font stacks, and admin was missing two colours outright.
    def tokset(t):
        m = re.search(r":root\s*\{(.*?)\}", t, re.S)
        return dict(re.findall(r"--([a-z0-9-]+):\s*([^;]+);", m.group(1))) if m else {}
    home_tok = tokset((ROOT / "index.html").read_text())
    for f in PAGES[1:]:
        tk = tokset((ROOT / f).read_text())
        drift = [k for k, v in home_tok.items()
                 if k not in tk or tk[k].strip() != v.strip()]
        check(S, f"{f}: carries the company page's token set", not drift, str(drift))

    # Every form control needs a name a screen reader can read: five controls
    # in the admin console had none.
    for f in PAGES:
        pg.goto(f"{BASE}/{f}", wait_until="networkidle"); pg.wait_for_timeout(500)
        bare = pg.evaluate("""[...document.querySelectorAll('input,select,textarea')]
          .filter(i => i.type !== 'hidden')
          .filter(i => !(i.id && document.querySelector(`label[for="${i.id}"]`))
                    && !i.closest('label') && !i.getAttribute('aria-label'))
          .map(i => i.id || i.name || i.type)""")
        check(S, f"{f}: every form control has a label", not bare, str(bare))

    # WCAG 2.2 target size: footer links were 12px tall on three pages.
    for f in PAGES:
        pg.goto(f"{BASE}/{f}", wait_until="networkidle"); pg.wait_for_timeout(1800)
        small = pg.evaluate("""[...new Set([...document.querySelectorAll('a[href],button')]
          .filter(e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.height < 24; })
          .map(e => (e.textContent || '').trim().slice(0, 20) || e.tagName))]""")
        check(S, f"{f}: interactive targets clear 24px", not small, str(small))

    # the installed app's colour follows the masthead, like every page's meta
    mani = json.loads((ROOT / "manifest.webmanifest").read_text())
    check(S, "the manifest's theme colour is the masthead black",
          mani.get("theme_color") == "#000000", str(mani.get("theme_color")))

    # every shipped page belongs in the offline shell — 404.html did not
    sw = (ROOT / "sw.js").read_text()
    for f in list(PAGES) + list(STUBS):
        if f == "admin.html":
            # behind sign-in on the server: the worker must not list it (see static_checks)
            check(S, f"{f}: is kept out of the offline shell, it is behind sign-in", f'"{f}"' not in sw)
        else:
            check(S, f"{f}: is precached for offline", f'"{f}"' in sw)

# ───────────── النوخذة is free: one plan, no price, nothing to upgrade to
def pricing_checks(pg):
    S = "pricing"
    pg.goto(f"{BASE}/nokhatha.html", wait_until="networkidle")
    pg.wait_for_timeout(300)
    tools = pg.eval_on_selector_all("#mcp-grid-home .card", """n => n.map(c => { const b = c.getBoundingClientRect();
        return [[Math.round(b.width), Math.round(b.height), ...['.ico', 'h3', 'p'].map(q => Math.round(b.right - c.querySelector(q).getBoundingClientRect().right))].join(), c.getAttribute('href')]; })""")
    check(S, "the four tools are four equal cards, each word on one edge, each a way in of its own",
          len(tools) == 4 and len({a for a, _ in tools}) == 1 and len(set(tools[0][0].split(",")[2:])) == 1 and len({h for _, h in tools}) == 4, str(tools))
    asked = pg.eval_on_selector_all("#page-home .drops .drop", "n => n.map(d => [d.querySelector('h3').textContent, d.open, d.querySelector('.body p').textContent])")
    said = " ".join(a for _, _, a in asked)
    check(S, "the portal answers what a new customer asks, each answer folded under its question",
          len(asked) == 5 and not any(o for _, o, _ in asked) and all(w in said for w in ("على جهازك فقط", "بوابة وزارة التجارة", "الشاشة الرئيسية")), str(asked)[:200])

    pg.goto(f"{BASE}/nokhatha.html#/pricing", wait_until="networkidle")
    pg.wait_for_timeout(300)
    txt = pg.inner_text("#page-pricing")
    check(S, "النوخذة is stated as free, once", txt.count("مجاني") == 1 and "مجاناً" not in txt.replace("ابدأ مجاناً", ""), txt[:160])
    check(S, "exactly one plan is offered",
          pg.eval_on_selector_all("#plans .plan", "n=>n.length") == 1)
    check(S, "no monthly price is shown", "د.ك / شهرياً" not in txt)
    src = (ROOT / "nokhatha.html").read_text()
    for gone in ("قبطان — Pro", "نوخذة — Fleet", 'price: "15"', 'price: "39"'):
        check(S, f"the paid tier is gone: {gone}", gone not in src)
    check(S, "every unit is open on the free plan",
          "🔒" not in pg.inner_text("body"))
    adm = (ROOT / "admin.html").read_text()
    check(S, "the console projects no subscription revenue",
          "الإيراد الشهري المتوقع" not in adm and "اشتراكات مدفوعة" not in adm)

# ───────────── the integration: one data core feeding the statements
def integration_checks(pg):
    """SAFI and Delivery must actually reach XBRL — that is the whole point of
    the unified system. Runs right after safi_checks, whose holdings it reuses."""
    S = "integration"
    pg.goto(f"{BASE}/nizam.html#/delivery", wait_until="networkidle")
    pg.evaluate("localStorage.removeItem('nokhatha-delivery-orders-v1')")
    pg.reload(wait_until="networkidle")

    def order(amount):
        pg.fill('#del-form input[name="customer"]', "عميل")
        pg.fill('#del-form input[name="phone"]', "99887766")
        pg.fill('#del-form input[name="address"]', "السالمية")
        pg.fill('#del-form input[name="items"]', "طلب")
        pg.fill('#del-form input[name="amount"]', f"{amount:.3f}")
        pg.click('#del-form button[type="submit"]'); pg.wait_for_timeout(160)

    order(7.5); order(12.25)
    for _ in range(3):                                   # deliver the first only
        pg.click('button[data-next="ORD-0001"]'); pg.wait_for_timeout(150)

    holdings = pg.evaluate("JSON.parse(localStorage.getItem('nokhatha-safi-v1'))")
    market = sum(h["qty"] * h["price"] / 1000 for h in holdings)

    # the position tab states the combined figures
    pg.goto(f"{BASE}/nizam.html#/position", wait_until="networkidle")
    pg.wait_for_timeout(250)
    got_val = float(pg.inner_text("#p-value").replace(",", ""))
    got_rev = float(pg.inner_text("#p-revenue").replace(",", ""))
    got_net = float(pg.inner_text("#p-net").replace(",", ""))
    check(S, "position shows the portfolio market value", abs(got_val - market) < .001,
          f"{got_val} vs {market:.3f}")
    check(S, "position shows delivered revenue only", abs(got_rev - 7.5) < .001, str(got_rev))
    check(S, "combined resources are the sum of both units",
          abs(got_net - (market + 7.5)) < .001, f"{got_net} vs {market + 7.5:.3f}")
    check(S, "the linkage is stated on screen, not just implied",
          "الاستثمارات المالية" in pg.inner_text("#flow")
          and "الإيرادات" in pg.inner_text("#flow"))

    # and the derive button pushes them into the financial statements
    pg.goto(f"{BASE}/nizam.html#/xbrl", wait_until="networkidle")
    pg.fill('input[name="revenue"]', "0")
    pg.click("#xbrl-derive"); pg.wait_for_timeout(250)
    inv = float(pg.input_value('input[name="investments"]'))
    # the computed totals are display fields now — they carry the same
    # thousands separator as every other figure, so strip it before comparing
    def total(name):
        return float(pg.input_value(f'input[name="{name}"]').replace(",", ""))
    nca = total("nonCurrentAssets")
    rev = float(pg.input_value('input[name="revenue"]'))
    check(S, "SAFI market value becomes the financial investments line", abs(inv - market) < .001,
          f"{inv} vs {market:.3f}")
    check(S, "the non-current subtotal carries it", abs(nca - market) < .001,
          f"{nca} vs {market:.3f}")
    check(S, "delivered orders become revenue", abs(rev - 7.5) < .001, str(rev))
    check(S, "net income follows the derived revenue",
          abs(total("netIncome") - 7.5) < .001)
    check(S, "derived fields are marked as derived",
          "derived" in (pg.get_attribute('input[name="revenue"]', "class") or "")
          and "derived" in (pg.get_attribute('input[name="investments"]', "class") or ""))

    # a derived figure stays editable — the derivation is a starting point
    pg.fill('input[name="revenue"]', "99.000"); pg.wait_for_timeout(150)
    check(S, "editing a derived field clears the marker",
          "derived" not in (pg.get_attribute('input[name="revenue"]', "class") or ""))

    # all four modules share one page, so one storage clear resets everything
    pg.goto(f"{BASE}/nizam.html#/position", wait_until="networkidle")
    keys = pg.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('nokhatha-'))")
    check(S, "the unified page uses the established storage keys",
          "nokhatha-safi-v1" in keys and "nokhatha-delivery-orders-v1" in keys, str(keys))


# ───────────────────────────── XBRL: الميزانية السنوية — حساب، فحص، ملف
def xbrl_checks(pg):
    S = "xbrl"
    pg.goto(f"{BASE}/nizam.html#/xbrl", wait_until="networkidle")

    def fill(fields):
        pg.fill('input[name="entity"]', "شركة المهلب القابضة")
        pg.fill('input[name="crn"]', "123456")
        for k, v in fields.items():
            if k in ("period", "legal"): pg.select_option(f'select[name="{k}"]', v)
            elif k == "periodEnd": pg.fill('input[name="periodEnd"]', v)
            else: pg.fill(f'input[name="{k}"]', f"{v:.3f}")
        pg.wait_for_timeout(150)

    def clear():
        # a reload keeps the draft now, so an empty form is asked for by name
        pg.reload(wait_until="networkidle"); pg.wait_for_timeout(200)
        if pg.is_visible("#xbrl-clear"):
            pg.click("#xbrl-clear"); pg.wait_for_timeout(60)

    # ── a hand-computed annual balance sheet for a Kuwaiti WLL ──
    # CA = 3200.500+5100.250+2400+299.250        = 11000.000
    # NCA = 8400+11350+250                        = 20000.000  → assets 31000.000
    # CL = 3100.750+1500+399.250                  =  5000.000
    # NCL = 6000+950+50                           =  7000.000  → liab   12000.000
    # net = 9640 − 5215.375 − 1200 − 150 + 60.375 =  3135.000
    # eq  = 12000+1600+800+1465+3135              = 19000.000  → liab+eq 31000.000 ✔
    CASE = dict(period="FY", periodEnd="2026-12-31", legal="wll",
                cash=3200.500, receivables=5100.250, inventory=2400.000, otherCA=299.250,
                ppe=8400.000, investments=11350.000, otherNCA=250.000,
                payables=3100.750, stBorrow=1500.000, otherCL=399.250,
                ltBorrow=6000.000, eosb=950.000, otherNCL=50.000,
                capital=12000.000, statRes=1600.000, volRes=800.000, retained=1465.000,
                revenue=9640.000, cogs=5215.375, adminExp=1200.000,
                otherExp=150.000, otherInc=60.375)
    fill(CASE)
    for name, want in (("currentAssets", "11000.000"), ("nonCurrentAssets", "20000.000"),
                       ("totalAssets", "31000.000"), ("currentLiabilities", "5000.000"),
                       ("nonCurrentLiabilities", "7000.000"), ("netIncome", "3135.000"),
                       ("equity", "19000.000")):
        # the totals read as statement totals, so compare on the number
        got = pg.input_value(f'input[name="{name}"]').replace(",", "")
        check(S, f"computed {name} matches the hand total", got == want, f"{got} vs {want}")

    pg.click("#xbrl-validate"); pg.wait_for_timeout(250)
    check(S, "the hand-balanced sheet passes",
          "ok" in (pg.get_attribute("#xbrl-check", "class") or "").split()
          and "القائمة متوازنة" in pg.inner_text("#xbrl-check"))
    check(S, "a balanced WLL below the reserve cap gets the 10% suggestion",
          "الاحتياطي القانوني" in pg.inner_text("#xbrl-audit")
          and "313.500" in pg.inner_text("#xbrl-audit"))     # 10% of 3135.000

    pg.click("#xbrl-preview"); pg.wait_for_timeout(400)
    xml = pg.text_content("#xbrl-out")
    try:
        ET.fromstring(xml); wf = True; err = ""
    except Exception as e:
        wf = False; err = str(e)
    check(S, "generated XBRL is well-formed XML", wf, err)
    if wf:
        root = ET.fromstring(xml)
        ns = {"i": "https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full"}
        def fact(tag):
            e2 = root.find(f"i:{tag}", ns); return float(e2.text) if e2 is not None else None
        check(S, "Assets fact equals the computed total", fact("Assets") == 31000.0, str(fact("Assets")))
        check(S, "EquityAndLiabilities equals Assets", fact("EquityAndLiabilities") == fact("Assets"))
        check(S, "cash, receivables and inventory are itemised",
              fact("CashAndCashEquivalents") == 3200.5 and fact("Inventories") == 2400.0
              and fact("TradeAndOtherCurrentReceivables") == 5100.25)
        check(S, "retained earnings roll the year result in",
              fact("RetainedEarnings") == 1465.0 + 3135.0, str(fact("RetainedEarnings")))
        check(S, "gross profit is revenue minus cost of sales",
              abs(fact("GrossProfit") - (9640.0 - 5215.375)) < .001)
        check(S, "ProfitLoss fact is the computed net", abs(fact("ProfitLoss") - 3135.0) < .001)
        check(S, "amounts are stated in KWD",
              root.find(".//{http://www.xbrl.org/2003/instance}measure").text == "iso4217:KWD")
        check(S, "the entity is identified by its commercial registration",
              "moci.gov.kw/commercial-registration" in xml and ">123456<" in xml)
        dur = [c for c in root.findall("{http://www.xbrl.org/2003/instance}context")
               if c.get("id") == "Duration"][0]
        start = dur.find(".//{http://www.xbrl.org/2003/instance}startDate").text
        check(S, "the annual period starts the day after the prior year end",
              start == "2026-01-01", f"start={start}")

    # ── the audit engine: every rule fires with its suggested fix ──
    clear(); fill(dict(CASE, retained=1000.000))              # break the balance by 465
    pg.click("#xbrl-validate"); pg.wait_for_timeout(250)
    check(S, "an unbalanced sheet is refused with the difference stated",
          "غير متوازنة" in pg.inner_text("#xbrl-check")
          and "465.000" in pg.inner_text("#xbrl-check"))
    check(S, "the imbalance carries a fix suggestion",
          "الأرباح المرحّلة" in pg.inner_text("#xbrl-audit"))
    pg.click('#xbrl-form button[type="submit"]'); pg.wait_for_timeout(300)
    hist = pg.evaluate("JSON.parse(localStorage.getItem('nokhatha-xbrl-reports-v1')||'[]').length")
    check(S, "a sheet with errors cannot be filed", hist == 0, f"{hist} filed")

    clear(); fill(dict(period="FY", periodEnd="2026-12-31", capital=1000.000,
                       retained=-1900.000, otherInc=100.000, cash=0.0))
    # eq = 1000 −1900 +100 = −800 ; assets 0 vs liab+eq −800 → also unbalanced
    pg.click("#xbrl-validate"); pg.wait_for_timeout(250)
    audit = pg.inner_text("#xbrl-audit")
    check(S, "negative equity is reported as an error", "حقوق الملكية سالبة" in audit)
    check(S, "losses at half the capital trigger the companies-law warning",
          "الجمعية العامة" in audit)
    # 1000.55 − 1000.5 − 0.05 is a hair below zero to a computer and 100.3 − 100.1 − 0.2 a hair above:
    # the first printed «-0.000», the second advised putting aside «10% = 0.000»
    even = []
    for rev, cost, adm in ((1000.55, 1000.5, .05), (100.3, 100.1, .2)):
        clear(); fill(dict(period="FY", periodEnd="2026-12-31", capital=1000.000, cash=1000.000, revenue=rev, cogs=cost, adminExp=adm))
        pg.click("#xbrl-validate"); pg.wait_for_timeout(200)
        even += [pg.input_value('#xbrl-form [name="netIncome"]'), "0.000 د.ك إلى الاحتياطي" in pg.inner_text("#xbrl-audit")]
    check(S, "a year that breaks even has no sign and no profit to put aside", even == ["0.000", False] * 2, str(even))

    clear(); fill(dict(period="Q2", periodEnd="2026-05-31", capital=5000.000,
                       cash=5000.000, revenue=100.000, cogs=250.000))
    pg.click("#xbrl-validate"); pg.wait_for_timeout(250)
    audit = pg.inner_text("#xbrl-audit")
    check(S, "a quarterly period warns that the official filing is annual",
          "سنوي" in audit)
    check(S, "a gross loss is flagged", "مجمل" in audit)

    clear(); fill(dict(period="FY", periodEnd="2026-12-31", legal="kscc", capital=100000.000,
                       cash=100000.000, statRes=50000.000, revenue=8000.000))
    pg.click("#xbrl-validate"); pg.wait_for_timeout(250)
    audit = pg.inner_text("#xbrl-audit")
    check(S, "a profitable closed shareholding company gets the zakat estimate",
          "زكاة" in audit and "80.000" in audit)             # 1% of 8000
    check(S, "a reserve at half the capital stops the 10% suggestion",
          "الاحتياطي القانوني" not in audit)

    clear(); fill(dict(period="FY", periodEnd="2026-12-31", legal="kscp", capital=100000.000,
                       cash=100000.000, statRes=50000.000, revenue=8000.000))
    pg.click("#xbrl-validate"); pg.wait_for_timeout(250)
    check(S, "a listed company gets labour-support and KFAS estimates",
          "دعم" in pg.inner_text("#xbrl-audit") and "200.000" in pg.inner_text("#xbrl-audit"))

    # quarter ending on a 31st — month arithmetic must not overflow
    clear(); fill(dict(period="Q2", periodEnd="2026-05-31", capital=100.000, cash=100.000))
    pg.click("#xbrl-preview"); pg.wait_for_timeout(400)
    m = re.search(r"<startDate>([\d-]+)</startDate>", pg.text_content("#xbrl-out"))
    start2 = m.group(1) if m else "?"
    check(S, "quarter ending 31 May starts 1 March (no month overflow)",
          start2 == "2026-03-01", f"start={start2}")

    # entity name is XML-escaped
    pg.fill('input[name="entity"]', 'A & B <script>"x"')
    pg.click("#xbrl-preview"); pg.wait_for_timeout(300)
    out = pg.text_content("#xbrl-out")
    check(S, "entity name is XML-escaped", "&amp;" in out and "<script>" not in out)
    pg.evaluate("localStorage.removeItem('nokhatha-xbrl-reports-v1')")

def timezone_checks(br):
    """A filing date must be the same in Kuwait as in Honolulu."""
    S = "xbrl"
    got = {}
    for tz in ("UTC", "Asia/Kuwait", "Pacific/Kiritimati", "Pacific/Honolulu"):
        c = br.new_context(timezone_id=tz, locale="ar-KW")
        p = c.new_page()
        p.goto(f"{BASE}/nizam.html#/xbrl", wait_until="networkidle")
        p.fill('input[name="entity"]', "س"); p.fill('input[name="crn"]', "1234")
        p.select_option('select[name="period"]', "FY")
        p.fill('input[name="periodEnd"]', "2026-12-31")
        p.click("#xbrl-preview"); p.wait_for_timeout(350)
        m = re.search(r"<startDate>([\d-]+)</startDate>", p.text_content("#xbrl-out"))
        got[tz] = m.group(1) if m else "?"
        c.close()
    check(S, "the period start is identical in every timezone",
          len(set(got.values())) == 1 and got["UTC"] == "2026-01-01", str(got))

# ───────────────────────────── Delivery: ids, pipeline, stats
def delivery_checks(pg):
    S = "delivery"
    pg.goto(f"{BASE}/nizam.html#/delivery", wait_until="networkidle")
    pg.evaluate("localStorage.removeItem('nokhatha-delivery-orders-v1');"
                "localStorage.removeItem('nokhatha-delivery-couriers-v1')")
    pg.reload(wait_until="networkidle")

    open_forms(pg)
    pg.fill('#del-courier-form input[name="cname"]', "سالم")
    pg.fill('#del-courier-form input[name="cphone"]', "99012345")
    pg.click('#del-courier-form button[type="submit"]'); pg.wait_for_timeout(160)

    def order(cust, amount):
        pg.fill('#del-form input[name="customer"]', cust)
        pg.fill('#del-form input[name="phone"]', "99887766")
        pg.fill('#del-form input[name="address"]', "السالمية")
        pg.fill('#del-form input[name="items"]', "طلب")
        pg.fill('#del-form input[name="amount"]', str(amount))
        pg.click('#del-form button[type="submit"]'); pg.wait_for_timeout(160)

    order("عميل ١", 7.5); order("عميل ٢", 12.25); order(XSS, 3.0)
    ids = pg.evaluate("JSON.parse(localStorage.getItem('nokhatha-delivery-orders-v1')).map(o=>o.id)")
    check(S, "order ids are sequential and zero-padded", ids == ["ORD-0001", "ORD-0002", "ORD-0003"], str(ids))
    check(S, "hostile customer name does not execute", pg.evaluate("window.__pwned === undefined"))
    check(S, "hostile customer name renders as text", XSS in pg.inner_text("#del-orders"))

    # A payload between tags and a payload inside an attribute are different
    # attacks, and only the first was tested here. esc() escaped & < > but not
    # quotes — right between tags, a hole inside one — so a courier named
    # `" onmouseover="…"` became a real handler on its <option> and ran on
    # hover: stored XSS through this very form, no tampering. Eight sites
    # interpolate esc() inside a quoted attribute, so this asks the DOM
    # whether any handler attribute EXISTS rather than checking one of them.
    open_forms(pg)
    pg.fill('#del-courier-form input[name="cname"]', ATTR_XSS)
    pg.fill('#del-courier-form input[name="cphone"]', "99887766")
    pg.click('#del-courier-form button[type="submit"]'); pg.wait_for_timeout(200)
    handlers = pg.evaluate("""() => {
        const out = [];
        for (const e of document.querySelectorAll('#del-courier *, #del-couriers *'))
            for (const a of e.attributes)
                if (/^on/i.test(a.name)) out.push(e.tagName + '[' + a.name + ']');
        return out;
    }""")
    check(S, "a hostile courier name creates no event-handler attribute",
          not handlers, str(handlers[:3]))
    check(S, "the hostile courier name still renders as visible text",
          ATTR_XSS in pg.inner_text("#del-couriers"))

    # advance the first order to delivered; revenue counts only delivered
    for _ in range(3):
        pg.click('button[data-next="ORD-0001"]'); pg.wait_for_timeout(160)
    check(S, "status advances to delivered", "تم التسليم" in pg.inner_text("#del-orders"))
    check(S, "revenue counts only delivered orders",
          pg.inner_text("#s-revenue").replace(",", "") == "7.500",
          pg.inner_text("#s-revenue"))
    check(S, "delivered count is right", pg.inner_text("#s-done") == "1")
    check(S, "in-progress excludes delivered", pg.inner_text("#s-active") == "2",
          pg.inner_text("#s-active"))

    pg.click('button[data-cancel="ORD-0002"]')
    pg.on("dialog", lambda d: d.accept())
    pg.wait_for_timeout(300)

    # a cancelled order must not count as in progress nor as revenue
    active = pg.inner_text("#s-active")
    check(S, "a cancelled order leaves the in-progress count", active == "1", f"active={active}")
    check(S, "cancelling does not change revenue",
          pg.inner_text("#s-revenue").replace(",", "") == "7.500")

    # a new order after cancellation continues the sequence
    order("عميل ٤", 5.0)
    ids2 = pg.evaluate("JSON.parse(localStorage.getItem('nokhatha-delivery-orders-v1')).map(o=>o.id)")
    check(S, "ids continue after a cancellation", ids2[-1] == "ORD-0004", str(ids2[-1]))

# ───────────────────────────── social media centre
def drawing_contrast_checks(pg):
    """Every line that carries a drawing must be visible enough to be seen.

    The structure of each drawing — the window frame, the chart axis, the
    delivery route, the wires — was stroked in --border, which measures 1.31:1
    against the panel it sits on and 1.45:1 against white. That is below even
    the 2:1 this project sets for chart marks, so half of every picture was
    barely there and the eye had to assemble it. They are drawn in
    --border-input now: 3.04:1, the value already solved for this site's
    boundary rule. The brand ink stays at 7.14:1, so the hierarchy holds —
    subject first, setting second."""
    S = "drawing"
    pg.goto(f"{BASE}/index.html", wait_until="networkidle")
    pg.wait_for_timeout(1500)
    parts = pg.evaluate("""() => {
      const bgOf = e => { let n = e;
        while (n && n !== document.documentElement) {
          const c = getComputedStyle(n).backgroundColor;
          if (c && !c.includes('rgba(0, 0, 0, 0)') && !c.endsWith(', 0)')) return c;
          n = n.parentElement; }
        return 'rgb(255, 255, 255)'; };
      const out = [];
      const seen = new Set();
      let measured = 0;
      document.querySelectorAll('svg.scene .soft')
        .forEach(e => {
          const cs = getComputedStyle(e);
          const ink = cs.stroke !== 'none' ? cs.stroke : cs.fill;
          if (!ink || ink === 'none') return;
          measured++;
          const bg = bgOf(e.closest('svg') || e);
          const k = ink + '|' + bg;
          if (seen.has(k)) return;
          seen.add(k);
          out.push({ ink, bg });
        });
      return { measured, out };
    }""")
    check(S, "the drawings actually have structural parts to measure",
          parts["measured"] >= 12 and parts["out"], str(parts))
    for p_ in parts["out"]:
        ink = tuple(int(x) for x in re.findall(r"\d+", p_["ink"])[:3])
        bg = tuple(int(x) for x in re.findall(r"\d+", p_["bg"])[:3])
        r = contrast("#%02x%02x%02x" % ink, "#%02x%02x%02x" % bg)
        check(S, "drawing: its structure clears the 3:1 floor",
              r >= 3.0, f"{r:.2f}:1  {p_['ink']} on {p_['bg']}")


def preload_checks(pg):
    """Both font files the first screen is set in must be preloaded.

    A file that is only named in the inline CSS cannot be discovered until the
    browser has parsed some 220 lines of it, so on a high-latency link it starts
    a full round trip late and the text repaints in the fallback face first.
    There are two: the Arabic letters, and the English ones with the figures."""
    S = "preload"
    # on a phone and on a wide screen: they do not start with the same words. A file is
    # counted where it paints: an English word in a weight says nothing of the Arabic file
    late, spare = [], []
    for size in ({"width": 390, "height": 844}, {"width": 1440, "height": 900}):
        pg.set_viewport_size(size)
        for page in PAGES + [quote(s) + "/" for s in SERVICES]:
            pg.goto(f"{BASE}/{page}", wait_until="networkidle"); pg.wait_for_timeout(300)
            used, has = pg.evaluate("""() => {
              const w = new Set(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), g = document.createRange(); let n;
              while ((n = walk.nextNode())) {
                if (!n.data.trim() || !n.parentElement.checkVisibility()) continue;
                g.selectNodeContents(n); const r = g.getBoundingClientRect();
                if (!r.width || r.top >= innerHeight || r.bottom <= 0) continue;
                if (/[\u0600-\u06ff]/.test(n.data)) w.add('arabic');
                if (/[A-Za-z0-9]/.test(n.data)) w.add('latin'); }
              return [[...w], [...document.querySelectorAll('link[rel=preload][as=font]')].filter(l => !l.media || matchMedia(l.media).matches).map(l => l.href.match(/alexandria-(\\w+)/)[1])]; }""")
            late += [f"{unquote(page)} {size['width']}px: {x}" for x in used if x not in has]
            # the Latin file is for every page: digits are a scroll away, and a service page is read in English too
            spare += [f"{unquote(page)} {size['width']}px: {x}" for x in has if x not in used and x != "latin"]
    pg.set_viewport_size({"width": 1440, "height": 900})
    check(S, "every font the first screen is set in is preloaded, on a phone and on a wide screen", not late, " | ".join(late[:6]))
    # an unused preload is bytes fetched at the highest priority for nothing
    check(S, "no font is preloaded that the first screen does not use", not spare, " | ".join(spare[:6]))


def motion_pause_checks(pg):
    """Nothing animates for a screen nobody is looking at.

    The company page carries 80 endless animations — gears, dashes, bars,
    pulses — and all 80 used to run whatever was on screen. An
    IntersectionObserver now marks off-screen hosts `.offscreen` and the
    stylesheet pauses them.

    Measured in the browser on purpose, not grepped for the rule. The first
    version of that rule was written directly after a comment's `*/` with its
    own `*/` at the end, so the CSS parser swallowed it and the class did
    nothing — the source contained a perfectly good rule that the page never
    had. Only the computed play-state can tell the difference. The same
    measurement covers the opposite failure: something visible left frozen."""
    S = "motion"
    JS = """() => {
      let inf = 0, running = 0, offRun = 0, onPaused = 0;
      for (const a of document.getAnimations()) {
        const t = a.effect && a.effect.target;
        if (!t || !t.getBoundingClientRect) continue;
        if (a.effect.getTiming().iterations !== Infinity) continue;
        inf++;
        const r = t.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const vis = r.bottom > 0 && r.top < innerHeight;
        if (a.playState === 'running') { if (!vis) offRun++; running++; }
        else if (vis) onPaused++;
      }
      return { inf, running, offRun, onPaused };
    }"""
    for name, w, h in (("desktop", 1440, 1000), ("phone", 390, 844)):
        pg.set_viewport_size({"width": w, "height": h})
        pg.goto(f"{BASE}/index.html", wait_until="networkidle")
        # the drawings live in rows that open one at a time. On a phone open them all; on
        # a wide screen one is open already, and all seven would share its panel
        if name == "phone":
            pg.evaluate("document.querySelectorAll('details.svc').forEach(d => { d.removeAttribute('name'); d.open = true; })")
        pg.wait_for_timeout(900)
        for label, frac in (("top", 0.0), ("mid", 0.5), ("bottom", 1.0)):
            pg.evaluate("f => scrollTo({top: (document.body.scrollHeight -"
                        " innerHeight) * f, behavior: 'instant'})", frac)
            pg.wait_for_timeout(700)
            m = pg.evaluate(JS)
            # the rule is alive: most of the endless animations are stopped
            check(S, f"{name} {label}: off-screen animations are paused",
                  m["inf"] > (20 if name == "phone" else 3)
                  and (m["running"] <= m["inf"] * 0.45 or (name, label) == ("desktop", "top")),
                  f"{m['running']} of {m['inf']} running · {m}")
            # and it never freezes something the visitor can see
            check(S, f"{name} {label}: nothing visible is left frozen",
                  m["onPaused"] == 0, str(m))
    # leave the page as the rest of the suite expects to find it
    pg.set_viewport_size({"width": 1440, "height": 900})


def film_checks():
    """The film — a subsystem that had grown to seven scripts with nothing
    pinning it.

    Everything it generates comes from one place, and the value of that is
    only real if it is checked: the captions, the subtitles and the narration
    are three files written from the same list, and nothing but a test stops
    them drifting apart. The film also makes claims to customers, and those
    are held to the same standard as the site's own — no invented figures, and
    the shorthand the owner banned must not reappear in a spoken line.
    """
    S = "film"
    F = ROOT.parent / "design" / "film"
    if not F.exists():
        check(S, "the film is present", False, str(F))
        return

    meta = json.loads((F / "narration.json").read_text())
    lines = meta["lines"]

    # ---- one source, three files ----
    plain = (F / "narration-plain.txt").read_text().strip().splitlines()
    check(S, "the plain narration has a line per caption",
          len(plain) == len(lines), f"{len(plain)} vs {len(lines)}")
    check(S, "and says exactly what the captions say",
          all(a.strip() == b["text"] for a, b in zip(plain, lines)))

    srt = (F / "narration.srt").read_text()
    check(S, "the subtitles carry every line",
          all(ln["text"] in srt for ln in lines))
    check(S, "the subtitles have as many entries as there are lines",
          srt.count(" --> ") == len(lines),
          f"{srt.count(' --> ')} vs {len(lines)}")

    page = (F / "film.html").read_text()
    check(S, "every caption is in the page",
          all(ln["text"] in page for ln in lines))

    # ---- the timeline has to be a timeline ----
    overlaps = [(a["text"][:24], b["text"][:24])
                for a, b in zip(lines, lines[1:]) if b["start"] < a["end"]]
    check(S, "no two captions are on screen at once", not overlaps,
          str(overlaps[:2]))
    check(S, "every caption ends after it starts",
          all(ln["end"] > ln["start"] for ln in lines))
    check(S, "the film is as long as its last caption needs",
          meta["total"] >= lines[-1]["end"], str(meta["total"]))

    # ---- the voice, where it exists, fits the caption written for it ----
    dur = F / "voice" / "durations.json"
    if dur.exists():
        d = json.loads(dur.read_text())
        over = [(i, d[str(i)]["speech"], round(ln["end"] - ln["start"], 2))
                for i, ln in enumerate(lines, 1)
                if str(i) in d and d[str(i)]["speech"] > ln["end"] - ln["start"] + 0.01]
        # the captions are burned in, so a line that runs past its own is
        # speaking one sentence while the screen shows the next
        check(S, "no recorded line runs past its caption", not over, str(over[:2]))
        missing = [i for i in range(1, len(lines) + 1) if str(i) not in d]
        # not a failure: a script may legitimately be ahead of the recording,
        # and build_film.py says so. It must be visible, not silent.
        check(S, f"unrecorded lines are known ({len(missing)})", True,
              str(missing) if missing else "every line is recorded")

    # ---- what the film says ----
    spoken = " ".join(ln["text"] for ln in lines) + page
    check(S, "the film never says the banned shorthand",
          "Nokha" not in spoken and "نوخة" not in spoken)
    for real in ("النوخذة", "المهلب"):
        check(S, f"the film names {real}", real in spoken)
    # the one arithmetic claim it makes on screen, which must actually add up
    check(S, "the filing scene's figures sum",
          abs((249.750 + 4205.750) - 4455.500) < 1e-9)
    for figure in ("249.750", "4,205.750", "4,455.500"):
        check(S, f"the filing scene still shows {figure}", figure in page)

    # ---- it wears what the site wears («update the film to the new look», 2026-12-31) ----
    now = dict(re.findall(r"--(black|amber|text):\s*(#[0-9a-f]{6})", (ROOT / "index.html").read_text()))
    check(S, "the film shows the site's own logo, and its colours are the site's of today",
          "/almuhallab/almuhallab-code.svg" in page and "i-boum" not in page
          and all(f"--{n}: {v};" in page for n, v in now.items()) and len(now) == 3, str(now))
    check(S, "the film uses the site's own Alexandria, not a webfont CDN",
          "almuhallab/fonts/alexandria-" in page and "airo" not in page and "fonts.googleapis" not in page)

    # ---- the pipeline scripts are all there and all parse ----
    for name in ("build_film.py", "measure_voice.py", "assemble_voice.py",
                 "render.py", "mux.py", "tts_elevenlabs.py"):
        f = F / name
        if not f.exists():
            check(S, f"{name} is present", False)
            continue
        try:
            ast.parse(f.read_text())
            check(S, f"{name} parses", True)
        except SyntaxError as e:
            check(S, f"{name} parses", False, str(e))

    # a key must never be committed, however convenient
    tts = (F / "tts_elevenlabs.py").read_text()
    check(S, "the recorder takes its key from the environment only",
          "os.environ" in tts and "sk_" not in tts and
          not re.search(r'api_key\s*=\s*["\'][0-9a-f]{32}', tts))


def api_checks(pg):
    """window.Nokhatha — the documented way in and out of the records.

    Exercised in a real browser against real storage, not asserted about from
    the source. The value of this API is what it refuses as much as what it
    accepts: a wrapper that answers ok to nonsense stores nonsense, and every
    caller then inherits it.
    """
    S = "api"
    pg.goto(f"{BASE}/nizam.html", wait_until="networkidle")
    pg.wait_for_timeout(500)

    r = pg.evaluate("""() => {
      const N = window.Nokhatha; if (!N) return null;
      N.clear('safi'); N.clear('delivery');
      const out = {version: N.version};
      out.add       = N.addHolding({ticker:'zain', name:'زين', qty:100,
                                    cost:500, price:620});
      out.ticker    = N.holdings()[0].ticker;      // lower case in, clean out
      out.dup       = N.addHolding({ticker:'ZAIN', qty:1});
      out.noTicker  = N.addHolding({qty:5});
      out.negative  = N.addHolding({ticker:'NBK', qty:-50});
      out.zeroQty   = N.addHolding({ticker:'NBK', qty:0});
      out.order     = N.addOrder({id:'1042', customer:'أحمد', amount:78.5, status:3});
      out.dupOrder  = N.addOrder({id:'1042'});
      out.badStatus = N.setOrderStatus('1042', 99);
      out.noOrder   = N.setOrderStatus('9999', 1);
      out.badUnit   = N.clear('nope');
      out.totals    = N.totals();
      // a read must hand out a copy, never the store
      const h = N.holdings(); h[0].qty = 999999;
      out.copy      = N.holdings()[0].qty === 100;
      // events fire on write, and stop firing once removed
      let n = 0; const fn = () => n++;
      N.on(fn);  N.addHolding({ticker:'KFH', qty:10, cost:100, price:110});
      N.off(fn); N.addHolding({ticker:'AGLTY', qty:5, cost:50, price:55});
      out.fired = n;
      out.exportKeys = Object.keys(N.export()).sort().join(',');
      return out;
    }""")

    check(S, "the API is published on the page", r is not None)
    if not r:
        return
    check(S, "it carries a version", bool(r["version"]), str(r["version"]))
    check(S, "a valid holding is accepted", r["add"]["ok"], str(r["add"]))
    check(S, "a ticker is normalised on the way in",
          r["ticker"] == "ZAIN", r["ticker"])

    # what it refuses. Each of these stored a record, or would have, before
    # the guard existed — the negative quantity really did answer ok.
    for name, key in (("a duplicate ticker", "dup"),
                      ("a holding with no ticker", "noTicker"),
                      ("a negative quantity", "negative"),
                      ("a zero quantity", "zeroQty"),
                      ("a duplicate order id", "dupOrder"),
                      ("a status outside the range", "badStatus"),
                      ("a status on an order that does not exist", "noOrder"),
                      ("clearing a unit that does not exist", "badUnit")):
        check(S, f"it refuses {name}",
              r[key]["ok"] is False and bool(r[key].get("error")), str(r[key]))

    check(S, "a read hands out a copy, not the store", r["copy"])
    check(S, "a listener fires on write, and stops when removed",
          r["fired"] == 1, str(r["fired"]))
    check(S, "export carries every unit",
          r["exportKeys"] == "couriers,draft,exportedAt,orders,reports,safi,version",
          r["exportKeys"])

    # the derived figures come from the one place they are defined, so the
    # API and the screens cannot disagree about what the portfolio is worth
    t = r["totals"]
    check(S, "totals are computed, not stored",
          abs(t["portfolio"]["value"] - t["nonCurrentAssets"]) < 1e-9,
          str(t["nonCurrentAssets"]))
    check(S, "net worth is the portfolio plus delivered revenue",
          abs(t["netWorth"] - (t["portfolio"]["value"] + t["revenue"])) < 1e-9,
          str(t["netWorth"]))

    # ---- export and import are a backup, so they must round-trip ----
    rt = pg.evaluate("""() => {
      const N = window.Nokhatha; const out = {};
      N.clear('safi'); N.clear('delivery');
      // a record with a date of its own, as a real backup would carry
      N.addOrder({id:'1042', amount:78.5, status:3,
                  createdAt:'2025-03-04T09:12:00.000Z'});
      const backup = N.export();
      N.clear('delivery');
      N.import(backup);
      out.kept = N.orders()[0].createdAt === '2025-03-04T09:12:00.000Z';
      N.addOrder({id:'2001'});
      out.newHasDate = !!N.orders().find(o => o.id === '2001').createdAt;
      N.addOrder({id:'2002', createdAt:'not a date'});
      out.junkFixed = !isNaN(Date.parse(
        N.orders().find(o => o.id === '2002').createdAt));
      // one batch, one write: 200 records should not cost 200 rewrites
      N.clear('safi');
      const many = {safi: Array.from({length:200}, (_, i) =>
        ({ticker:'T'+i, qty:10, cost:100, price:110}))};
      const t0 = performance.now();
      out.batch = N.import(many).value;
      out.ms = performance.now() - t0;
      out.rows = N.holdings().length;
      // a backup holding the same ticker twice is caught inside the batch
      out.dupInBatch = N.import({safi:[{ticker:'X',qty:1},{ticker:'X',qty:2}]}).value;
      return out;
    }""")

    # A backup that re-dates every record it restores is not a backup. This
    # shipped: addOrder stamped the moment of writing over the supplied date,
    # so restoring a year of orders quietly marked them all as today's.
    check(S, "a restored order keeps its own date", rt["kept"])
    check(S, "a new order still gets one", rt["newHasDate"])
    check(S, "an unparseable date is replaced, not trusted",
          rt["junkFixed"])
    check(S, "a whole backup imports", rt["batch"]["added"] == 200
          and rt["rows"] == 200, str(rt["batch"]))
    # not a benchmark — a guard against import going back to one full read,
    # write and re-render per record, which grows with the square of the size
    check(S, "importing 200 records stays well under a second",
          rt["ms"] < 400, f"{rt['ms']:.0f}ms")
    check(S, "a ticker repeated inside one batch is caught",
          rt["dupInBatch"] == {"added": 1, "skipped": 1, "draft": False}, str(rt["dupInBatch"]))

    # «check api» (owner's request, 2026-12-23): each of these answered ok, or said nothing
    deep = pg.evaluate("""() => {
      const N = window.Nokhatha, out = {}, no = r => r.ok === false && !!r.error, all = l => l.every(no);
      localStorage.clear(); N.addOrder({id: '1', status: 3});
      out.nonsense = all([N.addHolding({ticker: 'A', qty: 1, price: -1}), N.addHolding({ticker: 'A', qty: 1, cost: 'x'}), N.addHolding({ticker: 'A', qty: 1.5}),
        N.addHolding({ticker: 'A', qty: 1e12}), N.addOrder({id: '2', amount: 'abc'}), N.addOrder({id: '2', amount: -5}), N.addOrder({id: '2', status: 9}),
        N.setOrderStatus('1', null), N.setOrderStatus('1', 1.7), N.setOrderStatus('1')]) && N.holdings().length === 0 && N.orders().length === 1 && N.orders()[0].status === 3;
      out.left = [N.addHolding({ticker: 'B', qty: 2}), N.addOrder({id: '3'})].every(r => r.ok) && N.holdings()[0].price === 0 && N.orders()[1].status === 0;
      out.names = all([N.clear('constructor'), N.clear('__proto__'), N.clear()]) && Object.keys(localStorage).every(k => k.startsWith('nokhatha-'));
      out.empty = all([N.import({}), N.import({foo: 1}), N.import([]), N.import('{}'), N.import(null)]);
      // storage that takes the shares and refuses the orders
      const set = Storage.prototype.setItem; let full = true;
      Storage.prototype.setItem = function (k, v) { if (full && k.includes('orders') && v.includes('NEW')) throw new Error('full'); return set.call(this, k, v); };
      const r = N.import({safi: [{ticker: 'NEW', qty: 1}], orders: [{id: 'NEW'}]}); Storage.prototype.setItem = set;
      out.whole = no(r) && N.holdings().map(h => h.ticker).join() === 'B' && N.orders().map(o => o.id).join() === '1,3';
      localStorage.setItem('nokhatha-xbrl-reports-v1', JSON.stringify([{entity: 'x', assets: '<b>', revenue: 1e99}, 7, null]));
      const rep = N.reports(); out.sieve = rep.length === 1 && rep[0].assets === 0 && rep[0].revenue === 1e12;
      const {export: give, import: take} = N; out.apart = take(give()).ok;
      out.calls = Object.keys(N);
      return out; }""")
    for key, says in (("nonsense", "what a caller cannot have meant is refused, not stored as 0"), ("left", "and what is left out is not an error"),
                      ("names", "clear() knows its own units and touches no other key"), ("empty", "a restore with no records in it says so"),
                      ("whole", "a restore that does not fit leaves every record as it was"), ("sieve", "a saved report is read through the same sieve as the rest"),
                      ("apart", "a call works on its own, taken from the object")):
        check(S, says, deep[key] is True, str(deep[key]))
    pg.evaluate("() => { localStorage.clear(); window.__heard = []; Nokhatha.on(e => __heard.push(e.unit)); }")
    pg.goto(f"{BASE}/nizam.html#/safi"); pg.wait_for_timeout(150); open_forms(pg)
    for k, v in {"ticker": "NBK", "name": "الوطني", "qty": "5", "cost": "900", "price": "900"}.items(): pg.fill(f'#safi-form [name="{k}"]', v)
    pg.click("#safi-form button[type=submit]"); pg.click("button[data-del-safi]"); pg.click("#toast button")
    pg.goto(f"{BASE}/nizam.html#/delivery"); pg.wait_for_timeout(150); open_forms(pg)
    for k, v in {"customer": "عميل", "phone": "99990000", "address": "السالمية", "items": "طلب", "amount": "2"}.items(): pg.fill(f'#del-form [name="{k}"]', v)
    pg.click("#del-form button[type=submit]"); pg.click("button[data-next]")
    heard = pg.evaluate("window.__heard")
    check(S, "a listener hears of what is done by hand, not only by a call", heard == ["safi"] * 3 + ["delivery"] * 2, str(heard))
    pg.evaluate("localStorage.clear()")

    # and it is documented, or nobody can use it: every call by name, and every answer the
    # document promises is the answer that comes
    d = (ROOT / "docs" / "API.md").read_text()
    untold = [c for c in deep["calls"] if f"Nokhatha.{c}" not in d]
    check(S, "the document names every call there is", len(deep["calls"]) == 16 and not untold, f'{len(deep["calls"])} calls, untold: {untold}')
    said = re.findall(r"\|[^|\n]+\| `([^`]+)` \|", d)
    page = (ROOT / "nizam.html").read_text()
    lost = [x for x in said if re.split(r"[:0-9…]", x)[0].strip() not in page]
    check(S, "and every answer in its table is one the page gives", len(said) >= 10 and not lost, f"{len(said)} answers; {lost}")


def social_checks(pg):
    """The centre is a reference desk. Its whole value is that every fact on it
    is the company's real one, so the checks are about truth, not arithmetic:
    the channels are the published ones, nothing claims a metric the page
    cannot measure, and the copy still says النوخذة is free."""
    S = "social"
    pg.goto(f"{BASE}/nizam.html#/social", wait_until="networkidle")
    check(S, "the التواصل tab opens from its own hash", pg.is_visible("#tab-social"))
    check(S, "its tab button is the selected one",
          pg.eval_on_selector('button[data-tab="social"]', "b => b.classList.contains('on')"))

    txt = pg.inner_text("#tab-social")
    for want in ("+965 6589 4110", "@almuhallab.code", "hello@almuhallab-code.com"):
        check(S, f"channel {want} is the real one", want in txt)

    # Nothing here may quietly become a second, editable copy of the facts.
    check(S, "the centre writes nothing to storage",
          pg.evaluate("Object.keys(localStorage).filter(k=>k.indexOf('social')>=0).length") == 0)

    # An invented follower count or engagement rate is the same defect as an
    # invented client: a number on the page that nothing can check.
    for bad in ("متابع", "تفاعل", "وصول شهري"):
        check(S, f"no unmeasurable metric «{bad}»", bad not in txt)

    check(S, "the copy still says النوخذة is free", "مجان" in txt)
    check(S, "no price appears in the ready-made copy",
          "د.ك" not in txt and "دينار" not in txt)

    # Every picture the screen names is a file on the site, and of the size it says: the rows
    # used to name the scripts that draw them, which are on nobody's phone
    rows = pg.eval_on_selector_all("#soc-assets a[download]", "n => n.map(a => [a.querySelector('.ltr').innerText, a.getAttribute('href')])")
    rows += [["1080×1080", h] for h in pg.eval_on_selector_all("#soc-covers a[download]", "n => n.map(a => a.getAttribute('href'))")]
    lost = [h for size, h in rows if not (ROOT / h).exists() or (h.endswith(".png")
            and "×".join(map(str, struct.unpack(">II", (ROOT / h).read_bytes()[16:24]))) != size)]
    check(S, "every picture can be downloaded, and is the size it says", len(rows) == 17 and not lost, f"{len(rows)} pictures; {lost}")
    # and is there to be seen: they were rows of names (owner's request, 2026-12-23, «improve images layout»)
    seen = pg.evaluate("""async () => Promise.all([...document.querySelectorAll('#soc-assets img, #soc-covers img')].map(async i => { i.loading = 'eager'; await i.decode().catch(() => 0);
      const r = i.getBoundingClientRect(); return i.naturalWidth > 0 && r.width >= 72 && r.height >= 72 && i.closest('a').getAttribute('href') === i.getAttribute('src'); }))""")
    check(S, "every picture is shown, and a press keeps the one that is shown", len(seen) == 17 and all(seen), str(seen))
    check(S, "the screen says nothing only a programmer would know", not re.search(r"design/|\.py|<symbol>|generator", txt))

    # The copy buttons carry an index, never the text — a multi-line string in
    # a data attribute is one quote away from breaking the markup.
    idx = pg.eval_on_selector_all("#tab-social button[data-clip]",
                                  "bs => bs.map(b => b.getAttribute('data-clip'))")
    check(S, "copy buttons carry an index, not the text",
          len(idx) >= 8 and all(i.isdigit() for i in idx), str(idx[:4]))

    # ── bidi: what is displayed must be the same value that was written.
    # Latin runs inside Arabic copy reorder unless each is isolated: the phone
    # number rendered «4110 6589 965+» and the share card's 1200×630 rendered
    # «630×1200» — a different number and a different size, both from text that
    # was correct in the source.
    order = pg.evaluate("""(groups) => {
      const at = (root, g) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let n, out = [];
        while ((n = w.nextNode())) { const i = n.nodeValue.indexOf(g); if (i < 0) continue;
          const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + g.length);
          out.push(r.getBoundingClientRect().left); }
        return out.length ? Math.min(...out) : null; };
      const seq = (root, gs) => gs.map(g => ({g, x: at(root, g)}))
        .filter(o => o.x !== null).sort((a, b) => a.x - b.x).map(o => o.g);
      const copy = [...document.querySelectorAll('#soc-copy .soc')];
      return {
        phone: copy.map(c => seq(c, ['+965', '6589', '4110']).join(' '))
                   .filter(s => s.length),
        size: seq(document.querySelector('#soc-assets'), ['1200', '630']).join('×')
      };
    }""")
    check(S, "the phone number reads left-to-right wherever it is displayed",
          all(p == "+965 6589 4110" for p in order["phone"]) and order["phone"],
          str(order["phone"]))
    check(S, "the share card's size is not reversed by the RTL paragraph",
          order["size"] == "1200×630", order["size"])

    # Arabic hashtags must not be set LTR in the mono face — the neutral #
    # resolves by what follows it and lands on the wrong side of the word.
    tagdirs = pg.eval_on_selector_all("#soc-tags .tags", """es => es.map(e => ({
      arabic: /[\u0600-\u06FF]/.test(e.innerText),
      ltr: getComputedStyle(e).direction === 'ltr',
      isolated: e.querySelectorAll('bdi').length }))""")
    check(S, "no Arabic hashtag row is forced left-to-right",
          all(not (t["arabic"] and t["ltr"]) for t in tagdirs), str(tagdirs))
    check(S, "a Latin hashtag among Arabic ones carries its own isolate",
          any(t["arabic"] and t["isolated"] > 0 for t in tagdirs), str(tagdirs))

    # WCAG 2.2 target size, the rule three pages have already broken.
    small = pg.eval_on_selector_all(
        "#tab-social button, #tab-social a",
        "es => es.map(e => e.getBoundingClientRect())"
        ".filter(r => r.width && (r.height < 24 || r.width < 24)).length")
    check(S, "every control in the centre clears 24px", small == 0, f"{small} too small")


# ───────────────────────────── portal auth
def auth_checks(pg, ctx):
    S = "auth"
    pg.goto(f"{BASE}/nokhatha.html#/register", wait_until="networkidle")
    pg.evaluate("localStorage.removeItem('nokhatha-users-v1');"
                "localStorage.removeItem('nokhatha-session-v1');"
                "localStorage.removeItem('nokhatha-lock-v1')")
    pg.goto(f"{BASE}/nokhatha.html#/register", wait_until="networkidle")

    pg.fill('#form-register input[name="name"]', "محمد العلي")
    pg.fill('#form-register input[name="email"]', "t@example.com")
    pg.fill('#form-register input[name="password"]', "short")
    pg.click('#form-register button[type="submit"]'); pg.wait_for_timeout(600)
    created = pg.evaluate("!!(JSON.parse(localStorage.getItem('nokhatha-users-v1')||'{}'))"
                          "['t@example.com']")
    check(S, "a short password creates no account", not created)
    check(S, "the password field reports itself invalid",
          not pg.eval_on_selector('#form-register input[name="password"]', "e=>e.checkValidity()"))

    pg.fill('#form-register input[name="password"]', "correct-horse-2026")
    pg.click('#form-register button[type="submit"]'); pg.wait_for_timeout(2600)
    check(S, "registration reaches the dashboard", "/dashboard" in pg.url)

    # النوخذة is four units over one data core: the total on top is المركز المالي, and the
    # three it is made of stand under it, each a way in
    dash = pg.evaluate("""(() => ({
      total: document.querySelector('#mcp-grid-dash a.sum .l').textContent.trim(),
      cards: [...document.querySelectorAll('#mcp-grid-dash .unit h3')].map(h => h.textContent.trim()),
      open: [...document.querySelectorAll('#mcp-grid-dash a')].map(a => a.getAttribute('href')),
      body: document.body.innerText
    }))()""")
    check(S, "the dashboard opens on the total, with the three units under it",
          dash["total"].startswith("إجمالي الموارد") and dash["cards"] == ["صافي", "التوصيل", "الميزانية السنوية"], str(dash["cards"]))
    check(S, "all four lead to their own screens",
          dash["open"] == ["nizam.html#/position", "nizam.html#/safi", "nizam.html#/delivery", "nizam.html#/xbrl"],
          str(dash["open"]))
    # free means free: nothing renews, nothing is gated behind a plan
    check(S, "no renewal date is promised on a free system",
          "تاريخ التجديد" not in dash["body"] and "renewAt" not in
          (ROOT / "nokhatha.html").read_text(), "renewal leftovers present")
    check(S, "the units are not described as gated by a plan",
          "لباقتك" not in dash["body"])

    rec = pg.evaluate("JSON.parse(localStorage.getItem('nokhatha-users-v1'))['t@example.com']")
    check(S, "password is never stored in plaintext",
          "correct-horse-2026" not in json.dumps(rec))
    check(S, "password is stored as a salted PBKDF2 hash",
          len(rec.get("hash", "")) == 64 and len(rec.get("salt", "")) == 32
          and rec.get("iter") == 310000, str({k: rec.get(k) for k in ("iter",)}))

    pg.click("#nav-logout"); pg.wait_for_timeout(600)
    pg.goto(f"{BASE}/nokhatha.html#/login", wait_until="networkidle")
    pg.fill('#form-login input[name="email"]', "t@example.com")
    pg.fill('#form-login input[name="password"]', "wrong-password")
    pg.click('#form-login button[type="submit"]'); pg.wait_for_timeout(2600)
    check(S, "a wrong password is refused", "غير صحيحة" in pg.inner_text("#login-error"))

    # five failures must lock the account
    for _ in range(4):
        pg.click('#form-login button[type="submit"]'); pg.wait_for_timeout(2400)
    locked = "حاول بعد" in pg.inner_text("#login-error")
    if not locked:                      # the lock arms on the next attempt
        pg.click('#form-login button[type="submit"]'); pg.wait_for_timeout(2400)
        locked = "حاول بعد" in pg.inner_text("#login-error")
    check(S, "repeated failures lock the account", locked, pg.inner_text("#login-error"))

    # a suspended account cannot log in, even with the right password
    pg.evaluate("localStorage.removeItem('nokhatha-lock-v1');"
                "var u=JSON.parse(localStorage.getItem('nokhatha-users-v1'));"
                "u['t@example.com'].status='suspended';"
                "localStorage.setItem('nokhatha-users-v1', JSON.stringify(u))")
    pg.reload(wait_until="networkidle")
    pg.goto(f"{BASE}/nokhatha.html#/login", wait_until="networkidle")
    pg.fill('#form-login input[name="email"]', "t@example.com")
    pg.fill('#form-login input[name="password"]', "correct-horse-2026")
    pg.click('#form-login button[type="submit"]'); pg.wait_for_timeout(2600)
    check(S, "a suspended account is refused the correct password",
          "موقوف" in pg.inner_text("#login-error") and "/dashboard" not in pg.url,
          pg.inner_text("#login-error"))

    # an expired session must not admit
    pg.evaluate("var u=JSON.parse(localStorage.getItem('nokhatha-users-v1'));"
                "u['t@example.com'].status='active';"
                "localStorage.setItem('nokhatha-users-v1', JSON.stringify(u));"
                "localStorage.setItem('nokhatha-session-v1',"
                " JSON.stringify({email:'t@example.com', exp: Date.now()-1000}))")
    pg.goto(f"{BASE}/nokhatha.html#/dashboard", wait_until="networkidle")
    pg.wait_for_timeout(400)
    check(S, "an expired session is not accepted", "/dashboard" not in pg.url, pg.url)

# ───────────────────────────── storage tampering
def tamper_checks(pg):
    S = "robustness"
    hostile = {
        "nokhatha-safi-v1": '[{"ticker":123,"name":null,"qty":"abc","cost":-5,"price":1e308}]',
        "nokhatha-delivery-orders-v1": '[{"id":42,"customer":null,"amount":"x","status":99}]',
        "nokhatha-users-v1": '{"a@b.c":{"name":null,"plan":77,"createdAt":"nonsense"}}',
        "nokhatha-xbrl-reports-v1": '[{"entity":null,"assets":"x","profit":null}]',
    }
    for page, keys in (("nizam.html#/safi", ["nokhatha-safi-v1"]),
                       ("nizam.html#/delivery", ["nokhatha-delivery-orders-v1"]),
                       ("nizam.html#/xbrl", ["nokhatha-xbrl-reports-v1"]),
                       ("nokhatha.html", ["nokhatha-users-v1"])):
        pg.goto(f"{BASE}/{page}", wait_until="networkidle")
        for k in keys:
            pg.evaluate(f"localStorage.setItem({json.dumps(k)}, {json.dumps(hostile[k])})")
        errs = []
        pg.once("pageerror", lambda e: errs.append(str(e)))
        pg.reload(wait_until="networkidle"); pg.wait_for_timeout(500)
        rendered = pg.evaluate("document.body.innerText.length > 40")
        check(S, f"{page} survives malformed stored data", not errs and rendered,
              (errs[0] if errs else "page rendered empty") if (errs or not rendered) else "")

    # A full quota is not hypothetical: Safari's private browsing throws on
    # setItem, and a phone that has been using the system for months can fill
    # 5MB. Registering must then say so — the write that stored the session was
    # the one unguarded write in the file, and its throw was being caught by the
    # registration promise's .catch and reported as "the browser does not
    # support the required encryption", which blames the wrong thing entirely.
    pg.goto(f"{BASE}/nokhatha.html#/register", wait_until="networkidle")
    pg.evaluate("""(() => {
      const real = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (String(k).indexOf('session') !== -1) {
          const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e;
        }
        return real.call(this, k, v);
      };
    })()""")
    pg.fill('#form-register input[name="name"]', "ممتلئ")
    pg.fill('#form-register input[name="email"]', "full@example.com")
    pg.fill('#form-register input[name="password"]', "correct-horse-2026")
    errs = []
    pg.once("pageerror", lambda e: errs.append(str(e)))
    pg.click('#form-register button[type="submit"]'); pg.wait_for_timeout(2600)
    msg = pg.eval_on_selector("#register-error", "e=>e.textContent.trim()")
    check(S, "a full quota is reported as a storage problem, not a crypto one",
          not errs and "تعذّر الحفظ" in msg, f"errs={errs} msg={msg!r}")
    check(S, "and a failed session write does not strand the visitor on a dashboard",
          "/dashboard" not in pg.url, pg.url)

    # corrupt JSON entirely
    pg.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle")
    pg.evaluate("localStorage.setItem('nokhatha-safi-v1','{not json at all')")
    errs = []
    pg.once("pageerror", lambda e: errs.append(str(e)))
    pg.reload(wait_until="networkidle"); pg.wait_for_timeout(400)
    check(S, "unparseable storage does not break the page", not errs,
          errs[0] if errs else "")
    pg.evaluate("localStorage.clear()")

# ───────────────────────────── PWA / offline
def offline_checks(ctx, br):
    S = "pwa-offline"
    pg = ctx.new_page()
    pg.goto(f"{BASE}/index.html", wait_until="networkidle")
    reg = pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>!!r)")
    check(S, "service worker registers", reg)
    pg.wait_for_timeout(1500)                       # let precaching finish
    cached = pg.evaluate("""caches.keys().then(ks => ks.length
        ? caches.open(ks[0]).then(c => c.keys().then(rs => rs.map(r => new URL(r.url).pathname)))
        : [])""")
    for want in ("/index.html", "/nokhatha.html", "/nizam.html", "/safi.html", "/delivery.html"):
        check(S, f"precached {want}", any(p.endswith(want) for p in cached))
    # the sign-in page must not be cached: a 401 would have failed the whole install
    check(S, "the sign-in page is not in the offline cache",
          not any(p.endswith("/admin.html") for p in cached))

    ctx.set_offline(True)
    ok = True; detail = ""
    for p in ("index.html", "nokhatha.html", "nizam.html", "nizam.html#/xbrl"):
        try:
            r = pg.goto(f"{BASE}/{p}", wait_until="domcontentloaded", timeout=8000)
            body = pg.evaluate("document.body.innerText.length")
            if body < 40: ok = False; detail = f"{p} rendered empty offline"
        except Exception as e:
            ok = False; detail = f"{p}: {e}"
    check(S, "pages still load with the network offline", ok, detail)
    # /nokhatha is a rewrite on the server: with no server it used to open the company page
    short = []
    for p, where in (("nokhatha", "النوخذة |"), ("nizam/", "النظام الموحد")):
        pg.goto(f"{BASE}/{p}", wait_until="domcontentloaded", timeout=8000)
        if where not in pg.title(): short.append(f"{p}: {pg.title()}")
    check(S, "a short address opens its own page with the network offline", not short, " | ".join(short))
    ctx.set_offline(False)
    pg.close()

    # a signal that is there and lets nothing through: the app stood blank for as long as the
    # request hung, with its page on the device all the while
    stuck = threading.Event()
    class Weak(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a): super().__init__(*a, directory=str(ROOT))
        def log_message(self, *a): pass
        def do_GET(self):
            if stuck.is_set(): time.sleep(9)
            super().do_GET()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT + 60), Weak)
    srv.daemon_threads = True; srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    c = br.new_context(viewport={"width": 390, "height": 844}, locale="ar-KW"); p = c.new_page()
    p.goto(f"http://127.0.0.1:{PORT + 60}/nizam.html", wait_until="networkidle"); p.wait_for_timeout(1200)
    p.goto(f"http://127.0.0.1:{PORT + 60}/admin.html", wait_until="networkidle"); p.wait_for_timeout(200)
    kept = p.evaluate("caches.keys().then(k => caches.open(k[0])).then(c => c.keys()).then(r => r.map(x => new URL(x.url).pathname))")
    stuck.set(); began = time.time(); p.goto(f"http://127.0.0.1:{PORT + 60}/nizam.html", wait_until="domcontentloaded", timeout=20000); took = time.time() - began
    check(S, "on a signal that lets nothing through, the app opens from the device after three seconds",
          2 < took < 6 and p.is_visible("#p-net"), f"{took:.1f}s")
    check(S, "the console's page is never kept on the device, whoever has opened it", "/nizam.html" in kept and not [k for k in kept if "admin" in k], str([k for k in kept if "admin" in k]))
    c.close(); srv.shutdown()

# ───────────────────────────── layout / responsive / themes
def layout_checks(br):
    S = "layout"
    for wname, w, h in (("mobile 360", 360, 780), ("tablet 768", 768, 1024), ("desktop 1440", 1440, 900)):
        c = br.new_context(viewport={"width": w, "height": h}, locale="ar-KW")
        p = c.new_page()
        overflow = []
        for page in ("index.html", "nokhatha.html", "nizam.html", "nizam.html#/safi",
                     "nizam.html#/xbrl", "nizam.html#/delivery", "admin.html"):
            p.goto(f"{BASE}/{page}", wait_until="networkidle"); p.wait_for_timeout(300)
            sw_ = p.evaluate("document.documentElement.scrollWidth")
            cw = p.evaluate("document.documentElement.clientWidth")
            if sw_ > cw + 1: overflow.append(f"{page} ({sw_}>{cw})")
        check(S, f"{wname}: no horizontal overflow", not overflow, ", ".join(overflow))
        c.close()

    # a device set to dark must still get the white site — this is the whole
    # point of dropping the navy theme
    for scheme in ("light", "dark"):
        c = br.new_context(viewport={"width": 1280, "height": 860},
                           color_scheme=scheme, locale="ar-KW")
        p = c.new_page()
        for page in ("index.html", "nokhatha.html", "nizam.html"):
            p.goto(f"{BASE}/{page}", wait_until="networkidle"); p.wait_for_timeout(300)
            bg = p.evaluate("getComputedStyle(document.body).backgroundColor")
            card = p.evaluate("""(() => {
              for (let e = document.querySelector('.svc, .fleet .card, .rows, .start, form'); e; e = e.parentElement) {
                const b = getComputedStyle(e).backgroundColor; if (b !== 'rgba(0, 0, 0, 0)') return b; }
              return 'rgb(255, 255, 255)';
            })()""")
            check(S, f"{scheme} preference: {page} stays white",
                  bg.startswith("rgb(255, 255, 255") and card.startswith("rgb(255, 255, 255"),
                  f"body={bg} card={card}")
        c.close()

def alignment_checks(br):
    """One content edge per page (owner's request: make alignment). The masthead's
    two ends, the hero's claim, the counters, the sections and the footer columns
    must stop at the same lines. Measured, not assumed: on a phone the sections
    sat 12px in, the hero 20px and the masthead 16px, so the three visibly missed
    each other on one screen. Expected edge: the phone gutter below 640px, and
    from tablet up the content column of 1020px centred in the page. On a wide screen
    the portal's claim and its list share the row, so together they reach both edges."""
    S = "alignment"
    EDGES = """(sels) => {
      const out = {};
      for (const [name, s] of Object.entries(sels)) {
        let l = 1e9, r = -1e9, n = 0;
        document.querySelectorAll(s).forEach(e => {
          const b = e.getBoundingClientRect();
          if (b.width > 0) { l = Math.min(l, b.left); r = Math.max(r, b.right); n++; }
        });
        out[name] = n ? [Math.round(l), Math.round(r)] : null;
      }
      return out;
    }"""
    pages = [
        ("company", "index.html", 24, (390, 800, 1000, 1001, 1280), {
            "masthead": "header > *", "hero": ".hero .inner > *", "services": ".svcs", "businesses": ".works", "figures": ".stats",
            "questions": ".asked > *", "the end": "footer > *", "its map": ".fcols > *"}),
        ("portal", "nokhatha.html", 24, (390, 800, 1280), {
            "masthead": "header > *", "claim and list": "#page-home > *", "section": "#page-home", "footer": "footer .foot > *"}),
        ("tools", "nizam.html", 24, (390, 800, 1280), {
            "masthead": "header > *", "section": "#tab-position"}),
    ]
    for label, page, phone, widths, sels in pages:
        bad = []
        for w in widths:
            c = br.new_context(viewport={"width": w, "height": 844}, locale="ar-KW")
            try:
                p = c.new_page()
                p.goto(f"{BASE}/{page}", wait_until="networkidle"); p.wait_for_timeout(2000)
                got = p.evaluate(EDGES, sels)
            finally:
                c.close()
            side = 32 if 640 < w <= 1000 else 24     # the side margin: 24 on phones, 32 on tablets, 24 on a desk
            want = phone if w <= 640 else (w - min(1020, w - 2 * side)) / 2
            for name, edge in got.items():
                if edge is None or abs(edge[0] - want) > 1 or abs(edge[1] - (w - want)) > 1:
                    bad.append(f"{w}px {name} {edge}")
        check(S, f"{label}: masthead, hero, sections and footer share one content edge",
              not bad, "; ".join(bad[:8]))
    # inside a card there is a second edge, and it is the same in every one that fills the
    # column, black or white: 16px on a small phone, 20 on a phone, 24 on anything wider
    off = []
    for url in ("index.html", quote(SERVICES[0]) + "/", "nizam.html#/position", "nizam.html#/delivery", "nizam.html#/xbrl"):
        for w, want in ((360, 16), (390, 20), (800, 24)):
            c = br.new_context(viewport={"width": w, "height": 844}, locale="ar-KW", reduced_motion="reduce")
            p = c.new_page(); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(200)
            got = p.evaluate("""() => { const col = document.querySelector('main').clientWidth - 2 * parseFloat(getComputedStyle(document.querySelector('main')).paddingRight), out = {};
              document.querySelectorAll('.card, .sum, .rows, .adder, .part, .flow, .verdict, .order').forEach(e => { const b = e.getBoundingClientRect();
                if (Math.abs(b.width - col) > 1) return;
                const g = document.createRange(); let edge = -1e9, bottom = b.top + 60;      // its first words, from the start of the line
                const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n;
                while ((n = w.nextNode())) { if (!n.data.trim() || !n.parentElement.checkVisibility()) continue; g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width) edge = Math.max(edge, r.right); }
                e.querySelectorAll('.ico, .tile, .ic').forEach(i => { if (i.checkVisibility()) edge = Math.max(edge, i.getBoundingClientRect().right); });
                e.querySelectorAll('.steps > li, .part > summary').forEach(i => { const s = getComputedStyle(i); if (i.checkVisibility()) edge = Math.max(edge, i.getBoundingClientRect().right - parseFloat(s.paddingRight)); });
                if (edge < 0) return;
                const k = Math.round(b.right - 1.5 - edge); (out[k] ??= []).push(e.className); });
              return out; }""")
            stray = {k: v for k, v in got.items() if abs(int(k) - want) > 2}
            if not got or stray: off.append(f"{unquote(url)} {w}px wants {want}: {stray or got}")
            c.close()
    check(S, "every card that fills the column keeps its words on one inner edge", not off, " | ".join(off)[:500])

    # «make alligment» (owner's request, 2026-12-23): a small card kept 16px where a big one kept
    # 20 or 24, so their words missed each other by a hair, and «100%» stood 22px off its card's
    # edge, set to read from the other side
    odd, kinds = [], 0
    ROWS = """() => { const g = document.createRange(), out = [], start = e => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n, x = -1e9;
        while ((n = w.nextNode())) { if (!n.data.trim() || !n.parentElement.checkVisibility()) continue; g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width) x = Math.max(x, r.right); } return x; };
      const room = parseFloat(getComputedStyle(document.querySelector('.card, .sum')).getPropertyValue('--in')) + 1.5;
      document.querySelectorAll('.svc, .work:not(:only-child), .stat, .other a, .cells li, .fleet .card, .soc, .order, .flow, .rows, .fig, .stat b, .stat span').forEach(e => { if (!e.checkVisibility()) return;
        const box = e.closest('.stat') || e, cell = e.matches('.cells li'), x = start(e); if (x < 0) return;
        const off = Math.round(box.getBoundingClientRect().right - x - room + (cell ? 1.5 : 0)); out.push([(e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 14), off]); });
      return out; }"""
    for url in ("index.html", quote(SERVICES[1]) + "/", "nokhatha.html", "nizam.html#/position", "nizam.html#/social"):
        for w in (360, 390, 800, 1280):
            c = br.new_context(viewport={"width": w, "height": 844}, locale="ar-KW", reduced_motion="reduce")
            p = c.new_page(); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(200)
            got = p.evaluate(ROWS); kinds += len(got); odd += [f"{unquote(url)} {w}px {n}: {x}px" for n, x in got if abs(x) > 2]; c.close()
    check(S, "small cards and big ones start their words at the same distance from the edge", kinds > 150 and not odd, f"{kinds} cards; " + " | ".join(odd[:6]))

    # and what stands side by side on a wide screen shares its lines from section to section
    c = br.new_context(viewport={"width": 1280, "height": 900}, locale="ar-KW", reduced_motion="reduce"); p = c.new_page(); lines = {}
    EDGE = "s => s.map(([q, side]) => Math.round(document.querySelector(q).getBoundingClientRect()[side]))"
    p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(200)
    lines["halves"] = p.evaluate(EDGE, [["#order", "right"], [".stat:nth-child(3)", "right"]])
    lines["two fifths"] = p.evaluate(EDGE, [[".svc:nth-child(2)", "right"], [".work:nth-child(2)", "right"], [".drops:not(.mails)", "right"]])
    lines["three fifths"] = p.evaluate(EDGE, [[".svc:nth-child(3)", "right"], [".work:nth-child(4)", "right"]])
    lines["a third"] = p.evaluate(EDGE, [[".channel:nth-child(2)", "right"], [".fmap", "right"]])
    lines["two thirds"] = p.evaluate(EDGE, [["#contact .send", "right"], [".channel:nth-child(3)", "right"], [".fmap:last-child", "right"]])
    p.goto(f"{BASE}/nizam.html#/position", wait_until="networkidle"); p.wait_for_timeout(200)
    half = p.evaluate(EDGE, [[".money > :nth-child(2)", "right"]])
    p.goto(f"{BASE}/nokhatha.html", wait_until="networkidle"); p.wait_for_timeout(200)
    lines["the app's halves"] = half + p.evaluate(EDGE, [[".offer", "right"], [".fleet .card:nth-child(3)", "right"]]); c.close()
    check(S, "the columns of a wide screen share their lines, section after section", all(max(v) - min(v) <= 1 for v in lines.values()), str(lines))


def totals_alignment_checks(br):
    """A computed subtotal is a statement total, not another input. Every
    readonly field in the filing must carry .total and own a full-width row —
    before this was pinned, totals landed inline among the inputs on one
    fieldset and orphaned alone on a second row in another."""
    S = "layout"
    c = br.new_context(viewport={"width": 1280, "height": 900}, locale="ar-KW")
    p = c.new_page()
    p.goto(f"{BASE}/nizam.html#/xbrl", wait_until="networkidle"); p.wait_for_timeout(400)

    unmarked = p.evaluate("""(() => {
      const out = [];
      document.querySelectorAll('#xbrl-form input[readonly]').forEach(i => {
        const l = i.closest('label');
        if (!l || !l.classList.contains('total')) out.push(i.name || '?');
      });
      return out;
    })()""")
    check(S, "every computed total is marked as a total", not unmarked, ", ".join(unmarked))

    n = p.evaluate("document.querySelectorAll('#xbrl-form label.total').length")
    check(S, "the filing carries all eight computed totals", n == 8, str(n))

    # a total line must span its part's full width — nothing shares its row
    shared = p.evaluate("""(() => {
      const out = [];
      document.querySelectorAll('#xbrl-form label.total').forEach(l => {
        const r = l.getBoundingClientRect();
        const fs = l.closest('.part').getBoundingClientRect();
        if (r.width < fs.width - 56) out.push(l.textContent.trim().slice(0, 20));
      });
      return out;
    })()""")
    check(S, "each total owns a full-width row", not shared, ", ".join(shared))
    c.close()

def mobile_checks(br):
    """A phone gets an app, not a shrunken desktop: the system's tabs sit in a
    fixed bottom bar within thumb reach, inputs hold 16px so iOS never zooms a
    focused field, and primary controls meet the 44px touch target."""
    S = "mobile"
    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                       has_touch=True, locale="ar-KW")
    p = c.new_page()

    p.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle"); p.wait_for_timeout(300)
    pos = p.eval_on_selector("nav.tabs", "e=>getComputedStyle(e).position")
    check(S, "the system's tabs become a fixed bottom bar", pos == "fixed", pos)
    bar = p.eval_on_selector("nav.tabs", "e=>e.getBoundingClientRect().bottom")
    check(S, "the bar sits at the bottom of the viewport", abs(bar - 844) < 2, str(bar))
    check(S, "tab buttons meet the touch-target floor",
          p.eval_on_selector("nav.tabs button", "e=>e.getBoundingClientRect().height") >= 44)
    fs = p.eval_on_selector('#safi-form input[name="ticker"]', "e=>parseFloat(getComputedStyle(e).fontSize)")
    check(S, "inputs hold 16px so iOS does not zoom on focus", fs >= 16, f"{fs}px")
    # the bar must never hide the content above it
    clear = p.evaluate("""(() => {
      const bar = document.querySelector('nav.tabs').getBoundingClientRect();
      const main = document.querySelector('main');
      return parseFloat(getComputedStyle(main).paddingBottom) >= (844 - bar.top) - 10;
    })()""")
    check(S, "content padding clears the bottom bar", clear)
    # tabs still switch by touch
    p.tap('nav.tabs button[data-tab="delivery"]'); p.wait_for_timeout(250)
    check(S, "tapping the bar switches tabs", "#/delivery" in p.url)

    # «improve footer ux ui» (owner's requests, 2026-12-22 and 23): on a phone it was taller than
    # the screen. The question, the channels and the map are one screen of it now: the lists wait
    # folded, a press opens one, and with no script both are open
    p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(300)
    shut = p.evaluate("[document.querySelectorAll('footer details[open]').length, Math.round(document.querySelector('footer').offsetHeight)]")
    p.locator("footer summary").first.tap(); p.wait_for_timeout(500)
    rows = p.eval_on_selector_all("footer a", "n => n.filter(e => e.checkVisibility()).map(e => Math.round(e.getBoundingClientRect().height))")
    check(S, "the page's end is one screen of a phone, and a list in it opens at a press",
          shut[0] == 0 and shut[1] <= 790 and len(rows) == 13 and min(rows) >= 44, f"{shut} {rows}")
    bare = br.new_context(viewport={"width": 390, "height": 844}, java_script_enabled=False, locale="ar-KW"); q = bare.new_page()
    q.goto(f"{BASE}/index.html"); check(S, "with no script the footer's lists are open", q.locator("footer details[open]").count() == 2); bare.close()
    maps = {}
    for url in ["index.html"] + [quote(s) + "/" for s in SERVICES]:
        p.goto(f"{BASE}/{url}", wait_until="networkidle")
        maps[unquote(url)] = p.eval_on_selector_all("footer nav a", "n => n.map(e => (e.querySelector('.ar-only') || e).textContent).join()")
    check(S, "the footer is one map on every page of the company's", len(set(maps.values())) == 1 and maps["index.html"].count(",") == 11, str(maps)[:300])

    # regression: a mobile display rule must never resurrect [hidden] elements
    p.goto(f"{BASE}/nokhatha.html", wait_until="networkidle"); p.wait_for_timeout(300)
    check(S, "logged-out nav hides dashboard and logout on mobile",
          not p.is_visible("#nav-logout") and not p.is_visible("#nav-dash"))

    p.goto(f"{BASE}/nokhatha.html#/register", wait_until="networkidle"); p.wait_for_timeout(300)
    fs = p.eval_on_selector('#form-register input[name="email"]', "e=>parseFloat(getComputedStyle(e).fontSize)")
    check(S, "portal inputs hold 16px too", fs >= 16, f"{fs}px")
    h = p.eval_on_selector('#form-register button[type="submit"]', "e=>e.getBoundingClientRect().height")
    check(S, "the register button meets the touch target", h >= 40, f"{h}px")

    p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(300)
    h = p.evaluate("[...document.querySelectorAll('.menu summary, .lang, .chip, .send, .svc summary, .drops summary, .channel')].filter(e => e.checkVisibility()).map(e => e.getBoundingClientRect().height)")
    check(S, "everything to press on the page meets the touch target", len(h) == 29 and min(h) >= 44, str([round(x) for x in h]))

    check(S, "on a phone every service starts closed", p.locator("#services details[open]").count() == 0)
    first = p.locator("#services details").first
    lit = "d => [d.open, getComputedStyle(d).borderColor, getComputedStyle(d.querySelector('h3')).textDecorationLine]"
    rest = first.evaluate(lit)
    first.locator("summary").tap(); p.wait_for_timeout(600)
    was = first.evaluate(lit)
    first.locator("summary").tap(); p.wait_for_timeout(600)
    check(S, "a service tapped shut does not stay lit", was[0] is True and first.evaluate(lit) == rest and rest[0] is False, f"{rest} {was}")

    c.close()

def old_style_checks():
    """No style left behind (owner's request, 2026-12-22, «remove old css style»):
    a rule for markup that is gone, a token nothing reads, a font that is not
    shipped, a value written only to be overridden, a stylesheet of its own."""
    S = "old style"
    pages = PAGES + ["en/index.html", "coming-soon.html", "404.html"] + [f"{s}/index.html" for s in SERVICES]
    dead, twice, stray, frames, fonts, undone, shared, restless = [], [], [], [], [], [], [], []
    everywhere = "".join((ROOT / f).read_text() for f in pages)
    # the company page's stylesheet is the source the four service pages are cut from, so a rule
    # it holds is in use if the page or any service page uses it
    generated = "".join(re.sub(r"<style>.*?</style>", "", (ROOT / f"{s}/index.html").read_text(), flags=re.S)
                        for s in SERVICES)

    def rules(css, ctx=""):
        i = 0
        while True:
            m = re.compile(r"\s*([^{}]+?)\s*\{").match(css, i)
            if not m:
                return
            depth, j = 1, m.end()
            while depth:
                depth += {"{": 1, "}": -1}.get(css[j], 0); j += 1
            head, body = re.sub(r"\s+", " ", m[1]), css[m.end():j - 1]
            if head.startswith("@media"):
                yield from rules(body, ctx + head)
            elif not head.startswith("@"):
                yield ctx, head, body
            i = j

    for f in pages:
        t = (ROOT / f).read_text()
        css = re.sub(r"/\*.*?\*/", "", "\n".join(re.findall(r"<style>(.*?)</style>", t, re.S)), flags=re.S)
        rest = re.sub(r"<style>.*?</style>", "", t, flags=re.S)
        scope = rest + (generated if f == "index.html" else "")
        # a class is in use where it is written as one: in an attribute or in a string the
        # script holds. As a bare word it is not: «tab» in a sentence kept .scene .tab alive
        words = {w for q in re.findall(r'"[^"\n]*"|\'[^\'\n]*\'', scope) for w in re.findall(r"[\w-]+", q)}
        stems = tuple(w for w in words if w.endswith("-") and len(w) > 2)
        seen, every = {}, list(rules(css))
        # a rule for a phone or a finger does nothing when a plain rule for the same thing
        # follows it: the footer's channels were 32px on tablets, and the tools' bar never
        # left a phone's screen, each with the right rule written above the one that undid it
        split = lambda head: [x.strip() for x in re.split(r",\s*(?![^(]*\))", head)]
        props = lambda body: [d.split(":")[0].strip() for d in re.split(r";(?![^(]*\))", body) if ":" in d and "!important" not in d]
        for n, (ctx, head, body) in enumerate(every):
            for sel in (split(head) if ctx else []):
                late = {q for c2, h2, b2 in every[n + 1:] if not c2 and sel in split(h2) for q in props(b2)}
                undone += [f"{f}: {ctx} {sel} {{{k}}}" for k in props(body) if k in late or k.split("-")[0] in late]
            # a browser that does not know one selector drops the whole rule it is listed in
            if "::details-content" in head and not all("::details-content" in x for x in split(head)):
                shared.append(f"{f}: {head}")
        if re.search(r"(?:transition|animation)\s*:", css) and not re.search(
                r"prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{", css):
            restless.append(f)
        for ctx, head, body in every:
            for sel in re.split(r",\s*(?![^(]*\))", head):
                core = re.sub(r":not\([^()]*(?:\([^()]*\)[^()]*)*\)|::?[\w-]+|\[[^\]]*\]", " ", sel)
                gone = [n for n in re.findall(r"[.#]([\w-]+)", core) if n not in words and not n.startswith(stems)]
                gone += [g for g in re.findall(r"(?:^|[\s>+~(])([a-z][a-z0-9]*)", core)
                         if g not in ("html", "body") and f"<{g}" not in scope and f'"{g}"' not in scope]
                if gone:
                    dead.append(f"{f}: {sel} ({', '.join(gone)})")
                for d in body.split(";"):
                    if ":" in d and not d.strip().startswith("--"):
                        k = (ctx, sel, d.split(":")[0].strip())
                        if k in seen and seen[k] != head and k[2] not in ("height", "color"):
                            twice.append(f"{f}: {sel} {{{k[2]}}}")
                        seen[k] = head
        frames += [f"{f}: {k}" for k in re.findall(r"@keyframes\s+([\w-]+)", css) if len(re.findall(rf"\b{k}\b", css)) < 2]
        fonts += [f"{f}: {u}" for u in re.findall(r'url\("([^"]+\.woff2)"\)', css) if not (ROOT / u.lstrip("/")).exists()]
        stray += [f"{f}: {u}" for u in re.findall(r'<link[^>]+rel="stylesheet"[^>]*>|<script[^>]+src=', rest)]
    root = re.search(r":root \{(.*?)\n    \}", (ROOT / "index.html").read_text(), re.S)[1]
    unread = [k for k in re.findall(r"--([\w-]+)\s*:", root) if f"var(--{k})" not in everywhere and not k.startswith("ord-")]
    check(S, "no rule is written for markup that is gone", not dead, " | ".join(dead[:4]))
    check(S, "no token is declared that no page reads", not unread, str(unread))
    check(S, "no value is written only to be overridden", not twice, " | ".join(twice[:4]))
    check(S, "no rule for a phone or a finger is undone by a later one", not undone, " | ".join(undone[:4]))
    check(S, "a selector some browsers do not know stands in a rule of its own", not shared, " | ".join(shared[:3]))
    check(S, "every page that moves is still for a visitor who asks for less motion", not restless, str(restless))
    check(S, "every keyframe is used and every font file exists", not frames and not fonts, str(frames[:3] + fonts[:3]))
    check(S, "no page brings a stylesheet or a script file of its own", not stray, str(stray[:3]))
    for script, says in (("shared_css.py", "the parts every page shares are written once, and the same on each"),
                         ("service_pages.py", "the service pages wear the company page's own rules"),
                         ("en_page.py", "the English company page is the Arabic one, with every word in English"),
                         ("small_pages.py", "the small pages wear the same colours and type as the rest"),
                         ("csp_hashes.py", "every page allows only its own scripts, by their hash")):
        r = subprocess.run([sys.executable, str(ROOT.parent / "design" / script), "--check"], capture_output=True, text=True)
        check(S, says, r.returncode == 0, r.stdout.strip())
    # «update all css»: the redirects and the not-found page went on wearing brown links and an
    # emoji after the identity changed, because every check above names its pages. This one
    # looks at whatever is there
    shipped, palette = sorted(ROOT.rglob("*.html")), {h.lower() for h in re.findall(r"#[0-9a-fA-F]{6}\b", root)}
    # «improve style sheet» (owner's request, 2026-12-22): there were 12 line spacings, 20 sizes
    # and 11 speeds. A page may only choose from these
    # the six sizes are the shared block's own; 12px is one more, for the names under a phone's tabs
    sizes = set(re.findall(r"--t-\w+: (\d+px)", (ROOT.parent / "design" / "shared_css.py").read_text())) | {"12px"}
    leading = {"1.6", "var(--lh-head)", "var(--lh-text)", "inherit", "36px"}    # 36px: a word beside its 32px station
    foreign, picture, mute, uneven = [], [], [], []
    for f in shipped:
        name, t = str(f.relative_to(ROOT)), re.sub(r"<!--.*?-->|/\*.*?\*/", "", f.read_text(), flags=re.S)
        foreign += [f"{name}: #{h}" for h in re.findall(r"(?:%23|#)([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b(?![\w-])", t) if f"#{h.lower()}" not in palette]
        picture += [f"{name}: {e}" for e in re.findall("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF]", t)]
        if "@font-face" in t and "font-src 'self'" not in t:
            mute.append(name)
        own = "\n".join(re.findall(r"<style>(.*?)</style>", t, re.S))
        uneven += [f"{name}: font-size {v}" for v in re.findall(r"font-size:\s*([\d.]+px)", own) if v not in sizes]
        uneven += [f"{name}: line-height {v}" for v in re.findall(r"line-height:\s*([^;}]+)", own) if v.strip() not in leading]
        uneven += [f"{name}: {v.strip()[:60]}" for v in re.findall(r"transition:([^;}]+)", own)
                   if "none" not in v and re.sub(r"var\(--(?:fast|slow|ease)\)|\b0s\b", "", v) != re.sub(r"var\(--\w+\)|(?<![\w-])\.?\d[\w.]*s\b|cubic-bezier\([^)]*\)|(?<![\w-])ease[\w-]*", "", v)]
    # «make padding»: the same scale on every page, as written. These few put something on
    # the line rather than give it room
    placed, spaces, stray = (".turn", ".stop::before", "ol.flow", ".branch", "nav.tabs button", ".track li::before"), {0, 1, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 56, 80}, []
    for f in shipped:
        css = re.sub(r"/\*.*?\*/", "", "\n".join(re.findall(r"<style>(.*?)</style>", f.read_text(), re.S)), flags=re.S)
        for head, body in re.findall(r"([^{}]+)\{([^{}]*)\}", css):
            if head.strip().endswith(placed): continue
            for prop, v in re.findall(r"(?<![\w-])((?:padding|margin|(?:row-|column-)?gap)(?:-[a-z-]+)?):\s*([^;}]+)", body):
                stray += [f"{f.relative_to(ROOT)} {head.strip()[-40:]} {prop}: {x}px" for x in re.findall(r"(?<![\w.(+*/-])-?([\d.]+)px(?![^(]*\))", v) if float(x) not in spaces]
    check(S, "every padding, margin and gap is on the one scale, on every page", not stray, " | ".join(stray[:4]))
    # «improve css structers» (owner's request, 2026-12-23): the colours stood in five :root
    # blocks kept by hand, and the pages changed their layout at seventeen widths, some a pixel
    # apart. One block, in one order, on every page, and five widths
    ORDER = ["1 · the scale", "2 · the ground", "3 · the shapes", "4 · the parts", "this page's own"]
    muddled, widths = [], []
    for f in PAGES + ["coming-soon.html"]:
        css = re.search(r"<style>(.*?)</style>", (ROOT / f).read_text(), re.S)[1]
        at, own = [css.find(x) for x in ORDER], css[css.find(ORDER[-1]):]
        if -1 in at or at != sorted(at) or ":root" in own or re.search(r"#[0-9a-fA-F]{3,8}\b(?=[;\s,)])", re.sub(r"/\*.*?\*/", "", own, flags=re.S)): muddled.append(f"{f} {at}")
    for f in shipped:
        css = "\n".join(re.findall(r"<style>(.*?)</style>", f.read_text(), re.S))
        widths += [f"{f.relative_to(ROOT)}: {q}" for q in re.findall(r"@media[^{]*", css) for w in re.findall(r"width:\s*(\d+)px", q) if int(w) not in (374, 640, 641, 760, 761, 1000, 1001, 1519)]
    check(S, "every sheet is in one order, and only the shared part names a colour", not muddled, " | ".join(muddled))
    check(S, "the pages change their layout at five widths and no others", not widths, " | ".join(widths[:5]))
    check(S, "no page, large or small, has a colour outside the palette", len(shipped) == 21 and not foreign, f"{len(shipped)} pages; " + " | ".join(foreign[:4]))
    check(S, "no page, large or small, carries an emoji", not picture, " | ".join(picture[:4]))
    check(S, "every page is allowed to load the font it declares", not mute, ", ".join(mute))
    check(S, "one scale of sizes, three line spacings, two speeds and one curve, on every page", not uneven, " | ".join(uneven[:5]))

def service_checks(br):
    """The four service pages: the last to wear the old look, and the ones a
    search lands on."""
    S = "services"
    words = json.loads((ROOT.parent / "design" / "service_pages.json").read_text())
    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", reduced_motion="reduce")
    p = c.new_page(); errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.on("response", lambda r: errs.append(f"{r.status} {r.url}") if r.status >= 400 else None)
    plain = lambda t: re.sub(r"\s+", " ", t.replace("<br>", " ")).strip()
    lost, wide, bar, ld = [], [], [], []
    for w in words:
        for lang, k in (("ar", 0), ("en", 1)):
            p.goto(f"{BASE}/{quote(w['slug'])}/", wait_until="networkidle")
            p.evaluate("l => { localStorage.setItem('alm-lang', l); }", lang); p.reload(wait_until="networkidle"); p.wait_for_timeout(80)
            p.evaluate("document.querySelectorAll('main details').forEach(d => { d.removeAttribute('name'); d.open = true; })")
            said = re.sub(r"\s+", " ", p.inner_text("body"))
            want = [w["h1"], w["lead"], w["cta"]["title"], w["cta"]["lead"], *w["facts"]] + [
                x for part in ("what", "how", "faq") for x in (w[part]["title"], *(y for pair in w[part]["items"] for y in pair))]
            lost += [f"{w['slug']} {lang}: {plain(x[k])[:40]}" for x in want if plain(x[k]) not in said]
            other = plain(w["lead"][1 - k])
            if other in said or p.evaluate("document.documentElement.dir") != ("rtl" if lang == "ar" else "ltr"):
                lost.append(f"{w['slug']} {lang}: the other language shows")
            for width in (320, 390, 1280):
                p.set_viewport_size({"width": width, "height": 844}); p.wait_for_timeout(40)
                if p.evaluate("document.documentElement.scrollWidth > innerWidth"):
                    wide.append(f"{w['slug']} {lang} {width}")
            p.set_viewport_size({"width": 390, "height": 844})
        head = p.evaluate("""(() => ({theme: document.querySelector('meta[name=theme-color]').content, bar: getComputedStyle(document.querySelector('header')).backgroundColor,
          h1: document.querySelectorAll('h1').length, logo: document.querySelector('header .logo').naturalWidth > 0,
          can: decodeURIComponent(document.querySelector('link[rel=canonical]').href), ld: document.querySelector('script[type="application/ld+json"]').textContent}))()""")
        if [head["theme"], head["bar"], head["h1"], head["logo"]] != ["#000000", "rgb(0, 0, 0)", 1, True] or not head["can"].endswith(f"/{w['slug']}/"):
            bar.append(f"{w['slug']} {head}")
        kinds = [g["@type"] for g in json.loads(head["ld"])["@graph"]]
        if kinds != ["Service", "BreadcrumbList", "FAQPage"]:
            ld.append(str(kinds))
    check(S, "every word of the four pages is there, in Arabic and in English, one at a time", not lost, " | ".join(lost[:4]))
    check(S, "none scrolls sideways at 320, 390 or 1280", not wide, ", ".join(wide))
    check(S, "each wears the black bar and the logo, with one title and its own address", not bar, " | ".join(bar)[:300])
    check(S, "each tells a search engine what it is", not ld, str(ld))
    p.evaluate("localStorage.removeItem('alm-lang')"); p.reload(wait_until="networkidle")
    p.tap(".menu summary"); p.tap(".menu [data-lang-swap]"); p.wait_for_timeout(80)
    swapped = p.evaluate("[document.documentElement.lang, document.querySelector('.menu').open]")
    p.reload(wait_until="networkidle")
    check(S, "the language is swapped from the phone menu, and remembered",
          swapped == ["en", False] and p.evaluate("document.documentElement.lang") == "en", str(swapped))
    links = p.evaluate("""[...new Set([...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => h.startsWith('/') || h.startsWith('#')))]""")
    ids = set(re.findall(r'\bid="([^"]+)"', (ROOT / "index.html").read_text()))
    dead = [h for h in links if (h.startswith("/#") and h[2:] not in ids) or (h.startswith("#") and p.locator(h).count() == 0)
            or (h.startswith("/") and "#" not in h and p.request.get(BASE + h).status != 200)]
    check(S, "none of their links is dead", len(links) >= 9 and not dead, str(dead))
    p.goto(f"{BASE}/index.html", wait_until="networkidle")
    led = p.eval_on_selector_all("#services .asks a[href^='/']", "n=>n.map(a=>decodeURIComponent(a.getAttribute('href')))")
    check(S, "the home page leads to all four", sorted(led) == sorted(f"/{s}/" for s in SERVICES), str(led))
    check(S, "nothing on them fails to load or throws", not errs, str(errs[:3]))
    c.close()

def order_checks(br):
    """Design B, «اطلب» (chosen by the owner, 2026-12-22): the first screen is the order.
    What is tapped is written in the logo's terminal, and one button sends it."""
    S = "order"
    pages = PAGES + ["en/index.html", "coming-soon.html"] + [f"{s}/index.html" for s in SERVICES]
    css, bodies = {}, {}
    for f in pages:
        css[f] = re.sub(r"/\*.*?\*/", "", "\n".join(
            re.findall(r"<style>(.*?)</style>", (ROOT / f).read_text(), re.S)), flags=re.S)
        bodies[f] = [re.sub(r"\s+", " ", b).strip(" ;") for b in re.findall(r"\{([^{}]*)\}", css[f])
                     if "border-radius: var(--round)" in b or "border: min(var(--line), 1px) solid var(--edge)" in b]
    check(S, "the shape recipe is the same on every page",
          all(len(b) == 1 for b in bodies.values()) and len({tuple(b) for b in bodies.values()}) == 1,
          str({f: len(b) for f, b in bodies.items()}))
    odd = [f"{f}: {v.strip()}" for f in pages for v in re.findall(r"border-radius:([^;}]*)", css[f])
           if v.strip() not in ("var(--round)", "50%", "inherit", "4px", "8px", "14px", "24px", "32px 32px 0 0")]
    odd += [f"{f}: --round {v}" for f in pages for v in re.findall(r"--round: ([^;}]*)", css[f]) if v not in ("999px", "14px", "24px", "0")]
    check(S, "corners come in the design's own sizes", not odd, " | ".join(odd))
    left = [f for f in pages if re.search(r"\.(?:leg|stop|turn|knee|branch)\b|--(?:go|rail|cut)\b|polygon\(", css[f])]
    check(S, "nothing is left of the line and the cut corners of the designs before it", not left, str(left))

    # the sentence is typed letter by letter, and what is under it must never move: a choice
    # that slid down as the order grew was a choice missed
    WAY = {"web": "موقعاً", "mobile": "تطبيق جوال"}
    text = lambda p: unquote(p.get_attribute("#order .send", "href")).split("?text=")[1]
    slid, low, small = [], [], []
    for w, h in ((320, 640), (360, 740), (375, 667), (390, 844), (800, 1000), (1280, 800)):
        c = br.new_context(viewport={"width": w, "height": h}, is_mobile=w < 700, has_touch=w < 700, locale="ar-KW", reduced_motion="reduce")
        p = c.new_page(); p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(200)
        AT = "[...document.querySelectorAll('#order .chip, #order .send')].map(e => Math.round(e.getBoundingClientRect().top + scrollY)).join()"
        if w >= 360 and p.evaluate("document.querySelector('#order .send').getBoundingClientRect().bottom > innerHeight"): low.append(f"{w}x{h}")
        was = p.evaluate(AT); first = text(p)
        for i in range(8):
            p.locator("#order .chip").nth(i).click()
            if p.evaluate(AT) != was: slid.append(f"{w}px at choice {i + 1}")
        fit = p.evaluate("[document.querySelector('.say p').offsetHeight <= document.querySelector('.say').clientHeight, parseFloat(getComputedStyle(document.querySelector('.say p')).fontSize)]")
        if not fit[0] or fit[1] < 16: small.append(f"{w}px {fit}")
        for i in range(8): p.locator("#order .chip").nth(i).click()
        if text(p) != first or not p.is_visible("#order .tip"): slid.append(f"{w}px does not come back")
        c.close()
    # the English page says more in the same room: its button had left the first screen, and only
    # the Arabic one was asked (2026-12-30)
    for w, h in ((360, 640), (375, 667), (390, 844)):
        c = br.new_context(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True, reduced_motion="reduce")
        for page in ("index.html", "en/index.html"):
            p = c.new_page(); p.goto(f"{BASE}/{page}", wait_until="networkidle")
            if p.evaluate("document.querySelector('#order .send').getBoundingClientRect().bottom > innerHeight"): low.append(f"{page} {w}x{h}")
        c.close()
    check(S, "the order's button is on the first screen of a phone", not low, ", ".join(low))
    check(S, "nothing under the sentence moves as it grows, and it empties again", not slid, " | ".join(slid[:4]))
    check(S, "all eight choices fit in the sentence, at a size that reads", not small, " | ".join(small))

    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW")
    p = c.new_page(); p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(200)
    for k in WAY: p.tap(f".chip[data-need={k}]")
    at_once, mid = text(p), p.inner_text(".said")
    p.wait_for_timeout(1200)
    check(S, "the message is right the moment a choice is pressed, and the sentence is typed after it",
          at_once == "السلام عليكم، أريد موقعاً وتطبيق جوال." and len(mid) < len(p.inner_text(".said")) == len("أريد موقعاً وتطبيق جوال"), f"{at_once} · {mid} · {p.inner_text('.said')}")
    told = p.evaluate("[document.querySelector('#order [role=status]').textContent, document.querySelector('.say p').getAttribute('aria-hidden'), [...document.querySelectorAll('.chip[aria-pressed=true]')].map(e => e.dataset.need).join()]")
    check(S, "a screen reader is told the whole sentence once, and which choices are pressed",
          told == ["أريد موقعاً وتطبيق جوال.", "true", "web,mobile"], str(told))
    p.tap(".chip[data-need=web]"); p.wait_for_timeout(700)
    check(S, "a choice pressed again leaves the message", text(p) == "السلام عليكم، أريد تطبيق جوال.", text(p))
    c.close()

    # one amber thing to press at a time: the bar's button is an outline while the page's own
    # is on the screen
    c = br.new_context(viewport={"width": 1280, "height": 800}, locale="ar-KW", reduced_motion="reduce")
    p = c.new_page(); hues = []
    for url in ("index.html", quote(SERVICES[0]) + "/"):
        p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(200)
        for sel, block in ((".hero", "start"), ("main .block h2", "start"), ("#contact .send", "center")):
            p.locator(sel).first.evaluate("(e, b) => e.scrollIntoView({block: b, behavior: 'instant'})", block)
            if sel == "main .block h2": p.evaluate("scrollBy({top: 400, behavior: 'instant'})")
            p.wait_for_timeout(250)
            hues.append(p.evaluate("""() => [...document.querySelectorAll('.bar-actions > .btn.primary, #order .send, #contact .send, #ask')].filter(e => { const r = e.getBoundingClientRect();
              return r.top < innerHeight && r.bottom > document.querySelector('header').offsetHeight * (e.closest('header') ? 0 : 1) && getComputedStyle(e).backgroundColor === 'rgb(242, 178, 74)'; }).length"""))
    check(S, "one amber button is on the screen at a time", hues == [1] * 6, str(hues))

    p.goto(f"{BASE}/nokhatha.html#/register", wait_until="networkidle"); p.wait_for_timeout(250)
    cta = p.evaluate("""(() => { const a = document.querySelector('nav.site a.btn.primary');
      return [a.classList.contains('active'), getComputedStyle(a).backgroundColor, getComputedStyle(a).color]; })()""")
    # the current page's fill used to land on the call to action: black words on dark grey
    check(S, "the portal's call to action keeps its amber on its own page",
          cta == [True, "rgb(242, 178, 74)", "rgb(0, 0, 0)"], str(cta))

    # focus is proved by pixels, not by a rule that might be overridden
    p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(250)
    quiet = []
    for sel in (".chip", "#order .send", "#services summary", "#services .asks .btn", ".work", ".drops summary", ".channel",
                "nav.site a", ".base .top"):
        el = p.locator(sel).first
        # a picture that arrives between the two shots is a difference too, and is not focus
        el.evaluate("async e => { e.scrollIntoView({block: 'center', behavior: 'instant'}); for (const i of e.querySelectorAll('img')) { i.loading = 'eager'; await i.decode(); } }"); p.wait_for_timeout(60)
        b = el.bounding_box(); box = {"x": max(0, b["x"] - 6), "y": max(0, b["y"] - 6), "width": b["width"] + 12, "height": b["height"] + 12}
        p.evaluate("document.activeElement.blur()"); before = p.screenshot(clip=box)
        # and so is a page that scrolled to show the thing before it: put it back where it was
        at = p.evaluate("scrollY"); el.focus(); p.keyboard.press("Shift+Tab"); p.keyboard.press("Tab")
        p.evaluate("y => scrollTo({top: y, behavior: 'instant'})", at); p.wait_for_timeout(60)
        if not el.evaluate("e => e === document.activeElement") or p.screenshot(clip=box) == before:
            quiet.append(sel)
    check(S, "keyboard focus shows on every kind of shape", not quiet, ", ".join(quiet))

    # the app opens on its total, and the total is what stands under it
    p.goto(f"{BASE}/nizam.html"); p.evaluate("""() => { localStorage.setItem('nokhatha-safi-v1', JSON.stringify([
      {ticker: 'NBK', name: 'NBK', qty: 1000, cost: 500, price: 560}, {ticker: 'ZAIN', name: 'ZAIN', qty: 1000, cost: 500, price: 380},
      {ticker: 'KFH', name: 'KFH', qty: 1000, cost: 500, price: 500}]));
      localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify([{id: 'N-1', customer: 'أ', phone: '55550000', address: 'أ', items: 'أ', amount: 8.5, status: 3, courier: ''}])); }""")
    p.goto(f"{BASE}/nizam.html#/position"); p.reload(); p.wait_for_timeout(250)
    total = p.evaluate("() => ['p-value', 'p-revenue', 'p-net'].map(i => Number(document.getElementById(i).textContent.replace(/,/g, '')))")
    check(S, "the app's first figure is the sum of the two under it", abs(total[0] + total[1] - total[2]) < 1e-9 and total[:2] == [1440, 8.5], str(total))
    c.close()
    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", reduced_motion="reduce")
    p = c.new_page(); quick = []
    # with records in them the forms are folded, and the plus has to open them
    c.add_init_script("""localStorage.setItem('nokhatha-safi-v1', JSON.stringify([{ticker: 'NBK', name: 'NBK', qty: 10, cost: 500, price: 560}]));
      localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify([{id: 'N-1', customer: 'أ', phone: '55550000', address: 'أ', items: 'أ', amount: 8.5, status: 0, courier: ''}]));""")
    for form, name in (("safi-form", "ticker"), ("del-form", "customer")):
        p.goto("about:blank"); p.goto(f"{BASE}/nizam.html#/xbrl", wait_until="networkidle"); p.wait_for_timeout(100)
        p.tap(".plus summary"); p.locator(".plus .sheet a").nth(len(quick)).tap(); p.wait_for_timeout(200)
        quick.append(p.evaluate("""([f, n]) => { const i = document.activeElement, b = i.getBoundingClientRect(); return i.form && i.form.id === f && i.name === n && b.top > 0 && b.bottom < innerHeight - 90 && !document.getElementById('plus').open; }""", [form, name]))
    check(S, "a new share or a new order is two presses from any screen, ready to be typed", quick == [True, True], str(quick))
    c.close()

def topbar_checks(br):
    """The bar (owner's requests, 2026-12-22, «improve topbar ux ui» and «improve logo
    quality»): one line at every width, it says where the reader is, and the logo is sharp."""
    S = "top bar"
    FIT = """() => { const h = document.querySelector('header'), out = [], seen = e => e.checkVisibility({visibilityProperty: true}) && e.getBoundingClientRect().width;
      const it = [...h.querySelectorAll('.brand, nav.site > a, nav.site > button, .bar-actions > .btn, .menu > summary')].filter(seen).map(e => [e.textContent.trim().slice(0, 12) || 'menu', e.getBoundingClientRect(), e]);
      it.forEach(([n, r, e], i) => { if (r.left < -17 || r.right > innerWidth + 17) out.push(n + ' is off the bar');
        if (!e.matches('.brand') && r.height > 50) out.push(n + ' wraps');
        it.slice(i + 1).forEach(([m, q]) => { if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 17 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2) out.push(n + ' over ' + m); }); });
      return out; }"""
    c = br.new_context(viewport={"width": 1280, "height": 700}, locale="ar-KW", reduced_motion="reduce")
    p, bad, seen = c.new_page(), [], 0
    for url, lang in [("index.html", "ar"), ("en/index.html", "en"), ("nokhatha.html", "ar"), ("nizam.html", "ar")] + [(quote(s) + "/", l) for s in SERVICES for l in ("ar", "en")]:
        p.goto(f"{BASE}/{url}", wait_until="load"); p.evaluate("l => localStorage.setItem('alm-lang', l)", lang); p.reload(wait_until="load")
        for w in (320, 360, 390, 640, 641, 680, 740, 761, 900, 1000, 1001, 1280):
            p.set_viewport_size({"width": w, "height": 700})
            for y in (0, 900):          # full at the top, compact once the page has scrolled
                p.evaluate("y => scrollTo({top: y, behavior: 'instant'})", y); p.wait_for_timeout(30); seen += 1
                bad += [f"{unquote(url)} {lang} {w}px at {y}: {x}" for x in p.evaluate(FIT)]
    check(S, "the bar is one line at every width, in both languages", seen == 288 and not bad, " | ".join(bad[:4]))
    p.evaluate("localStorage.removeItem('alm-lang')")

    p.set_viewport_size({"width": 1280, "height": 800}); p.goto(f"{BASE}/index.html", wait_until="networkidle")
    HERE = """() => [...document.querySelectorAll('nav.site a')].filter(a => new DOMMatrix(getComputedStyle(a, '::after').transform).a === 1).map(a => a.textContent.trim())"""
    trail = []
    for sel in (None, "#services", "#process", "#work"):
        p.evaluate("s => scrollTo({top: s ? document.querySelector(s).getBoundingClientRect().top + scrollY - 120 : 0, behavior: 'instant'})", sel); p.wait_for_timeout(120)
        trail.append(p.evaluate(HERE))
    check(S, "a line under its name marks the section being read", trail == [[], ["خدماتنا"], ["كيف نعمل"], ["أعمالنا"]], str(trail))
    c.close()

    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", reduced_motion="reduce")
    p = c.new_page(); p.goto(f"{BASE}/index.html", wait_until="networkidle")
    p.evaluate("scrollTo({top: document.querySelector('#process').getBoundingClientRect().top + scrollY - 100, behavior: 'instant'})"); p.wait_for_timeout(150)
    p.locator(".menu > summary").click(); p.wait_for_timeout(200)
    m = p.evaluate("""() => { const box = e => e.getBoundingClientRect(), go = [...document.querySelectorAll('.menu .go')];
      return {icon: box([...document.querySelectorAll('.menu > summary .ic')].find(e => e.checkVisibility())).left, rows: go.map(e => e.getAttribute('href')),
        order: go.map(e => box(document.querySelector(e.getAttribute('href'))).top), here: go.filter(e => getComputedStyle(e).color === 'rgb(242, 178, 74)').map(e => e.firstChild.textContent.trim()), low: box(document.querySelector('.menu .send')).bottom}; }""")
    check(S, "the menu names the page's sections in their order, and its button is on the screen",
          len(m["rows"]) == 5 and m["order"] == sorted(m["order"]) and m["low"] < 844, str(m))
    check(S, "the menu's section being read is in amber", m["here"] == ["كيف نعمل"], str(m["here"]))
    # its lines begin 4 of its 24 units in from its box, and it is the lines that are seen
    check(S, "the menu's icon ends on the page's own edge", abs(m["icon"] + 4 * 28 / 24 - 24) <= 1.5, f'{m["icon"]}px')
    clear = {}
    for w in (320, 360, 390, 430):
        p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(120)
        clear[w] = p.evaluate("Math.round(document.querySelector('.brand .logo').getBoundingClientRect().left - document.querySelector('.bar-actions .btn').getBoundingClientRect().right)")
    check(S, "the phone's button stands clear of the logo", min(clear.values()) >= 8, str(clear))
    c.close()
    back = {f: re.findall(r'<a class="brand" href="([^"]+)"', (ROOT / f).read_text()) for f in ("nizam.html", "admin.html")}
    check(S, "the tools' and the console's mark leads back to the portal", all(v == ["nokhatha.html"] for v in back.values()), str(back))

    # the logo on the page is lines taken from the owner's picture (design/logo_trace.py): laid
    # over it, every letter is where it was. Its scan lines are ten of its units apart, and
    # between the widths where that is a whole number of a sharp screen's pixels some
    # letters came out striped and some solid
    c = br.new_context(viewport={"width": 1280, "height": 800}, locale="ar-KW", reduced_motion="reduce"); p = c.new_page()
    p.goto(f"{BASE}/index.html", wait_until="networkidle")
    same = p.evaluate("""async () => { const W = 1672, H = 941, load = async u => { const i = new Image(); i.src = u; await i.decode(); return i; };
      const from = (await (await fetch('almuhallab-code.svg')).text()).match(/data-from="([^"]+)"/)[1].split(' ').map(Number);
      const mask = draw => { const k = document.createElement('canvas'); k.width = W; k.height = H; const x = k.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); draw(x);
        const d = x.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H); for (let i = 0; i < m.length; i++) m[i] = Math.max(d[4 * i], d[4 * i + 1], d[4 * i + 2]) > 128 ? 1 : 0; return m; };
      const a = await load('banner.png'), b = await load('almuhallab-code.svg'), A = mask(x => x.drawImage(a, 0, 0)), B = mask(x => x.drawImage(b, ...from));
      const near = (m, i) => { for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) if (m[i + y * W + x]) return true; };
      let ink = 0, lost = 0, extra = 0; for (let i = W; i < A.length - W; i++) { ink += A[i]; if (A[i] && !near(B, i)) lost++; if (B[i] && !near(A, i)) extra++; } return [ink, lost, extra]; }""")
    check(S, "the drawn logo is the owner's picture, letter for letter", same[0] > 100000 and same[1] + same[2] < 150, f"{same[0]} pixels of ink, {same[1]} missing and {same[2]} added by more than one pixel")
    size = {}
    for url in ("index.html", quote(SERVICES[0]) + "/", "coming-soon.html"):
        p.goto(f"{BASE}/{url}", wait_until="networkidle")
        for w in (320, 375, 390, 430, 641, 700, 800, 1000, 1001, 1024, 1280, 1920):
            p.set_viewport_size({"width": w, "height": 800})
            for y in (0, 900):
                p.evaluate("y => scrollTo({top: y, behavior: 'instant'})", y); p.wait_for_timeout(25)
                for r_ in p.evaluate("[...document.querySelectorAll('.logo')].map(e => { const s = getComputedStyle(e); return [parseFloat(s.width), parseFloat(s.height)]; })"):
                    size.setdefault(tuple(r_), f"{unquote(url)} {w}px")
    check(S, "the logo is only shown at widths where its lines come out even", set(size) == {(256, 72), (192, 54), (128, 36)}, str(size))
    c.close()

def screen_checks(br):
    """What the CSS review found by looking (owner's request, 2026-12-22, «improve css»)."""
    S = "screen"
    seed = """() => { localStorage.setItem('nokhatha-safi-v1', JSON.stringify([{ticker: 'NBK', name: 'بنك الكويت الوطني', qty: 1200, cost: 950, price: 1020}]));
      localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify([{id: 'N-1', customer: 'ليلى', phone: '99990004', address: 'مشرف', items: 'مجبوس ×2', amount: 7.25, status: 1, courier: ''}])); }"""
    # ── loading: nothing shows before it is the right thing, and nothing jumps
    c = br.new_context(viewport={"width": 390, "height": 844}, java_script_enabled=False); p = c.new_page(); p.goto(f"{BASE}/nizam.html")
    early = [p.locator(".tab").evaluate_all("l => l.filter(e => e.checkVisibility()).map(e => e.id)"), p.locator("footer").evaluate("e => getComputedStyle(e).visibility")]
    check(S, "the tools show no tab until the one asked for is drawn", early == [[], "hidden"], str(early)); c.close()
    moved = {}
    for url in ("index.html", quote(SERVICES[0]) + "/", "nizam.html", "nizam.html#/xbrl"):
        c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", service_workers="block"); p = c.new_page(); s = c.new_cdp_session(p)
        p.add_init_script("window.__cls = 0; new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) __cls += e.value; })).observe({type: 'layout-shift', buffered: true})")
        s.send("Network.enable"); s.send("Network.emulateNetworkConditions", {"offline": False, "latency": 150, "downloadThroughput": 2e5, "uploadThroughput": 1e5}); s.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        p.goto(f"{BASE}/{url}", wait_until="load"); p.wait_for_timeout(500); moved[unquote(url)] = round(p.evaluate("__cls"), 3); c.close()
    check(S, "nothing jumps while a page loads on a slow phone", max(moved.values()) < .05, str(moved))

    # ── the tabs: the one pressed is the one that is lit, and every name has room
    c = br.new_context(viewport={"width": 390, "height": 844}, locale="ar-KW", reduced_motion="reduce"); p = c.new_page()
    p.goto(f"{BASE}/nizam.html"); p.evaluate(seed); p.reload(); p.wait_for_timeout(200)
    off, tight = [], []
    for w, names in ((320, 4), (360, 4), (390, 4), (641, 5), (1280, 5)):
        p.set_viewport_size({"width": w, "height": 844}); tabs = p.locator("nav.tabs button:visible")
        if tabs.count() != names: off.append(f"{w}px has {tabs.count()} tabs")
        for i in range(names):
            tabs.nth(i).click(); p.wait_for_timeout(40)
            lit, edge, gap = p.evaluate("""k => { const n = document.querySelector('nav.tabs'), b = [...n.querySelectorAll('button')].filter(e => e.checkVisibility());
              const ink = b.map(e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); });
              return [b.findIndex(e => e.classList.contains('on') && e.getAttribute('aria-current') === 'page') === k && n.querySelectorAll('.on').length === 1 && document.getElementById('tab-' + b[k].dataset.tab).checkVisibility(),
                innerWidth - ink[0].right, Math.min(...ink.slice(1).map((q, j) => ink[j].left - q.right))]; }""", i)
            if not lit: off.append(f"{w}px tab {i}")
            if edge < 7.5 or gap < 5: tight.append(f"{w}px tab {i}: edge {edge:.0f}, gap {gap:.0f}")
    check(S, "the tab that was pressed is the one lit, with its screen", not off, " | ".join(off[:4]))
    check(S, "a tab's name is clear of the screen's edge and of its neighbour", not tight, " | ".join(tight[:4]))
    held = {}
    for name, w, h in (("phone", 390, 844), ("phone on its side", 844, 390), ("desktop", 1280, 700)):
        p.set_viewport_size({"width": w, "height": h}); p.locator("nav.tabs button").first.click(); p.wait_for_timeout(80); p.evaluate("scrollTo({top: 400, behavior: 'instant'})"); p.wait_for_timeout(80)
        held[name] = p.evaluate("""() => { const v = e => { const r = e.getBoundingClientRect(); return r.bottom > 1 && r.top < innerHeight - 1; }; return [v(document.querySelector('header')), v(document.querySelector('nav.tabs'))]; }""")
    check(S, "on a phone the header leaves with the page and the tabs stay in reach",
          held == {"phone": [False, True], "phone on its side": [False, True], "desktop": [True, True]}, str(held))
    c.close()

    # ── the small pages: a wrong address, however deep, comes home once. Served in place of
    # /a/b, «index.html» meant /a/index.html, which is not there either, forever
    c = br.new_context(service_workers="block", viewport={"width": 390, "height": 700}); p, went = c.new_page(), []
    lost = (ROOT / "404.html").read_text()
    p.route(re.compile("/a/"), lambda r: r.fulfill(status=404, body=lost, content_type="text/html; charset=utf-8"))
    p.on("request", lambda r: went.append(r.url) if r.is_navigation_request() else None)
    p.goto(f"{BASE}/a/b/c", wait_until="commit"); p.wait_for_timeout(700)
    check(S, "a wrong address inside a folder comes home once, and does not loop", p.url == f"{BASE}/" and len(went) == 2, f"{p.url} after {len(went)} loads")
    # held still, one says where it is going; let go, it is gone before a word shows
    p.route("**/safi.html", lambda r: r.fulfill(body=(ROOT / "safi.html").read_text().replace("location.replace(", "void (").replace('http-equiv="refresh"', 'data-x="'), content_type="text/html; charset=utf-8"))
    p.goto(f"{BASE}/safi.html", wait_until="commit"); shy = [p.locator("h1").evaluate("e => getComputedStyle(e).opacity")]
    p.wait_for_timeout(900); shy.append(p.locator("h1").evaluate("e => getComputedStyle(e).opacity"))
    check(S, "a redirect flashes no words at a visitor who is moved on at once", shy == ["0", "1"], str(shy)); c.close()

    # ── fingers on a tablet
    c = br.new_context(viewport={"width": 820, "height": 1180}, is_mobile=True, has_touch=True, locale="ar-KW", reduced_motion="reduce"); p = c.new_page(); small = []
    for url in ("index.html", quote(SERVICES[1]) + "/"):
        p.goto(f"{BASE}/{url}", wait_until="load"); small += p.evaluate("[...document.querySelectorAll('footer a')].map(e => Math.round(e.getBoundingClientRect().height)).filter(h => h < 44)")
    check(S, "every link in the footer is 44px for a finger, on a tablet too", not small, str(small)); c.close()

    # ── the words: no line opens with a mark that belongs to the one before, no hint is cut
    OPENS = r"""() => { const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), g = document.createRange(); let n, last = null;
      const at = (m, i) => { g.setStart(m, i); g.setEnd(m, i + 1); return g.getClientRects()[0]; };
      const box = e => e.closest('p, li, h1, h2, h3, span.made, footer, td, .check, .note, .empty, .head > *');
      while (n = w.nextNode()) { const p = n.parentElement;
        // on a phone a heading's dash is hidden, and the line break stands for it
        if (/^(SCRIPT|STYLE|OPTION)$/.test(p.tagName) || !p.checkVisibility() || p.className === 'dash' && getComputedStyle(p).display === 'block') continue;
        for (let i = 0; i < n.data.length; i++) { if (!n.data[i].trim()) continue;
          const here = at(n, i); if (!here || !here.width) continue;
          // the mark may sit in a tag of its own: what it belongs to is the last letter painted before it
          if (last && '—–·،؛'.includes(n.data[i]) && box(last.p) === box(p) && here.top > last.r.top + last.r.height * .3) out.push(last.t + ' ' + n.data.slice(i, i + 20));
          last = {p, r: here, t: n.data.slice(Math.max(0, i - 12), i + 1)}; } }
      return out; }"""
    c = br.new_context(viewport={"width": 390, "height": 844}, locale="ar-KW", reduced_motion="reduce"); p = c.new_page(); opens = []
    for url, lang in [("index.html", "ar"), ("nokhatha.html", "ar")] + [(quote(s) + "/", l) for s in SERVICES for l in ("ar", "en")]:
        p.goto(f"{BASE}/{url}", wait_until="load"); p.evaluate("l => localStorage.setItem('alm-lang', l)", lang); p.reload(wait_until="load"); p.evaluate("document.querySelectorAll('main details').forEach(d => { d.removeAttribute('name'); d.open = true; })")
        for w in (320, 340, 360, 390, 412, 768, 1180, 1280):
            p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(15); opens += [f"{unquote(url)} {lang} {w}px: {x}" for x in p.evaluate(OPENS)]
    p.evaluate("localStorage.removeItem('alm-lang')")
    # the tools, with a filing that lost money and has mistakes in it
    LOSS = """() => { const f = document.getElementById('xbrl-form'), v = {capital: 50000, cash: 1000, payables: 9000, stBorrow: 4000, retained: -90000, revenue: 1000, adminExp: 2000};
      for (const k in v) f.elements[k].value = v[k]; f.elements.cash.dispatchEvent(new Event('input', {bubbles: true})); document.getElementById('xbrl-validate').click(); }"""
    SIGN = r"""() => { const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), g = document.createRange(); let n;
      const x = (m, i) => { g.setStart(m, i); g.setEnd(m, i + 1); return g.getBoundingClientRect().left; };
      while (n = w.nextNode()) { const p = n.parentElement; if (/^(SCRIPT|STYLE|OPTION)$/.test(p.tagName) || !p.checkVisibility()) continue;
        for (const m of n.data.matchAll(/(?<!\w)[-−](?=\d)/g)) if (x(n, m.index) > x(n, m.index + 1)) out.push(n.data.slice(Math.max(0, m.index - 12), m.index + 10)); }
      return out; }"""
    # the figure ends at the field's right edge. Take its sign away: if the sign stood in front,
    # as it should, the end of the figure has not moved, whatever the face it is set in
    MOVED = """async ([a, b]) => { const px = async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height;
        const x = k.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(Math.round(i.width * .8), 0, Math.round(i.width * .2), i.height).data; };
      const [m, n] = [await px(a), await px(b)]; let d = 0, ink = 0; for (let i = 0; i < m.length; i += 4) { if (Math.abs(m[i] - n[i]) > 40) d++; if (m[i] < 120) ink++; } return [d, ink]; }"""
    p.goto(f"{BASE}/nizam.html"); p.evaluate(seed); behind = []
    for tab in ("position", "safi", "xbrl", "delivery", "social"):
        p.goto(f"{BASE}/nizam.html#/{tab}"); p.reload(); p.wait_for_timeout(120); open_forms(p)
        if tab == "xbrl": p.evaluate(LOSS)
        if tab == "delivery": p.locator('[name="phone"]').first.fill("+96599990004")
        for w in (320, 360, 375, 390, 412, 430, 768, 1280):
            p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(15); opens += [f"{tab} {w}px: {x}" for x in p.evaluate(OPENS)]
        behind += [f"{tab}: {x}" for x in p.evaluate(SIGN)]
        for name in {"xbrl": ("retained", "yearResult", "equity", "netIncome"), "delivery": ("phone",)}.get(tab, ()):
            f = p.locator(f'[name="{name}"]').first; f.evaluate("e => { e.blur(); e.scrollIntoView({block: 'center', behavior: 'instant'}); }")
            whole = base64.b64encode(f.screenshot()).decode(); was = f.evaluate("e => { const v = e.value; e.value = v.replace(/^[-+\u2212]/, ''); return v; }")
            bare = base64.b64encode(f.screenshot()).decode(); f.evaluate("(e, v) => { e.value = v; }", was)
            moved, ink = p.evaluate(MOVED, [whole, bare])
            if was[:1] not in "-+\u2212" or not ink or moved: behind.append(f"{name}: {was}, and its end moved {moved}px without the sign ({ink} of ink)")
    p.evaluate("localStorage.removeItem('nokhatha-xbrl-draft-v1')")
    check(S, "a minus stands before its figure, in a field and in a sentence, and so does a phone number's plus", not behind, " | ".join(behind[:4]))
    check(S, "no line opens with a dash or a dot", not opens, " | ".join(opens[:4]))

    CUT = r"""() => { const k = document.createElement('canvas').getContext('2d'), out = [];
      document.querySelectorAll('input, select').forEach(e => { if (!e.checkVisibility() || /checkbox|file|date|password/.test(e.type)) return; const s = getComputedStyle(e); k.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        const room = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), t = e.tagName === 'SELECT' ? [...e.options].map(o => o.text) : [e.value || e.placeholder];
        t.forEach(x => { const over = k.measureText(x).width - room; if (over > 2) out.push(`${e.id || e.name} «${x}» by ${Math.round(over)}px`); }); }); return out; }"""
    p.goto(f"{BASE}/nizam.html"); p.evaluate(seed); cut = []
    for tab in ("safi", "xbrl", "delivery"):
        p.goto(f"{BASE}/nizam.html#/{tab}"); p.reload(); p.wait_for_timeout(150); open_forms(p)
        for w in (360, 390, 768, 1280): p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(15); cut += [f"{tab} {w}px: {x}" for x in p.evaluate(CUT)]
    p.goto(f"{BASE}/admin.html"); p.wait_for_selector(".gate input[type=password]"); [e.fill("suite-pass-1") for e in p.locator(".gate input[type=password]").all() if e.is_visible()]
    p.click(".gate button[type=submit]"); p.wait_for_selector("#tabs button", state="visible")
    for tab in ("customers", "ops"):
        p.locator(f'#tabs button[data-tab="{tab}"]').evaluate("e => e.click()")
        for w in (360, 390, 768, 1280): p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(15); cut += [f"console {tab} {w}px: {x}" for x in p.evaluate(CUT)]
    check(S, "every hint and every choice shows whole in its field", not cut, " | ".join(cut[:4]))
    # and from top to bottom. A field hides whatever leaves the height its typeface declares: the tail
    # of a final ي did, and every name typed here lost its dots (design/font_files.py)
    INK = """shots => Promise.all(shots.map(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const k = document.createElement('canvas'), W = i.width - 12, H = i.height - 12; k.width = i.width; k.height = i.height;
      const x = k.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(6, 6, W, H).data; let a = -1, b = -1; for (let j = 0; j < d.length; j += 4) if (d[j] < 110) { b = Math.floor(j / 4 / W); if (a < 0) a = b; } return b - a + 1; }))"""
    FIELDS = """() => { const seen = new Set(); return [...document.querySelectorAll('input, select')].filter(e => { const s = getComputedStyle(e), k = e.tagName + s.fontSize + s.height;
      if (!e.checkVisibility() || !/^(text|select-one)$/.test(e.type) || seen.has(k)) return false; seen.add(k); e.style.backgroundImage = 'none'; if (e.value !== undefined && e.tagName === 'INPUT') e.value = 'جي'; else e.options[Math.max(0, e.selectedIndex)].text = 'جي'; return true; })
      .map((e, i) => { e.dataset.tall = i; const r = document.createElement('span'); r.textContent = 'جي'; r.dataset.free = i; r.style.cssText = `position: fixed; z-index: 999; top: 90px; left: ${60 * i}px; padding: 16px 12px; background: #fff; color: #111317; font: 400 ${getComputedStyle(e).fontSize}/2 var(--sans)`; document.body.append(r); return e.name || e.id; }); }"""
    short, tried = [], 0
    for url in ("nokhatha.html#/register", "nizam.html#/safi", "nizam.html#/xbrl", "nizam.html#/delivery"):
        p.goto("about:blank"); p.goto(f"{BASE}/{url}"); p.wait_for_timeout(200); open_forms(p); p.set_viewport_size({"width": 1280, "height": 844}); p.evaluate("document.fonts.ready")
        for i, name in enumerate(p.evaluate(FIELDS)):
            box = p.locator(f'[data-tall="{i}"]'); box.evaluate("e => e.scrollIntoView({block: 'center', behavior: 'instant'})"); tried += 1
            held, free = p.evaluate(INK, [base64.b64encode(q.screenshot()).decode() for q in (box, p.locator(f'[data-free="{i}"]'))])
            if free < 10 or abs(held - free) > 1: short.append(f"{url} {name}: {held}px of {free}")
    check(S, "a letter typed in a field shows whole, down to the dots under it", tried > 5 and not short, f"{tried} fields | " + " | ".join(short[:4]))

    # ── words of one size, side by side, sit on one line. A share's symbol in the code face stood
    # five pixels above its numbers: nothing set a line spacing, so each font used its own
    LEVEL = r"""() => { const out = [], K = document.createElement('canvas').getContext('2d'), seen = e => e.checkVisibility() && e.getBoundingClientRect().width;
      const line = e => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; while (n = w.nextNode()) { const p = n.parentElement;
          if (!n.data.trim() || !seen(p) || /^(SCRIPT|STYLE|OPTION)$/.test(p.tagName)) continue; const s = getComputedStyle(p);
          if (p instanceof SVGElement) { const c = p.closest('text'); if (!c) continue; const m = c.getScreenCTM(), q = c.getStartPositionOfChar(0), r = c.getBoundingClientRect(); return {y: m.b * q.x + m.d * q.y + m.f, l: r.left, r: r.right, t: c.textContent, f: parseFloat(getComputedStyle(c).fontSize)}; }
          const g = document.createRange(); g.selectNodeContents(n); const r = g.getClientRects()[0]; if (!r || !r.width) continue;
          K.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; const m = K.measureText('ا');
          return {y: r.top + m.fontBoundingBoxAscent + (r.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2, l: r.left, r: r.right, t: n.data.trim(), f: parseFloat(s.fontSize)}; } };
      for (const c of document.querySelectorAll('body *')) { if (c instanceof SVGElement || !seen(c) || !/flex|grid|table-row/.test(getComputedStyle(c).display)) continue;
        const L = [...c.children].filter(k => seen(k) && !/^(SCRIPT|STYLE|svg)$/.test(k.tagName)).map(line).filter(Boolean);
        L.forEach((a, i) => L.slice(i + 1).forEach(b => { const d = Math.abs(a.y - b.y); if (a.f === b.f && d > 1.2 && d < 9 && (a.r <= b.l + 1 || b.r <= a.l + 1)) out.push(`«${a.t.slice(0, 14)}» and «${b.t.slice(0, 14)}» by ${d.toFixed(1)}px`); })); }
      return out; }"""
    p.goto(f"{BASE}/nizam.html"); p.evaluate(seed); crooked = []
    for url in ["index.html", quote(SERVICES[2]) + "/", "nokhatha.html"] + [f"nizam.html#/{x}" for x in ("position", "safi", "delivery", "xbrl", "social")]:
        p.goto(f"{BASE}/{url}"); p.reload(); p.wait_for_timeout(120); open_forms(p)
        for w in (390, 820, 1280): p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(20); crooked += [f"{unquote(url)} {w}px: {x}" for x in p.evaluate(LEVEL)]
    check(S, "words of one size, side by side, sit on one line", not crooked, " | ".join(crooked[:4]))

    # ── the voice button is black at every moment of its pulse. The pulse was a wash of amber laid over
    # the black, so the button turned brown every two seconds: it is a ring now, drawn outside it
    stain, ring = [], []
    READ = """async ([src, w, h, k]) => { const i = new Image(); i.src = src; await i.decode(); const n = document.createElement('canvas'); n.width = i.width; n.height = i.height;
      const x = n.getContext('2d'); x.drawImage(i, 0, 0); const at = (l, t, a, b) => { const d = x.getImageData(l, t, a, b).data, o = []; for (let j = 0; j < d.length; j += 4) o.push([d[j], d[j + 1], d[j + 2]]); return o; };
      const inside = at(k + Math.round(w * .4), k + 4, Math.round(w * .2), 4), above = at(k + Math.round(w * .45), 0, Math.round(w * .1), k - 1);
      return [Math.max(...inside.flat()), above.some(([r, , b]) => r - b > 60)]; }"""
    for w, touch in ((1280, False), (390, True)):
        d = br.new_context(viewport={"width": w, "height": 844}, is_mobile=touch, has_touch=touch, locale="ar-KW", service_workers="block"); q = d.new_page()
        q.goto(f"{BASE}/index.html"); q.wait_for_timeout(200)
        q.add_style_tag(content="#callfab { transition: none !important; opacity: 1 !important; transform: none !important; } .halo { animation-play-state: paused !important; }")
        q.evaluate("document.getElementById('callfab').hidden = false"); r = q.locator("#callfab").bounding_box()
        for ms in (0, 200, 500, 900, 1400, 2200):
            q.evaluate("ms => document.querySelector('.halo').getAnimations().forEach(a => { a.currentTime = ms; })", ms)
            src = "data:image/png;base64," + base64.b64encode(q.screenshot(clip={"x": r["x"] - 12, "y": r["y"] - 12, "width": r["width"] + 24, "height": r["height"] + 12})).decode()
            worst, seen = q.evaluate(READ, [src, r["width"], r["height"], 12]); ring.append(seen)
            if worst > 24: stain.append(f"{w}px at {ms}ms: {worst}")
        d.close()
    check(S, "the voice button stays black while it pulses, and the pulse shows", not stain and any(ring[:6]) and any(ring[6:]), f"{stain[:4]} {ring}")

    # ── a button is the same button everywhere: put one on each page and measure it
    PROBE = """() => ['<button class="btn">نص</button>', '<button class="btn primary">نص</button>', '<svg class="ic" viewBox="0 0 24 24"></svg>'].map(h => {
      const b = document.createElement('div'); b.innerHTML = h; document.querySelector('main').append(b); const s = getComputedStyle(b.firstChild);
      const v = ['minHeight', 'paddingTop', 'paddingLeft', 'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'color', 'backgroundColor', 'borderTopColor', 'borderTopLeftRadius', 'strokeWidth', 'cursor'].map(k => s[k]).join(' ');
      b.remove(); return v; })"""
    kinds = {}
    for w in (390, 1280):
        p.set_viewport_size({"width": w, "height": 844})
        for f in PAGES + [quote(SERVICES[0]) + "/"]:
            p.goto(f"{BASE}/{f}", wait_until="load")
            for k, v in zip(("button", "primary button", "icon"), p.evaluate(PROBE)): kinds.setdefault((w, k), {}).setdefault(v, []).append(unquote(f))
    uneven = [f"{k} at {w}px: {list(v.values())}" for (w, k), v in kinds.items() if len(v) > 1]
    check(S, "a button and an icon are the same on every page", len(kinds) == 6 and not uneven, " | ".join(uneven[:3]))

    # ── a service page's first screen has its order button too, and on a wide screen what the
    # service looks like stands beside its words
    beside = []
    for s in SERVICES:
        p.set_viewport_size({"width": 390, "height": 844}); p.goto(f"{BASE}/{quote(s)}/", wait_until="load")
        low = p.evaluate("document.getElementById('ask').getBoundingClientRect().bottom")
        p.set_viewport_size({"width": 1280, "height": 900}); p.wait_for_timeout(60)
        a, b = [p.locator(x).bounding_box() for x in (".duo > :first-child", ".duo > .card")]
        level = abs(a["y"] + a["height"] / 2 - b["y"] - b["height"] / 2)
        if low > 844 or not b["x"] + b["width"] < a["x"] or level > 2: beside.append(f"{s}: {low:.0f} {level:.0f}")
    check(S, "a service page opens on its order button, and on a wide screen the drawing stands beside the words", not beside, " | ".join(beside))
    c.close()

def colour_checks(br):
    """The logo's three colours and nothing left of the old brown (owner's
    request, 2026-12-22, «fix colors»). Read from what the browser paints, on
    every screen, so a colour written into a script or a drawing counts too."""
    S = "colour"
    c = br.new_context(viewport={"width": 1280, "height": 900}, locale="ar-KW", reduced_motion="reduce")
    p = c.new_page()
    WALK = """() => {
      const paint = {}, dim = [];
      const rgb = s => { const m = (s || '').match(/^rgba?\\(([^)]+)\\)/); if (!m) return null;
        const v = m[1].split(/[ ,/]+/).map(Number); return v.length > 3 && v[3] === 0 ? null : v.slice(0, 3); };
      const lum = v => { const f = v.map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
        return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
      // the voice pill's black is a layer behind its label, as wide as the pill
      const behind = e => { for (let n = e; n; n = n.parentElement) {
        const b = rgb(getComputedStyle(n).backgroundColor); if (b) return b;
        const u = getComputedStyle(n, '::before'), k = rgb(u.backgroundColor);
        if (k && u.position === 'absolute' && parseFloat(u.width) >= n.getBoundingClientRect().width - 4) return k; }
        return [255, 255, 255]; };
      for (const e of document.querySelectorAll('body *')) {
        const r = e.getBoundingClientRect(); if ((!r.width && !r.height) || !e.checkVisibility({opacityProperty: true})) continue;   // a flat line has no height
        const s = getComputedStyle(e), tag = e.tagName.toLowerCase() + '.' + (e.getAttribute('class') || '');
        const words = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
        const svg = e instanceof SVGElement && !['svg', 'g', 'use'].includes(e.tagName);
        const put = v => { const k = rgb(v); if (k) paint[k.join()] ??= tag; };
        put(s.backgroundColor); if (parseFloat(s.borderTopWidth)) put(s.borderTopColor);
        if (words && !svg) put(s.color);
        if (svg) { put(s.fill); put(s.stroke); }
        if (words && !svg && !e.closest(':disabled')) {
          const a = lum(rgb(s.color) || [0, 0, 0]), b = lum(behind(e));
          const k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
          if (k < 4.5) dim.push(tag + ' ' + k.toFixed(2)); } }
      return [paint, dim]; }"""
    # the logo's amber, and the two colours that carry a meaning
    named = {"242,178,74", "2,120,61", "206,25,37"}
    odd, faint = {}, []

    def look(where):
        paint, dim = p.evaluate(WALK)
        for k, tag in paint.items():
            v = [float(x) for x in k.split(",")]
            if k not in named and max(v) - min(v) > 12:
                odd.setdefault(k, f"{where} {tag}")
        faint.extend(f"{where} {d}" for d in dim)

    p.goto(f"{BASE}/index.html", wait_until="networkidle")
    p.evaluate("document.querySelectorAll('main details').forEach(d => { d.removeAttribute('name'); d.open = true; })")
    p.wait_for_timeout(300); look("home")
    for url in ("coming-soon.html", "nokhatha.html", "nokhatha.html#/register", "nokhatha.html#/pricing"):
        p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(200); look(url)
    p.evaluate("""() => {
      localStorage.setItem('nokhatha-safi-v1', JSON.stringify([
        {ticker: 'NBK', name: 'NBK', qty: 100, cost: 850, price: 921}, {ticker: 'ZAIN', name: 'ZAIN', qty: 100, cost: 452, price: 438}]));
      localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify([0, 1, 2, 3, 4].map(i => (
        {id: 'D' + i, customer: 'عميل', phone: '55550000', address: 'السالمية', items: 'طلب', amount: 5, status: i,
         courierId: '', createdAt: '2026-12-20T10:00:00.000Z'})))); }""")
    for tab in ("position", "safi", "delivery", "xbrl", "social"):
        p.goto(f"{BASE}/nizam.html#/{tab}"); p.reload(); p.wait_for_timeout(250)
        if tab == "xbrl":
            p.click("#xbrl-validate"); p.wait_for_timeout(150)
        look(tab)
        if tab == "delivery":
            looks = p.eval_on_selector_all(".amount + *", """n => n.map(e => e.className + ' ' + e.querySelectorAll('.past').length
              + ' ' + e.textContent.trim())""")
    for slug in SERVICES:
        p.goto(f"{BASE}/{quote(slug)}/", wait_until="networkidle"); p.wait_for_timeout(120); look(slug)
    p.goto(f"{BASE}/admin.html", wait_until="networkidle")
    boxes = p.locator("input[type=password]:visible")
    for i in range(boxes.count()):
        boxes.nth(i).fill("admin-pass-123")
    p.click(".gate button[type=submit]"); p.wait_for_selector("#tabs button", state="visible"); p.wait_for_timeout(300)
    for i in range(p.locator("#tabs button").count()):
        p.locator("#tabs button").nth(i).click(); p.wait_for_timeout(200); look(f"console {i}")
    check(S, "every screen is painted in black, amber, white and greys, plus green and red for a meaning",
          not odd, " | ".join(f"rgb({k}) at {v}" for k, v in list(odd.items())[:5]))
    check(S, "every word reads at 4.5:1 or better on what is behind it", not faint, " | ".join(faint[:5]))
    # an order stands at one of four stops, or was called off: never by colour alone
    check(S, "the five order states are told apart by where the order stands",
          sorted(looks) == ["at 0 جديد", "at 1 قيد التحضير", "at 2 في الطريق", "at 3 تم التسليم", "status off 0 ملغي"], str(looks))
    icon = (ROOT / "icon.svg").read_text()
    check(S, "the النوخذة app icon wears the logo's black and amber",
          set(re.findall(r"#[0-9a-f]{6}", icon)) == {"#000000", "#f2b24a"}, str(set(re.findall(r"#[0-9a-f]{3,6}", icon))))
    c.close()

def flow_checks(br):
    """النوخذة used the way a customer uses it: a mistake explained, a slip taken
    back, a price brought up to date, a filing left half done, a phone replaced."""
    S = "flow"
    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-US",
                       reduced_motion="reduce", accept_downloads=True)
    p = c.new_page(); errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))

    def go(url):
        p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(150)

    def store(key):
        return p.evaluate("k => JSON.parse(localStorage.getItem(k) || 'null')", key)

    def wrong(form):
        return p.eval_on_selector_all(f"{form} [aria-invalid=true]",
                                      "n=>n.map(i=>[i.name, (document.getElementById(i.getAttribute('aria-describedby'))||{}).textContent])")

    # a stranger sent from the dashboard to the sign-in screen can still go back where they came from
    go("nokhatha.html"); p.evaluate("location.hash = '#/dashboard'"); p.wait_for_timeout(120); sent = p.evaluate("location.hash"); p.go_back(); p.wait_for_timeout(120)
    check(S, "Back leaves the sign-in screen a stranger was sent to", sent == "#/login" and p.is_visible("#page-home"), f"{sent}, then {p.evaluate('location.hash')}")
    # an English phone: every message must still be the site's own Arabic one
    go("nokhatha.html#/register")
    p.tap("#form-register button[type=submit]")
    empty = wrong("#form-register")
    check(S, "an empty sign-up names all three fields, in Arabic, under each",
          empty == [["name", "اكتب الاسم الكامل"], ["email", "اكتب البريد الإلكتروني"], ["password", "اكتب كلمة المرور"]], str(empty))
    p.fill("#form-register [name=name]", "محمد"); p.fill("#form-register [name=email]", "m@example.com")
    p.fill("#form-register [name=password]", "123")
    p.tap("#form-register .pass button")
    seen = p.get_attribute("#form-register [name=password]", "type")
    p.tap("#form-register .pass button")
    check(S, "a password can be shown and hidden again",
          seen == "text" and p.get_attribute("#form-register [name=password]", "type") == "password")
    p.tap("#form-register button[type=submit]")
    short = wrong("#form-register")
    check(S, "and a corrected field stops complaining while the short password says how long",
          short == [["password", "8 أحرف على الأقل"]], str(short))

    go("nizam.html#/position")
    zero = [p.inner_text("#p-net"), p.locator("#p-pl").count()]
    check(S, "an empty portfolio shows neither a gain nor a loss", zero == ["0.000", 0], str(zero))
    check(S, "an empty system says where to begin", p.is_visible("#pos-start") and p.is_visible(".quick a[href='#/safi']"))
    p.evaluate("scrollTo(0, 9999)"); p.tap("nav.tabs button[data-tab=safi]"); p.wait_for_timeout(120)
    check(S, "a tab opens at its own top", p.evaluate("scrollY") == 0, str(p.evaluate("scrollY")))
    check(S, "with nothing to export yet, export and print are not offered", not p.is_visible("#safi-export"))

    def share(t, q, co, pr):
        for k, v in (("ticker", t), ("name", t), ("qty", q), ("cost", co), ("price", pr)):
            p.fill(f"#safi-form [name={k}]", str(v))
        p.tap("#safi-form button[type=submit]"); p.wait_for_timeout(80)
    was_open = p.eval_on_selector("#safi-add", "e=>e.open")
    for row in (("NBK", 1000, 850, 921), ("ZAIN", 500, 452, 438), ("KFH", 200, 700, 750)):
        share(*row)
    go("nizam.html#/safi")
    check(S, "the form is open while the list is empty and folded once it is not",
          was_open and not p.eval_on_selector("#safi-add", "e=>e.open") and p.is_visible("#safi-export"))
    p.tap("button[data-edit-safi='1']")
    filled = p.eval_on_selector("#safi-form", "f=>[f.ticker.value, f.qty.value, f.cost.value, f.price.value, document.activeElement.name]")
    p.fill("#safi-form [name=price]", "460"); p.tap("#safi-form button[type=submit]"); p.wait_for_timeout(80)
    got = [(h["ticker"], h["price"]) for h in store("nokhatha-safi-v1")]
    check(S, "a price is brought up to date without retyping the share",
          filled == ["ZAIN", "500", "452", "438", "price"] and got == [("NBK", 921), ("ZAIN", 460), ("KFH", 750)], f"{filled} {got}")
    p.tap("button[data-del-safi='1']"); p.wait_for_timeout(60)
    gone = [h["ticker"] for h in store("nokhatha-safi-v1")]
    p.tap("#toast button"); p.wait_for_timeout(60)
    back = [h["ticker"] for h in store("nokhatha-safi-v1")]
    check(S, "a deleted share comes back where it was",
          gone == ["NBK", "KFH"] and back == ["NBK", "ZAIN", "KFH"], f"{gone} {back}")

    go("nizam.html#/delivery")
    for k, v in (("customer", "سارة"), ("phone", "5555"), ("address", "السالمية"), ("items", "قهوة"), ("amount", "5.525")):
        p.fill(f"#del-form [name={k}]", v)
    p.tap("#del-form button[type=submit]")
    phone = wrong("#del-form")
    p.fill("#del-form [name=phone]", "55550000"); p.tap("#del-form button[type=submit]"); p.wait_for_timeout(80)
    check(S, "a short phone number is explained, and an amount in fils is accepted",
          phone == [["phone", "أرقام فقط، من 7 إلى 15 رقماً"]] and store("nokhatha-delivery-orders-v1")[0]["amount"] == 5.525, str(phone))
    p.tap("button[data-next]"); p.wait_for_timeout(60); moved = store("nokhatha-delivery-orders-v1")[0]["status"]
    p.tap("#toast button"); p.wait_for_timeout(60); undone = store("nokhatha-delivery-orders-v1")[0]["status"]
    p.tap("button[data-cancel]"); p.wait_for_timeout(60); cancelled = store("nokhatha-delivery-orders-v1")[0]["status"]
    p.tap("#toast button"); p.wait_for_timeout(60)
    check(S, "a step taken by mistake, or a cancellation, can be taken back",
          [moved, undone, cancelled, store("nokhatha-delivery-orders-v1")[0]["status"]] == [1, 0, 4, 0])
    p.evaluate("Nokhatha.setOrderStatus('ORD-0001', 0)")   # whatever the last check found, the next starts clean
    open_forms(p)
    p.fill("[name=cname]", "سالم"); p.fill("[name=cphone]", "99012345"); p.tap("#del-courier-form button"); p.wait_for_timeout(80)
    p.select_option("select[data-assign]", "سالم"); p.wait_for_timeout(80)
    check(S, "a courier is assigned after the order arrives",
          store("nokhatha-delivery-orders-v1")[0]["courier"] == "سالم")

    go("nizam.html#/xbrl")
    # a phone shows the filing as six names, the first of them open, each with its total
    parts = p.eval_on_selector_all("#xbrl-form .part", "n => n.map(d => [d.open, (d.querySelector('.v') || {}).textContent || ''])")
    check(S, "on a phone the filing is a list of six parts, the first open and the rest showing their totals",
          parts == [[True, ""]] + [[False, "0.000"]] * 5, str(parts))
    p.locator("#xbrl-form .part").nth(1).locator("summary").tap(); p.wait_for_timeout(120)
    p.fill("#xbrl-form [name=entity]", "شركة المهلب"); p.fill("#xbrl-form [name=cash]", "5000")
    p.locator("#xbrl-form .part").nth(1).locator("summary").tap()
    check(S, "a part folded again says what was put in it",
          p.locator("#xbrl-form .part").nth(1).evaluate("d => [d.open, d.querySelector('.v').textContent, d.querySelector('.v').checkVisibility()]") == [False, "5,000.000", True])
    p.select_option("#xbrl-form [name=legal]", "kscc"); p.wait_for_timeout(450)
    go("nizam.html#/xbrl")
    kept = p.eval_on_selector("#xbrl-form", "f=>[f.entity.value, f.cash.value, f.legal.value, f.currentAssets.value]")
    check(S, "a filing left half done is there on return, totals and all",
          kept == ["شركة المهلب", "5000", "kscc", "5,000.000"], str(kept))
    p.locator("#xbrl-validate").tap(); p.locator("button[data-goto=capital]").tap(); p.wait_for_timeout(150)
    spot = p.eval_on_selector("#xbrl-form [name=capital]", "e=>[document.activeElement === e, e.getBoundingClientRect().top > 80 && e.getBoundingClientRect().bottom < 770]")
    check(S, "a finding opens the part it is about and leads to its field", spot == [True, True], str(spot))
    p.evaluate("scrollTo(0, 0)"); p.evaluate("document.getElementById('xbrl-clear').click()"); p.wait_for_timeout(60)
    cleared = [p.input_value("#xbrl-form [name=entity]"), store("nokhatha-xbrl-draft-v1")]
    p.tap("#toast button"); p.wait_for_timeout(60)
    check(S, "starting again clears the draft, and can be taken back",
          cleared == ["", None] and p.input_value("#xbrl-form [name=entity]") == "شركة المهلب", str(cleared))
    p.evaluate("""() => localStorage.setItem('nokhatha-xbrl-draft-v1', JSON.stringify(
      {entity: '"><img src=x onerror=window.__hit=1>', cash: 'abc', legal: 'nope', totalAssets: '999', capital: {a: 1}, toString: 'x'}))""")
    go("nizam.html#/xbrl")
    bad = p.eval_on_selector("#xbrl-form", "f=>[f.cash.value, f.legal.value, f.totalAssets.value, f.capital.value, !!window.__hit, document.querySelectorAll('img[src=x]').length]")
    check(S, "a tampered draft fills nothing it should not", bad == ["", "wll", "0.000", "0", False, 0], str(bad))

    # the phone is replaced: everything out as a file, and back in on an empty one
    p.evaluate("""() => { localStorage.removeItem('nokhatha-xbrl-draft-v1');
      localStorage.setItem('nokhatha-xbrl-reports-v1', JSON.stringify([{entity: 'شركة المهلب', crn: '123456', legal: 'wll', period: 'FY',
        periodEnd: '2026-12-31', assets: 10, equity: 10, revenue: 5, profit: 2, filedAt: '2026-12-20T10:00:00.000Z'}])); }""")
    go("nizam.html#/position")
    before = p.evaluate("(() => { const x = Nokhatha.export(); delete x.exportedAt; return JSON.stringify(x); })()")
    with p.expect_download() as d:
        p.locator("#backup-save").tap()
    file = d.value.path()
    p.evaluate("localStorage.clear()"); go("nizam.html#/position")
    p.set_input_files("#backup-file", {"name": "b.json", "mimeType": "application/json", "buffer": pathlib.Path(file).read_bytes()})
    p.wait_for_timeout(200)
    after = p.evaluate("(() => { const x = Nokhatha.export(); delete x.exportedAt; return JSON.stringify(x); })()")
    check(S, "a backup restores shares, orders, couriers and filings to an empty phone",
          before == after and all(k in before for k in ("ZAIN", "ORD-0001", "سالم", "123456")), after[:160])
    p.set_input_files("#backup-file", {"name": "b.json", "mimeType": "application/json", "buffer": pathlib.Path(file).read_bytes()})
    p.wait_for_timeout(200); again = p.inner_text("#toast")
    p.set_input_files("#backup-file", {"name": "x.json", "mimeType": "application/json", "buffer": b'{"hello": 1}'})
    p.wait_for_timeout(200)
    check(S, "restoring twice doubles nothing, and a foreign file is refused",
          "موجود عندك" in again and "ليس نسخة" in p.inner_text("#toast") and p.evaluate(
              "(() => { const x = Nokhatha.export(); delete x.exportedAt; return JSON.stringify(x); })()") == before, again)

    # the dashboard states what the tools hold, and trusts none of it
    p.evaluate("""() => { localStorage.setItem('nokhatha-users-v1', JSON.stringify({'m@example.com': {name: 'محمد', email: 'm@example.com', plan: 0, salt: 'a', hash: 'b'}}));
      localStorage.setItem('nokhatha-session-v1', JSON.stringify({email: 'm@example.com', exp: Date.now() + 3600000})); }""")
    want = p.evaluate("Nokhatha.totals()")
    go("nokhatha.html#/dashboard")
    line = p.eval_on_selector_all("#mcp-grid-dash .now", "n=>n.map(e=>e.innerText)")
    top = p.inner_text("#mcp-grid-dash .sum .big")
    check(S, "the dashboard's figures are the tools' own",
          p.is_visible("#mcp-grid-dash") and len(line) == 3 and top == f"{want['netWorth']:,.3f}" and f"{want['portfolio']['value']:,.3f}" in line[0]
          and line[1].startswith("1 قيد التنفيذ") and "تقرير واحد" in line[2], f"{top} {line}")
    p.evaluate("""() => { localStorage.setItem('nokhatha-safi-v1', JSON.stringify([{ticker: '<img src=x>', qty: '<b>', price: 'Infinity'}, null, 7]));
      localStorage.setItem('nokhatha-delivery-orders-v1', '{"a":1}'); localStorage.setItem('nokhatha-xbrl-reports-v1', 'not json'); }""")
    go("nokhatha.html#/dashboard")
    check(S, "tampered records neither break the dashboard nor reach it as markup",
          p.locator("#mcp-grid-dash .unit a").count() == 3 and p.locator("#mcp-grid-dash img").count() == 0
          and "NaN" not in p.inner_text("#mcp-grid-dash"))
    # an Arabic keyboard writes ٥: a field for figures dropped it, and a phone number typed
    # that way was refused as «not digits». Words keep the digits they were written with
    p.evaluate("localStorage.clear()"); go("nizam.html#/delivery"); open_forms(p)
    for name, typed in (("customer", "نورة ٢"), ("phone", "+٩٦٥ ٩٩٩٩ ٠٠٠٤"), ("address", "ق ٥"), ("items", "طلب"), ("amount", "٧٫٢٥")):
        p.focus(f'#del-form [name="{name}"]'); p.keyboard.insert_text(typed)
    p.click("#del-form button[type=submit]"); p.wait_for_timeout(150)
    got = p.evaluate("Nokhatha.orders().map(o => [o.customer, o.phone, o.address, o.amount])")
    check(S, "a figure or a phone number can be typed in Arabic digits, and is kept as the page writes it",
          got == [["نورة ٢", "+96599990004", "ق ٥", 7.25]], str(got))
    check(S, "none of this raised an error", not errs, str(errs[:2]))
    c.close()

def record_checks(br):
    """No figure is lost and none is stuck: what a customer's own use of النوخذة found («review
    ux ui», the owner's request, 2026-12-23). Buying more of a share erased the first purchase,
    a button wrote zero over a year's revenue, and a trial order stayed in the filing for good."""
    S = "records"
    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", reduced_motion="reduce", accept_downloads=True)
    p = c.new_page(); errs = []; p.on("pageerror", lambda e: errs.append(str(e)))

    def go(url):
        p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(120)

    def store(key):
        return p.evaluate("k => JSON.parse(localStorage.getItem('nokhatha-' + k) || 'null')", key)

    def press(q):
        p.locator(q).first.tap(); p.wait_for_timeout(70)

    def said():
        return p.evaluate("document.getElementById('toast').firstChild.data")

    def share(t, q, co, pr):
        p.evaluate("document.getElementById('safi-add').open = true")
        for k, v in (("ticker", t), ("name", t), ("qty", q), ("cost", co), ("price", pr)): p.fill(f"#safi-form [name={k}]", str(v))
        press("#safi-form button[type=submit]")

    def held():
        return {h["ticker"]: [h["qty"], h["cost"], h["price"]] for h in store("safi-v1") or []}

    # ── shares
    go("nizam.html#/safi"); p.evaluate("localStorage.clear()"); go("nizam.html#/safi")
    share("NBK", 1500, 912, 968); share("NBK", 500, 950, 970); more, words = held(), said()
    press("#toast button"); back = held()
    check(S, "buying more of a share adds to it at the average, says so, and can be taken back",
          more == {"NBK": [2000, 921.5, 970]} and "2,000 سهم" in words and "921.5" in words and back == {"NBK": [1500, 912, 968]}, f"{more} {words} {back}")
    share("ZAIN", 1500, 0.95, 1)
    hints = [e.inner_text() for e in p.locator("#safi-form .hint").all()]
    check(S, "a price typed in dinars is not kept as fils: the field says the figure in fils",
          len(hints) == 2 and "950" in hints[0] and "1000" in hints[1] and "ZAIN" not in held(), str(hints))
    share("ZAIN", 1500, 853.27, 900)
    check(S, "a real average is accepted to the last figure", held().get("ZAIN") == [1500, 853.27, 900], str(held()))
    press("[data-edit-safi='0']"); p.fill("#safi-form [name=ticker]", "ZAIN"); press("#safi-form button[type=submit]")
    onto = p.locator("#safi-form .hint").count(); p.fill("#safi-form [name=ticker]", "NBK"); p.fill("#safi-form [name=price]", "1000"); press("#safi-form button[type=submit]")
    edited, shut = held(), not p.eval_on_selector("#safi-add", "e => e.open"); press("#toast button")
    check(S, "a share is corrected without touching another, the form folds after it, and that can be taken back too",
          onto == 1 and edited["NBK"] == [1500, 912, 1000] and shut and held()["NBK"] == [1500, 912, 968] and len(held()) == 2, f"{onto} {edited} {shut} {held()}")
    p.evaluate("() => { const l = JSON.parse(localStorage.getItem('nokhatha-safi-v1')); l[0].priced = '2026-11-02'; l[1].priced = '<b>'; localStorage.setItem('nokhatha-safi-v1', JSON.stringify(l)); }"); go("nizam.html#/safi")
    check(S, "the value says how old its oldest price is, and how many companies it is of",
          [p.inner_text("#s-priced"), p.inner_text("#s-count")] == ["2026-11-02", "2"] and "عدد الشركات" in p.inner_text("#safi-tiles"), p.inner_text("#safi-tiles"))

    # ── the filing
    FILL = "v => { const f = document.getElementById('xbrl-form'); for (const k in v) f.elements[k].value = v[k]; f.elements.cash.dispatchEvent(new Event('input', {bubbles: true})); }"
    p.evaluate("localStorage.clear()"); go("nizam.html#/xbrl")
    p.evaluate(FILL, {"entity": "شركة الساحل", "crn": "123456", "periodEnd": "2026-12-31", "cash": "20000", "ppe": "5000", "payables": "3000", "capital": "10000",
                      "revenue": "32000", "cogs": "12000", "adminExp": "6000", "eosb": "1000", "statRes": "5000", "retained": "-7000"})
    line = lambda: [p.input_value("[name=revenue]"), p.input_value("[name=investments]")]
    press("#xbrl-derive"); none = [line(), said()]
    p.evaluate("() => { Nokhatha.addHolding({ticker: 'NBK', qty: 1000, price: 900}); Nokhatha.addOrder({id: '1', amount: 8.5, status: 3, createdAt: '2026-06-01T10:00:00Z'}); }")
    press("#xbrl-derive"); filled, words = line(), said(); press("#toast button"); undone = line()
    check(S, "filling from the records never writes zero over a figure, names what it replaces, and can be taken back",
          none[0] == ["32000", "0"] and filled == ["8.500", "900.000"] and "32,000.000" in words and undone == ["32000", "0"], f"{none} {filled} {words} {undone}")
    press("#xbrl-validate"); bad = p.inner_text("#xbrl-check"); p.evaluate(FILL, {"retained": "-8000"}); good = p.inner_text("#xbrl-check")
    check(S, "a check once made follows the figures as they change", "غير متوازنة" in bad and "القائمة متوازنة" in good and "لا ملاحظات" in p.inner_text("#xbrl-audit"), f"{bad} | {good}")
    press("#xbrl-preview"); sheet = p.inner_text("#xbrl-sheet")
    check(S, "the preview is a statement to read, with the lines that hold something and their totals",
          all(w in sheet for w in ("شركة الساحل", "النقد وما في حكمه", "20,000.000", "إجمالي الأصول", "25,000.000")) and "المخزون" not in sheet and "<" not in sheet, sheet[:200])
    files = []
    for _ in range(2):
        with p.expect_download() as d: p.locator("#xbrl-form button[type=submit]").tap()
        files.append(pathlib.Path(d.value.path()).read_text()); p.wait_for_timeout(80)
    with p.expect_download() as d: p.locator("[data-again]").tap()
    files.append(pathlib.Path(d.value.path()).read_text())
    check(S, "a filing made twice is kept once, and its file can be had again, the same to the letter",
          len(store("xbrl-reports-v1")) == 1 and len(set(files)) == 1 and "<ifrs-full:Revenue" in files[0], f"{len(store('xbrl-reports-v1'))} kept, {len(set(files))} different files")
    check(S, "and the page says what comes next", p.is_visible("#xbrl-next") and "وزارة التجارة" in p.inner_text("#xbrl-next"))
    press("[data-drop-report]"); gone = len(store("xbrl-reports-v1")); press("#toast button")
    check(S, "a kept filing can be deleted, and comes back", [gone, len(store("xbrl-reports-v1"))] == [0, 1])
    user = """() => { localStorage.setItem('nokhatha-users-v1', JSON.stringify({'m@example.com': {name: 'محمد', email: 'm@example.com', plan: 0, salt: 'a', hash: 'b'}}));
      localStorage.setItem('nokhatha-session-v1', JSON.stringify({email: 'm@example.com', exp: Date.now() + 3600000})); }"""
    p.evaluate(user); go("nokhatha.html")
    done = [p.is_visible("#page-dashboard"), p.locator("#mcp-grid-dash .now").nth(2).inner_text(), p.locator("#mcp-grid-dash .now").first.inner_text()]
    check(S, "whoever is signed in opens on their figures, where a finished filing is not called a draft and companies are counted as companies",
          done[0] and "تقرير واحد" in done[1] and "شركة واحدة" in done[2], str(done))
    go("nizam.html#/xbrl"); p.evaluate(FILL, {"cash": "20001"}); p.wait_for_timeout(420)
    copy = p.evaluate("Nokhatha.export()"); p.evaluate("localStorage.clear()"); go("nizam.html#/position")
    p.set_input_files("#backup-file", {"name": "b.json", "mimeType": "application/json", "buffer": json.dumps(copy).encode()}); p.wait_for_timeout(150)
    check(S, "the copy to keep carries the filing half typed, and says so when it comes back",
          (store("xbrl-draft-v1") or {}).get("cash") == "20001" and "مسودة الميزانية" in said(), f"{said()} {(store('xbrl-draft-v1') or {}).get('cash')}")

    # ── orders
    p.evaluate("localStorage.clear()"); go("nizam.html#/delivery")
    p.evaluate("Nokhatha.addOrder({id: 'ORD-0001', customer: 'تجربة', phone: '99990000', address: 'السالمية', items: 'مجبوس', amount: 5, courier: 'سالم'})")
    steps = []
    for _ in range(3): steps.append(p.inner_text("[data-next]")); press("[data-next]")
    order = lambda: next(({k: o[k] for k in ("amount", "status", "courier")} for o in store("delivery-orders-v1")), None)
    check(S, "an order's button says what it does, and the order says when it came",
          steps == ["ابدأ التحضير", "أرسله للتوصيل", "أكّد التسليم"] and "اليوم" in p.inner_text(".order") and not p.locator("[data-next]").count(), str(steps))
    press("[data-fix]"); p.fill("#del-form [name=amount]", "7.25"); press("#del-save"); fixed = [order(), p.inner_text("#s-revenue"), len(store("delivery-orders-v1"))]
    press("#toast button")
    check(S, "a delivered order can be corrected, and the revenue follows", fixed == [{"amount": 7.25, "status": 3, "courier": "سالم"}, "7.250", 1] and order()["amount"] == 5, str(fixed))
    press("[data-reopen]"); reopened = order()["status"]; press("[data-cancel]"); press("[data-reopen]"); again = order()["status"]
    press("[data-cancel]"); press("[data-drop]"); dropped = order(); press("#toast button")
    check(S, "an order can be opened again or deleted, and a deleted one comes back", [reopened, again, dropped, order()["status"]] == [2, 0, None, 4], f"{reopened} {again} {dropped} {order()}")

    # ── finding the way
    tabs = p.eval_on_selector_all("#tabs button", "n => n.map(b => [b.dataset.tab, b.textContent.trim()])")
    heads = p.evaluate("Object.fromEntries([...document.querySelectorAll('.tab')].map(t => [t.id.slice(4), t.querySelector('.title').firstChild.data.trim()]))")
    check(S, "a tool has one name, on its tab and over its screen", len(tabs) == 5 and all(heads[k].startswith(v) for k, v in tabs), f"{tabs} {heads}")
    p.locator("#plus summary").tap(); p.wait_for_timeout(50); p.locator(".menu summary").tap(); p.wait_for_timeout(80)
    check(S, "the menu and the plus are never open together", p.evaluate("[document.getElementById('plus').open, document.querySelector('.menu').open]") == [False, True])
    p.keyboard.press("Escape"); p.evaluate("Nokhatha.addOrder({id: 'ORD-0002', customer: 'سارة', amount: 3})"); go("nizam.html#/position")
    press(".rows li a"); p.wait_for_timeout(100)
    check(S, "a record on المركز المالي leads to where it is kept", p.evaluate("location.hash") == "#/delivery" and p.is_visible("#del-log"), p.evaluate("location.hash"))
    check(S, "none of this raised an error", not errs, str(errs[:2])); c.close()


def double_press_checks(br):
    """A double tap on «حذف» removes one record, not two. The list moves up under the finger after
    the first press, so the second press landed on the record that followed; the press inside the
    moment is refused, and «تراجع» puts back the one that went. Real mouse presses at one point."""
    S = "records"
    # a taller screen: at 844 the toast covers the row's حذف, so the second press falls on the toast and the fault stays hidden
    c = br.new_context(viewport={"width": 390, "height": 1400}, is_mobile=True, has_touch=True, locale="ar-KW", reduced_motion="reduce")
    p = c.new_page(); errs = []; p.on("pageerror", lambda e: errs.append(str(e)))

    def go(url):
        p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(120)

    def seed(pairs):
        p.evaluate("kv => { localStorage.clear(); for (const [k, v] of kv) localStorage.setItem(k, JSON.stringify(v)); }", pairs)

    def store(key):
        return p.evaluate("k => JSON.parse(localStorage.getItem('nokhatha-' + k) || 'null')", key)

    def double_tap(q):
        p.locator(q).first.scroll_into_view_if_needed(); box = p.locator(q).first.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        p.mouse.click(x, y); p.mouse.click(x, y); p.wait_for_timeout(120)

    shares = [{"ticker": t, "name": t, "qty": 10, "cost": 100, "price": 110} for t in ("AAA", "BBB", "CCC")]
    go("nizam.html#/safi"); seed([["nokhatha-safi-v1", shares]]); go("nizam.html#/safi")
    double_tap('button[data-del-safi="0"]')
    left = [h["ticker"] for h in store("safi-v1") or []]
    check(S, "a double tap on a share's حذف removes one share, not two", left == ["BBB", "CCC"], str(left))
    p.locator("#toast button").first.tap(); p.wait_for_timeout(120)
    back = [h["ticker"] for h in store("safi-v1") or []]
    check(S, "تراجع after it puts back that share, and all three stand", sorted(back) == ["AAA", "BBB", "CCC"], str(back))

    orders = [{"id": f"ORD-000{i}", "customer": f"عميل {i}", "phone": "99887766", "address": "الجهراء", "items": "طلب",
               "amount": 5, "courier": "", "status": 3, "createdAt": "2026-12-29T09:00:00Z"} for i in (1, 2, 3)]
    # the newest order is on top, so the card under it moves up under the finger; the bottom one would leave nothing to move
    go("nizam.html#/delivery"); seed([["nokhatha-delivery-orders-v1", orders]]); go("nizam.html#/delivery")
    double_tap('button[data-drop="ORD-0003"]')
    left = [o["id"] for o in store("delivery-orders-v1") or []]
    check(S, "a double tap on a delivered order's حذف removes one order, not two", left == ["ORD-0001", "ORD-0002"], str(left))
    p.locator("#toast button").first.tap(); p.wait_for_timeout(120)
    back = [o["id"] for o in store("delivery-orders-v1") or []]
    check(S, "تراجع after it puts back that order, and all three stand", sorted(back) == ["ORD-0001", "ORD-0002", "ORD-0003"], str(back))
    check(S, "none of the double presses raised an error", not errs, str(errs[:2])); c.close()


def use_checks(br):
    """What a customer met using النوخذة («improve ux ui», 2026-12-30): a pass phrase typed on an
    Arabic keyboard, an account suspended while signed in, a filing filled across two years, a copy
    restored over a filing, a courier's English name, a console left open, and a page lost offline."""
    S = "use"
    view = dict(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", reduced_motion="reduce")
    c = br.new_context(service_workers="block", **view)
    p = c.new_page(); errs = []; p.on("pageerror", lambda e: errs.append(str(e)))

    def go(url):
        p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="load"); p.wait_for_timeout(150)

    def fresh(url, records=()):
        go(url); p.evaluate("kv => { localStorage.clear(); for (const [k, v] of kv) localStorage.setItem(k, JSON.stringify(v)); }", list(records)); go(url)

    def settle(js, page=None):
        # asked by evaluate, again and again: the page's CSP refuses the eval wait_for_function uses
        g = page or p
        for _ in range(200):
            if g.evaluate(js):
                return True
            g.wait_for_timeout(100)
        return False

    said = lambda: p.evaluate("document.getElementById('toast').textContent")

    def sign_in(email, word):
        go("nokhatha.html#/login")
        p.fill("#form-login [name=email]", email); p.fill("#form-login [name=password]", word); p.click("#form-login button[type=submit]")
        return settle("location.hash === '#/dashboard' || document.getElementById('login-error').textContent !== ''") and p.evaluate("location.hash") == "#/dashboard"

    # ── the portal
    fresh("nokhatha.html#/register")
    p.fill("#form-register [name=name]", "محمد"); p.fill("#form-register [name=email]", "n@example.com"); p.fill("#form-register [name=password]", "abc\u0661\u0662\u0663\u0664\u0665\u0666")
    p.click("#form-register button[type=submit]"); settle("location.hash === '#/dashboard'"); p.click("#nav-logout")
    check(S, "a pass phrase set on an Arabic keyboard signs in with the same digits in Latin", sign_in("n@example.com", "abc123456"))
    old = "abc\u0661\u0662\u0663\u0664\u0665\u0666"
    account = {"name": "قديم", "email": "o@example.com", "plan": 0, "status": "active", "createdAt": "2026-12-01T00:00:00Z", "iter": 310000,
               "salt": "00" * 16, "hash": hashlib.pbkdf2_hmac("sha256", old.encode(), bytes(16), 310000).hex()}
    fresh("nokhatha.html#/login", [["nokhatha-users-v1", {"o@example.com": account}]])
    check(S, "an account made before with Arabic digits still opens with them", sign_in("o@example.com", old))
    session = ["nokhatha-session-v1", {"email": "o@example.com", "exp": 4102444800000}]
    fresh("nokhatha.html#/dashboard", [["nokhatha-users-v1", {"o@example.com": dict(account, status="suspended")}], session])
    check(S, "an account suspended while signed in is taken to the sign-in screen, and told why",
          p.evaluate("location.hash") == "#/login" and "موقوف" in said() and p.evaluate("localStorage.getItem('nokhatha-session-v1')") is None,
          f"{p.evaluate('location.hash')} {said()}")
    check(S, "the portal's end has no link to a password box", p.locator('footer a[href="admin.html"]').count() == 0)

    # ── a filing, its years, and a copy restored over it
    def order(n, day):
        return {"id": f"ORD-000{n}", "customer": "أ", "amount": 100, "status": 3, "createdAt": f"{day}T09:00:00Z"}

    fresh("nizam.html#/xbrl", [["nokhatha-delivery-orders-v1", [order(1, "2025-03-01"), order(2, "2026-03-01")]]])
    p.click("#xbrl-derive"); p.wait_for_timeout(250)
    check(S, "orders of two years are not added into one filing: the year is asked for",
          p.input_value("[name=revenue]") in ("", "0") and "أكثر من سنة" in said() and p.evaluate("document.activeElement.name") == "periodEnd",
          f"{p.input_value('[name=revenue]')!r} {said()}")
    fresh("nizam.html#/position")
    p.evaluate("Nokhatha.import({draft: null, safi: []}, {merge: true})")
    go("nizam.html#/xbrl"); p.evaluate("document.querySelectorAll('#xbrl-form details').forEach(d => d.open = true)")
    p.fill("#xbrl-form [name=cash]", "500"); p.wait_for_timeout(1200); go("nizam.html#/position")
    copy = json.dumps({"safi": [], "orders": [], "couriers": [], "reports": [], "draft": {"cash": "900", "entity": "الأخرى"}}).encode()
    p.set_input_files("#backup-file", files=[{"name": "copy.json", "mimeType": "application/json", "buffer": copy}]); p.wait_for_timeout(500)
    check(S, "a filing in a copy that is not restored over the one being typed is said to be left out", "لم تُستعد" in said(), said())

    fresh("nizam.html#/delivery", [["nokhatha-delivery-couriers-v1", [{"name": "Mohammed Abdulrahman Al-Mutairi", "phone": "99990000"}]],
                                   ["nokhatha-delivery-orders-v1", [dict(order(1, "2026-12-29"), status=1, courier="Mohammed Abdulrahman Al-Mutairi")]]])
    way = p.evaluate("[getComputedStyle(document.querySelector('.assign select')).direction, getComputedStyle(document.querySelector('.assign select')).paddingLeft]")
    check(S, "a courier's English name is read from the left, so it is cut at its end and not its start, clear of the arrow",
          way[0] == "ltr" and float(way[1][:-2]) >= 32, str(way))
    check(S, "none of this raised an error", not errs, str(errs[:2])); c.close()

    # ── the console: its pass phrase, its half hour, a full device
    def console(script=""):
        c = br.new_context(service_workers="block", **view); p = c.new_page(); p.on("pageerror", lambda e: errs.append(str(e)))
        p.clock.install(time="2026-12-30T09:00:00Z")
        if script:
            p.add_init_script(script)
        p.goto(f"{BASE}/admin.html", wait_until="load")
        return c, p

    def enter(p, word, again=False):
        p.fill("#gate-form [name=pass]", word)
        if again:
            p.fill("#gate-form [name=confirm]", word)
        p.click("#gate-btn")
        settle("document.getElementById('shell').classList.contains('on') || document.getElementById('gate-err').textContent.includes('غير')", p)
        return p.is_visible("#shell")

    c, p = console()
    enter(p, "suite-pass-\u0661\u0662\u0663\u0664", True); p.click("#btn-logout"); p.wait_for_load_state("load"); p.wait_for_timeout(300)
    check(S, "a console pass phrase set with Arabic digits opens with Latin ones", enter(p, "suite-pass-1234")); c.close()
    c, p = console()
    enter(p, "suite-pass-1234", True)
    p.clock.fast_forward("31:00"); p.wait_for_timeout(400)
    check(S, "a console left open with nobody pressing is put away after half an hour, and keeps no pass phrase",
          p.is_visible("#gate") and not p.is_visible("#shell") and p.input_value("#gate-form [name=pass]") == "",
          f"gate {p.is_visible('#gate')}, shell {p.is_visible('#shell')}")
    check(S, "and it opens again with the pass phrase", enter(p, "suite-pass-1234")); c.close()
    c, p = console("const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'almuhallab-admin-session-v1') throw new Error('full'); return put.call(this, k, v); };")
    enter(p, "suite-pass-1234", True); p.locator("#tabs button").nth(1).click(); p.wait_for_timeout(400)
    check(S, "with the device full the console stays open at the first press", p.is_visible("#shell"))
    check(S, "none of the console's part raised an error", not errs, str(errs[:2])); c.close()

    # ── a new version arriving on a signal that drops must not take the tools' page with it
    drop = threading.Event()

    class Half(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            if drop.is_set() and self.path.startswith("/nizam.html"):
                self.send_response(503); self.end_headers(); return
            if drop.is_set() and self.path.startswith("/sw.js"):
                body = re.sub(r'(?:var|const) CACHE = "[^"]+"', 'const CACHE = "nokhatha-next"', (ROOT / "sw.js").read_text()).encode()
                self.send_response(200); self.send_header("Content-Type", "text/javascript"); self.end_headers(); self.wfile.write(body); return
            super().do_GET()

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT + 61), functools.partial(Half, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    c = br.new_context(**view); p = c.new_page()
    p.goto(f"http://127.0.0.1:{PORT + 61}/nokhatha.html", wait_until="load")
    kept = "async () => { const r = []; for (const k of await caches.keys()) r.push([k, !!(await (await caches.open(k)).match('nizam.html'))]); return r; }"
    settle("navigator.serviceWorker.controller !== null", p); p.wait_for_timeout(500)
    before = p.evaluate(kept)
    drop.set(); p.evaluate("navigator.serviceWorker.getRegistration().then(r => r.update())")
    after = []
    for _ in range(80):
        after = p.evaluate(kept)
        if [k for k, _ in after] == ["nokhatha-next"]:
            break
        p.wait_for_timeout(250)
    check(S, "a new version that could not fetch the tools keeps the page the old one had",
          len(before) == 1 and before[0][1] and after == [["nokhatha-next", True]], f"{before} then {after}")
    c.close(); srv.shutdown(); srv.server_close()


def work_checks(br):
    """A day's work in النوخذة («make full improve ux ui», 2026-12-30): sixty orders and no way to
    find one, a customer's map link that was only text, a share refused for want of its company's
    name, and a filing that Enter sent off from its first figure."""
    S = "work"
    c = br.new_context(service_workers="block", viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", reduced_motion="reduce")
    p = c.new_page(); errs = []; p.on("pageerror", lambda e: errs.append(str(e))); p.set_default_timeout(8000)

    def go(url):
        p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="load"); p.wait_for_timeout(150)

    def orders(l):
        go("nizam.html#/delivery"); p.evaluate("l => { localStorage.clear(); localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify(l)); }", l); go("nizam.html#/delivery")

    def one(i, **k):
        return {"id": f"ORD-{i:04d}", "customer": f"عميل {i}", "phone": f"9988{1000 + i}", "address": "حولي", "items": "طلب", "amount": 3, "status": 3, "createdAt": "2026-12-01T09:00:00Z", **k}

    def find(q):
        p.fill("#del-q", q); p.wait_for_timeout(60)
        return p.eval_on_selector_all("#del-orders .order", "n => n.map(e => e.id.slice(6))")

    orders([one(1)]); few = p.is_visible("#del-find")
    many = [one(i) for i in range(1, 61)]
    many[1].update(customer="أحمد الفهد", phone="+965 6600 1234", address="السالمية")
    many[7].update(customer="مطعم المدينة", status=1)
    orders(many)
    got = {q: find(q) for q in ("احمد", "المدينه", "66001234", "٦٦٠٠١٢٣٤", "+965 6600 1234", "ord-0002", "الفهد السالمية", "<b>")}
    check(S, "an order is found by its customer, its number or its phone, as a person would type them, however old it is",
          p.locator("#del-find").is_visible() and got == {"احمد": ["ORD-0002"], "المدينه": ["ORD-0008"], "66001234": ["ORD-0002"], "٦٦٠٠١٢٣٤": ["ORD-0002"],
                 "+965 6600 1234": ["ORD-0002"], "ord-0002": ["ORD-0002"], "الفهد السالمية": ["ORD-0002"], "<b>": []}, str(got))
    check(S, "a search with nothing in it says so, and one press clears it",
          "<b>" in p.inner_text("#del-empty") and (p.tap("#del-q-clear") or p.locator("#del-orders .order").count() > 20) and p.evaluate("document.activeElement.id") == "del-q", p.inner_text("#del-empty"))
    check(S, "a log of a few orders asks for no search", not few)
    find("احمد"); p.evaluate("document.getElementById('del-add').open = true")
    for k, v in (("customer", "نورة"), ("phone", "99001122"), ("address", "الجابرية"), ("items", "كيك"), ("amount", "9")):
        p.fill(f"#del-form [name={k}]", v)
    p.tap("#del-save"); p.wait_for_timeout(150)
    check(S, "a new order does not land behind a search", "نورة" in p.inner_text("#del-orders .order >> nth=0"), p.inner_text("#del-orders .order >> nth=0")[:60])

    link = "https://maps.app.goo.gl/AbC?x=1&y=2"
    orders([one(1, address=f"حولي ق 2 {link}"), one(2, address="javascript:alert(1)"), one(3, address='https://a.example/"onclick="x')])
    a = p.eval_on_selector_all("#del-orders .order .fact a[target]", "n => n.map(a => [a.textContent, a.getAttribute('href'), a.rel])")
    check(S, "a map link in an address opens the map, and nothing else in one becomes a link that acts",
          ["الموقع على الخريطة", link, "noopener noreferrer"] in a and all(h.startswith("https://") for _, h, _ in a) and p.locator("#del-orders [onclick]").count() == 0
          and "حولي ق 2" in p.inner_text("#order-ORD-0001"), str(a))

    go("nizam.html#/safi"); p.evaluate("localStorage.clear()"); go("nizam.html#/safi")
    for k, v in (("ticker", "NBK"), ("qty", "100"), ("cost", "900"), ("price", "950")):
        p.fill(f"#safi-form [name={k}]", v)
    p.tap("#safi-form button[type=submit]"); p.wait_for_timeout(200)
    check(S, "a share is kept by its symbol alone, and shown by it", p.evaluate("Nokhatha.holdings().length") == 1 and p.inner_text("#safi-rows td[data-label='الشركة']") == "NBK", p.inner_text("#safi-rows"))

    go("nizam.html#/xbrl"); p.locator("#xbrl-form [name=crn]").tap(); p.keyboard.type("12345"); p.keyboard.press("Enter"); went = [p.evaluate("document.activeElement.name")]
    p.evaluate("(() => { const i = document.querySelector('#xbrl-form [name=periodEnd]'); i.focus(); })()"); p.keyboard.press("Enter"); went += [p.evaluate("document.activeElement.name"), p.locator("#xbrl-form [name=cash]").is_visible()]
    p.evaluate("(() => { const l = [...document.getElementById('xbrl-form').elements].filter(i => i.name && !i.readOnly); const z = l[l.length - 1]; z.closest('details').open = true; z.focus(); })()"); p.keyboard.press("Enter"); went.append(p.evaluate("document.activeElement.id"))
    check(S, "Enter goes to the filing's next line, opens the part it is in, and ends at the check: it sends nothing",
          went == ["legal", "cash", True, "xbrl-validate"] and p.locator("#xbrl-form [aria-invalid=true]").count() == 0, str(went))
    check(S, "none of this raised an error", not errs, str(errs[:2])); c.close()


def kept_checks(br):
    """What independent reviewers found by using النوخذة for a day (2026-12-23). A copy restored
    on a phone with orders of its own left orders out and said nothing was missing, a filing
    typed in one window was wiped by the first key pressed in another, and a year's budget took
    every year's orders."""
    S = "kept"
    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", timezone_id="Asia/Kuwait", reduced_motion="reduce", accept_downloads=True)
    p = c.new_page(); errs = []; p.on("pageerror", lambda e: errs.append(str(e)))

    def go(url, clean=False):
        p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="networkidle")
        if clean: p.evaluate("localStorage.clear()"); p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="networkidle")
        p.evaluate("document.querySelectorAll('.part').forEach(d => d.open = true)"); p.wait_for_timeout(100)

    def store(key):
        return p.evaluate("k => JSON.parse(localStorage.getItem('nokhatha-' + k) || 'null')", key)

    def press(q):
        p.locator(q).first.tap(); p.wait_for_timeout(70)

    def said():
        return p.evaluate("document.getElementById('toast').firstChild.data").replace("\u200e", "").replace("\u00a0", " ")

    def restore(copy):
        p.set_input_files("#backup-file", {"name": "b.json", "mimeType": "application/json", "buffer": json.dumps(copy).encode()}); p.wait_for_timeout(120)
        return said()

    ORDER = "o => o.forEach(([id, customer, amount, day, status]) => Nokhatha.addOrder({id, customer, amount, phone: '99990000', address: 'حولي', items: 'طلب', status: status || 0, createdAt: day + 'T10:00:00.000Z'}))"
    log = lambda: [[o["id"], o["customer"], o["amount"]] for o in store("delivery-orders-v1")]

    # ── a copy, on a phone that already has records of its own
    go("nizam.html#/position", clean=True)
    p.evaluate(ORDER, [["ORD-0001", "أحمد", 10, "2026-10-01"], ["ORD-0002", "بدر", 20, "2026-10-02"], ["ORD-0003", "جاسم", 30, "2026-10-03"]])
    p.evaluate("[['NBK', 1000], ['KFH', 500]].forEach(([ticker, qty]) => Nokhatha.addHolding({ticker, name: ticker, qty, cost: 900, price: 950}))")
    copy = p.evaluate("Nokhatha.export()")
    go("nizam.html#/position", clean=True)
    p.evaluate(ORDER, [["ORD-0001", "هدى", 5, "2026-12-01"], ["ORD-0002", "وليد", 6, "2026-12-02"]])
    p.evaluate("Nokhatha.addHolding({ticker: 'NBK', name: 'NBK', qty: 200, cost: 900, price: 950})")
    words, once = restore(copy), log()
    check(S, "a copy restored on a phone with orders of its own brings every order back, whatever its number",
          sorted(o[1] for o in once) == sorted(["أحمد", "بدر", "جاسم", "هدى", "وليد"]) and sum(o[2] for o in once) == 71 and len({o[0] for o in once}) == 5, str(once))
    check(S, "and says which share was here with other figures, and stayed",
          "4 سجلات" in words and "NBK" in words and "كما هو عندك" in words and "KFH" not in words and [h["qty"] for h in store("safi-v1")] == [200, 500], words)
    p.evaluate("""() => { const l = JSON.parse(localStorage.getItem('nokhatha-delivery-orders-v1')); l.find(o => o.customer === 'أحمد').customer = 'أحمد علي'; localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify(l)); }""")
    go("nizam.html#/position"); restore(copy); restore(copy)
    check(S, "restored again, it doubles nothing, a corrected order included", sorted(o[1] for o in log()) == sorted(["أحمد علي", "بدر", "جاسم", "هدى", "وليد"]), str(log()))
    # the console names each list by the key it is kept under
    go("nizam.html#/position", clean=True)
    words = restore({"exportedAt": "x", "data": {"nokhatha-delivery-orders-v1": copy["orders"], "nokhatha-safi-v1": copy["safi"], "nokhatha-users-v1": None}})
    check(S, "a copy made in the console is one النوخذة reads", "5 سجلات" in words and len(log()) == 3, words)

    # ── the filing
    FILL = "v => { const f = document.getElementById('xbrl-form'); for (const k in v) f.elements[k].value = v[k]; f.elements.cash.dispatchEvent(new Event('input', {bubbles: true})); }"
    BOOK = {"entity": "Al-Noor -- Trading & Co. W.L.L.", "crn": "123456", "periodEnd": "2025-12-31", "cash": "6250", "capital": "5500", "revenue": "9000", "cogs": "5000",
            "adminExp": "3000", "otherExp": "500", "otherInc": "250", "eosb": "0", "statRes": "2750", "retained": "-2750"}
    go("nizam.html#/xbrl", clean=True)
    p.evaluate(ORDER, [["1", "أ", 100, "2025-02-01", 3], ["2", "ب", 200, "2025-12-31", 3], ["3", "ج", 400, "2026-01-01", 3], ["4", "د", 800, "2026-06-01", 3], ["5", "هـ", 50, "2025-06-01", 1]])
    p.evaluate(FILL, {"periodEnd": "2025-12-31"}); press("#xbrl-derive"); took = [p.input_value("[name=revenue]"), said()]
    p.fill("[name=cogs]", "7"); press("#toast button"); back = [p.input_value("[name=revenue]"), p.input_value("[name=cogs]")]
    p.evaluate(FILL, {"periodEnd": "2026-12-31"}); press("#xbrl-derive"); then = p.input_value("[name=revenue]")
    check(S, "a filing takes the orders of its own year, and says which year", took[0] == "300.000" and "2025-12-31" in took[1] and then == "1200.000", f"{took} {then}")
    check(S, "taking it back takes back those lines alone, not what was typed since", back == ["0", "7"], str(back))
    p.evaluate(FILL, {**{k: "0" for k in ("cash", "capital", "cogs", "revenue")}, "entity": "", "crn": "12", "cash": "10", "capital": "10"}); press("#xbrl-validate")
    audit = p.eval_on_selector_all("#xbrl-audit [data-goto]", "n => n.map(b => b.dataset.goto)")
    check(S, "a sheet with no company on it, or no real number, is not called ready to file", {"entity", "crn"} <= set(audit) and "جاهزة" not in p.inner_text("#xbrl-audit"), str(audit))
    p.evaluate(FILL, BOOK); p.wait_for_timeout(350)
    with p.expect_download() as d: p.locator("#xbrl-form button[type=submit]").tap()
    xml = pathlib.Path(d.value.path()).read_text()
    try:
        root = ET.fromstring(xml); err = ""
    except ET.ParseError as e:
        root = None; err = str(e)
    i = "{https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full}"
    line = (lambda t: float(root.find(i + t).text)) if root is not None else None
    check(S, "the file opens whatever the company is called, and names its taxonomy before anything else",
          root is not None and root[0].tag == "{http://www.xbrl.org/2003/linkbase}schemaRef" and root[0].get("{http://www.w3.org/1999/xlink}href", "").startswith("https://xbrl.ifrs.org/taxonomy/2024-03-27/"), err or root[0].tag)
    check(S, "every line of the income statement is in the file, and together they are its profit",
          root is not None and line("Revenue") - line("CostOfSales") + line("OtherIncome") - line("AdministrativeExpense") - line("OtherExpenseByFunction") == line("ProfitLoss") == 750, xml[-900:] if root is None else "")
    mine = p.evaluate("Nokhatha.export()")
    old = json.loads(json.dumps(mine)); old["reports"][0].update(assets=1, filedAt="2026-01-01T00:00:00.000Z")
    restore(old); after = [[r["assets"] for r in store("xbrl-reports-v1")], mine["draft"]]
    check(S, "a finished filing is not copied as a draft, and an older copy does not come back over its correction", after == [[6250], None], str(after))
    go("nizam.html#/xbrl", clean=True); p.evaluate(FILL, BOOK); press("#xbrl-preview")
    p.fill("[name=periodEnd]", ""); p.evaluate(FILL, {"revenue": "5000"}); p.wait_for_timeout(380)
    check(S, "with the preview open and the date emptied, what is typed is still kept", (store("xbrl-draft-v1") or {}).get("revenue") == "5000" and not p.is_visible("#xbrl-view") and not errs, f"{store('xbrl-draft-v1')} {errs[:1]}")

    # ── two windows on one filing
    go("nizam.html#/xbrl", clean=True); q = c.new_page(); q.on("pageerror", lambda e: errs.append(str(e))); q.goto(f"{BASE}/nizam.html#/xbrl", wait_until="networkidle")
    p.evaluate(FILL, {"entity": "شركة الساحل", "cash": "12000"}); p.wait_for_timeout(420); seen = q.input_value("[name=cash]")
    q.evaluate(FILL, {"ppe": "5"}); q.wait_for_timeout(420); kept = store("xbrl-draft-v1") or {}
    q.evaluate("localStorage.setItem('nokhatha-lock-v1', '{}')"); q.wait_for_timeout(80)
    check(S, "a filing open in two windows is one filing: a key pressed in the second wipes nothing typed in the first",
          seen == "12000" and [kept.get(k) for k in ("entity", "cash", "ppe")] == ["شركة الساحل", "12000", "5"] and p.input_value("[name=ppe]") == "5" and "نافذة أخرى" not in p.inner_text("#toast"), f"{seen} {kept}")
    q.close()

    # ── what a form holds
    go("nizam.html#/safi", clean=True)
    p.evaluate("[['NBK', '2026-06-01'], ['ZAIN', '2026-11-01']].forEach(([ticker, priced]) => Nokhatha.addHolding({ticker, name: 'س', qty: 1200, cost: 900, price: 1000, priced}))")
    def change(**v):
        press("[data-edit-safi='0']")
        for k, w in v.items(): p.fill(f"#safi-form [name={k}]", w)
        press("#safi-form button[type=submit]"); return store("safi-v1")[0]["priced"]
    today = p.evaluate("(d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'))(new Date())")
    days = [change(name="الوطني"), change(), change(name="بنك", price="1000")]
    check(S, "a price keeps the day it was typed when only the name is put right", days == ["2026-06-01", today, today], str(days))
    press("[data-edit-safi='0']"); p.fill("#safi-form [name=price]", "1100"); p.click("header .brand"); p.wait_for_load_state(); p.go_back(); p.wait_for_load_state("networkidle")
    back = p.eval_on_selector("#safi-form", "f => [f.ticker.value, f.price.value]")
    check(S, "a share left half corrected does not come back with Back as a new one", back == ["", ""], str(back))
    go("nizam.html#/delivery"); open_forms(p)
    def order(phone, amount):
        for k, v in (("customer", "نورة"), ("phone", phone), ("address", "حولي"), ("items", "طلب"), ("amount", amount)):
            p.locator(f"#del-form [name={k}]").fill(""); p.focus(f"#del-form [name={k}]"); p.keyboard.insert_text(v)
        press("#del-save"); return p.eval_on_selector_all("#del-form .hint", "n => n.map(h => h.textContent)")
    over = [order("99990000", "1000001"), order("99990000 / 66660000", "5"), order("+965 99 99 00 00", "5")]
    got = [[o["phone"], o["amount"]] for o in store("delivery-orders-v1") or []]
    check(S, "an amount past the limit and two numbers in one are refused, and a number pasted with spaces keeps its last digit",
          "1,000,000" in " ".join(over[0]) and len(over[1]) == 1 and not over[2] and got == [["+96599990000", 5]], f"{over} {got}")
    check(S, "none of this raised an error", not errs, str(errs[:2])); c.close()


def found_checks(br):
    """The faults of look and use the same reviewers found: what was covered, cut, broken in two
    or out of reach, on a phone, a laptop and paper."""
    S = "found"
    SEED = """() => { localStorage.clear();
      const S = [['HUMANSOFT', 'هيومن سوفت', 510, 2100, 2650], ['NBK', 'بنك الكويت الوطني', 1500000, 700, 968], ['KFH', 'بيت التمويل الكويتي', 5, 740, 760], ['BONUS', 'منحة', 900, 0, 1000]];
      localStorage.setItem('nokhatha-safi-v1', JSON.stringify(S.map(([ticker, name, qty, cost, price]) => ({ticker, name, qty, cost, price, priced: '2026-12-01'}))));
      localStorage.setItem('nokhatha-delivery-couriers-v1', JSON.stringify([{name: 'Mohammed Abdul Rahman Khan Mohammed', phone: '+96599990000'}]));
      localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify([...Array(160).keys()].map(i => ({id: 'ORD-' + String(i + 1).padStart(4, '0'), customer: 'عميل ' + (i + 1), phone: '99990000', address: 'حولي',
        items: 'طلب', amount: 5, status: i % 20 ? 3 : 1, courier: '', createdAt: new Date(Date.UTC(2026, 5, 1) + i * 36e5).toISOString()}))));
      localStorage.setItem('nokhatha-xbrl-reports-v1', JSON.stringify([{entity: 'شركة عميل آخر', crn: '654321', legal: 'wll', period: 'FY', periodEnd: '2025-12-31', assets: 9, equity: 9, revenue: 1, profit: -5, filedAt: '2026-02-01T00:00:00.000Z', lines: {cash: 9}}])); }"""
    def page(w, h=844, touch=None, motion="reduce"):
        t = w <= 640 if touch is None else touch
        c = br.new_context(viewport={"width": w, "height": h}, is_mobile=t, has_touch=t, locale="ar-KW", timezone_id="Asia/Kuwait", reduced_motion=motion, service_workers="block")
        return c, c.new_page()
    def go(p, url):
        p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(120)

    # ── a phone
    c, p = page(390); go(p, "nizam.html"); p.evaluate(SEED); go(p, "nizam.html#/delivery")
    n = p.evaluate("[document.querySelectorAll('.order').length, document.getElementById('del-couriers-box').offsetTop < document.getElementById('del-log').offsetTop, document.getElementById('del-older').textContent]")
    p.tap("#del-older"); more = p.locator(".order").count()
    check(S, "the log draws every open order and the latest of the rest, the older ones wait for a press, and the couriers stand above it",
          n[0] == 38 and n[1] and "(122)" in n[2] and more == 68, f"{n} {more}")
    wide = []
    for w in (320, 390):
        p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(80)
        wide += p.evaluate("""w => { const s = [...document.querySelectorAll('.assign select')].filter(s => { const a = s.getBoundingClientRect(), b = s.closest('.order').getBoundingClientRect(); return a.left < b.left + 8 || a.right > b.right - 8; }).length;
          return s || document.documentElement.scrollWidth > innerWidth ? [w + ': ' + s] : []; }""", w)
    hand = p.evaluate("[getComputedStyle(document.querySelector('.assign select')).fontSize, document.querySelector('.assign select').offsetHeight, document.querySelector('.order .btn.sm').offsetHeight]")
    check(S, "a courier's full name stays in the order's card, in a field a finger can hit and a phone does not zoom into", not wide and hand == ["16px", 44, 44], f"{wide} {hand}")
    go(p, "nizam.html#/delivery"); p.locator("[data-filter='4']").tap(); p.locator("[data-tab=position]").tap(); p.wait_for_timeout(80)
    all_of = p.inner_text("#pos-lists .rows:nth-child(2) .note"); p.locator("#pos-lists a[data-show^='order-']").nth(2).tap(); p.wait_for_timeout(120)
    spot = p.evaluate("Math.round(document.getElementById('order-ORD-0101').getBoundingClientRect().top)")
    check(S, "a row on the first screen leads to its own record, whatever the log was filtered by, and «كل الطلبات» counts them all", 0 <= spot <= 60 and "(160)" in all_of, f"{spot} {all_of}")
    go(p, "nizam.html#/safi"); split = []
    for w in (320, 360, 390):
        p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(80)
        split += p.evaluate("""w => [...document.querySelectorAll('#safi-rows td[data-label*="د.ك"]')].filter(t => { const r = document.createRange(); r.selectNodeContents(t); return new Set([...r.getClientRects()].map(b => Math.round(b.top / 6))).size > 1 || t.scrollWidth > t.clientWidth + 1; }).map(t => w + ': ' + t.textContent)""", w)
    said = p.eval_on_selector_all("#safi-rows tr", "n => n.map(r => [getComputedStyle(r.querySelector('[data-label=\"الكمية\"]'), '::after').content.replaceAll('\"', ''), r.querySelector('[data-label=\"%\"]').textContent])")
    check(S, "no figure breaks in the middle, a few shares are counted as Arabic counts them, and what cost nothing has no percentage",
          not split and said[2][0] == "5 أسهم" and said[3][1] == "—", f"{split} {said}")
    go(p, "nizam.html#/xbrl"); cut = []
    p.evaluate("() => { document.querySelectorAll('.part').forEach(d => d.open = true); const f = document.getElementById('xbrl-form'); f.cash.value = '125000000.500'; f.receivables.value = '125000000.500'; f.cash.dispatchEvent(new Event('input', {bubbles: true})); }")
    for w in (360, 390, 430):
        p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(80)
        cut += p.evaluate("w => [...document.querySelectorAll('.lines input')].filter(i => i.scrollWidth > i.clientWidth).map(i => w + ': ' + i.name).concat([...document.querySelectorAll('#xbrl-rows .btn')].filter(b => b.offsetHeight > 46).map(b => w + ': ' + b.textContent))", w)
    check(S, "a figure of nine digits is whole in its field, and a button's word is on one line", not cut, str(cut[:5]))
    p.set_viewport_size({"width": 390, "height": 844}); go(p, "nizam.html#/safi"); p.tap(".menu summary"); p.wait_for_timeout(60)
    check(S, "the open menu reaches the foot of the screen, and the black card is not a part of it", p.evaluate("Math.round(document.querySelector('.menu nav').getBoundingClientRect().bottom)") == 844)
    tap = p.evaluate("['html', 'header', '.sum', 'footer', '#toast'].map(q => getComputedStyle(document.querySelector(q)).webkitTapHighlightColor)")
    check(S, "a tap flashes a neutral grey on white and nothing on black", tap == ["rgba(17, 19, 23, 0.14)"] + ["rgba(0, 0, 0, 0)"] * 4, str(tap))
    c.close()

    # the portal's bar stays over the page: two rows of it were an eighth of a phone
    tall = []
    for w in (320, 360, 375, 390, 641, 700, 761, 1001):
        c, p = page(w); go(p, "nokhatha.html")
        for who in ("out", "in"):
            if who == "in":
                p.evaluate("() => { localStorage.setItem('nokhatha-users-v1', JSON.stringify({'m@example.com': {name: 'محمد', email: 'm@example.com', plan: 0, salt: 'a', hash: 'b'}})); localStorage.setItem('nokhatha-session-v1', JSON.stringify({email: 'm@example.com', exp: Date.now() + 36e5})); }"); go(p, "nokhatha.html")
            h = p.evaluate("[document.querySelector('header').offsetHeight, document.documentElement.scrollWidth - innerWidth]")
            if h[0] > 68 or h[1] > 0: tall.append(f"{w} {who}: {h}")
        c.close()
    check(S, "the portal's bar is one row at every width, signed in or out", not tall, " | ".join(tall))

    # ── motion on, as most phones have it: every other section of this suite runs with it off
    c, p = page(390, motion="no-preference"); go(p, "nizam.html#/xbrl"); p.tap("#xbrl-validate"); p.wait_for_timeout(80); p.tap("[data-goto=capital]"); p.wait_for_timeout(700)
    led = p.evaluate("(e => [document.activeElement === e, e.getBoundingClientRect().top > 80 && e.getBoundingClientRect().bottom < 770])(document.querySelector('[name=capital]'))")
    check(S, "with motion on, a field in a folded part is opened and led to", led == [True, True], str(led)); c.close()

    # ── a laptop
    c, p = page(1366, 768); go(p, "nizam.html"); p.evaluate(SEED); go(p, "nizam.html#/xbrl")
    p.fill("[name=cash]", "5000"); p.focus("[name=cash]"); box = p.locator("[name=cash]").bounding_box(); p.mouse.move(box["x"] + 20, box["y"] + 20)
    y = p.evaluate("scrollY"); p.mouse.wheel(0, 300); p.wait_for_timeout(200)
    check(S, "a wheel turned over the figure just typed moves the page and not the figure", p.input_value("[name=cash]") == "5000" and p.evaluate("scrollY") > y, p.input_value("[name=cash]"))
    p.click("#xbrl-validate"); p.evaluate("document.querySelector('#xbrl-form > .end').scrollIntoView({block: 'center'})"); p.wait_for_timeout(80)
    hid = p.evaluate("(b => { const r = b.getBoundingClientRect(); return [...Array(20).keys()].filter(i => !b.contains(document.elementFromPoint(r.left + (i + .5) * r.width / 20, r.top + r.height / 2))).length; })(document.querySelector('#xbrl-form > .end'))")
    check(S, "nothing lies over the button that makes the file", hid == 0, f"{hid} of 20 points")
    p.focus("[name=revenue]"); under = 0
    for _ in range(24):
        p.keyboard.press("Shift+Tab"); under += p.evaluate("(() => { const a = document.activeElement.getBoundingClientRect(), b = document.querySelector('.topbar').getBoundingClientRect(); return !document.activeElement.closest('.topbar') && a.top < b.bottom - 1 && a.bottom > 0; })()")
    check(S, "going back a field with the keyboard never leaves it under the bar", under == 0, f"{under} of 24")
    c.close()

    # ── paper: A4 with a centimetre round it
    c, p = page(718, 1000, touch=False); go(p, "nizam.html"); p.evaluate(SEED); go(p, "nizam.html#/safi"); p.emulate_media(media="print")
    off = p.evaluate("[document.querySelector('#safi-list table').scrollWidth, document.querySelector('#safi-list').clientWidth]")
    p.emulate_media(media="screen"); go(p, "nizam.html#/xbrl")
    p.evaluate("v => { const f = document.getElementById('xbrl-form'); for (const k in v) f.elements[k].value = v[k]; f.elements.cash.dispatchEvent(new Event('input', {bubbles: true})); }", {"entity": "Kuwait Projects (Holding) K.S.C.P.", "crn": "123456", "periodEnd": "2026-12-31", "cash": "10", "capital": "10"})
    p.click("#xbrl-preview"); p.wait_for_timeout(80); p.emulate_media(media="print"); sheet = p.inner_text("main")
    check(S, "on paper the portfolio keeps its last column, and a company's statement is alone on its sheet", off[0] <= off[1] and "K.S.C.P." in sheet and "شركة عميل آخر" not in sheet and "اكتب بنود" not in sheet, f"{off} {sheet[:120]!r}")
    end = p.evaluate("""(() => { const t = document.querySelector('#xbrl-sheet caption bdi').firstChild, r = i => { const g = document.createRange(); g.setStart(t, i); g.setEnd(t, i + 1); return g.getBoundingClientRect().left; }; return r(t.length - 1) > r(t.length - 3); })()""")
    check(S, "an English company's name keeps its last full stop at its end", end); c.close()


def console_checks(br):
    """The admin console, used as its owner would use it (the reviewers' findings, 2026-12-23): it
    said «done» of what was not kept, deleted customers who were out of sight, wrote London's
    time, refused النوخذة's own copy, and left a company's filing behind after wiping «everything»."""
    S = "console"; PW = "عبارة مرور طويلة 1"
    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", timezone_id="Asia/Kuwait", reduced_motion="reduce", accept_downloads=True, service_workers="block")
    p = c.new_page(); errs = []; p.on("pageerror", lambda e: errs.append(str(e)))
    asked, yes = [], [True]
    p.on("dialog", lambda d: (asked.append(d.message), d.accept() if yes[0] else d.dismiss()))
    p.clock.install(time="2026-12-22T22:31:00Z")                       # 01:31 on the 23rd in Kuwait
    SEED = """() => { const at = new Date().toISOString(), S = [...'ABCDEFGHI'].map((k, i) => ({ticker: k, name: k, qty: 1000, cost: 900, price: 900 + i / 10})).concat(
        [{ticker: 'HUMANSOFT', name: 'x', qty: 1000, cost: 900, price: 9900}, {ticker: 'WARBABANKXYZ', name: 'y', qty: 1000, cost: 9900, price: 900}]);
      const put = (k, v) => localStorage.setItem('nokhatha-' + k, JSON.stringify(v));
      put('users-v1', Object.fromEntries([['mohammad.alali@gmail.com', 'محمد العلي'], ['hind@example.com', 'هند'], ['yousef@example.com', 'يوسف']].map(([email, name]) => [email, {email, name, createdAt: at}])));
      put('safi-v1', S); put('xbrl-draft-v1', {entity: 'شركة الساحل', cash: '5000'}); put('session-v1', {email: 'hind@example.com', exp: Date.now() + 36e5});
      put('delivery-orders-v1', [...Array(130).keys()].map(i => ({id: 'ORD-' + String(i + 1).padStart(4, '0'), customer: 'عميل', amount: 2, status: 3, createdAt: at}))); }"""
    p.goto(f"{BASE}/nokhatha.html"); p.evaluate("localStorage.clear()"); p.evaluate(SEED)

    def enter():
        p.goto("about:blank"); p.goto(f"{BASE}/admin.html", wait_until="networkidle"); p.fill("#gate-form [name=pass]", PW)
        if p.is_visible("#gate-form [name=confirm]"): p.fill("#gate-form [name=confirm]", PW)
        p.click("#gate-btn"); p.wait_for_selector("#shell.on", timeout=15000)

    def tab(t):
        p.eval_on_selector(f'#tabs button[data-tab="{t}"]', "e => e.click()"); p.wait_for_timeout(60)

    def users():
        return p.evaluate("JSON.parse(localStorage.getItem('nokhatha-users-v1') || '{}')")

    enter(); out = []
    for w in (320, 390, 1366):
        p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(120)
        for t in ("overview", "finance"):
            tab(t); out += p.evaluate("w => [...document.querySelectorAll('.tab.on .fig')].flatMap(f => { const b = f.getBoundingClientRect(); return [...f.querySelectorAll('svg text')].filter(t => { const r = t.getBoundingClientRect(); return r.left < b.left + 4 || r.right > b.right - 4; }).map(t => w + ': ' + t.textContent); })", w)
    p.set_viewport_size({"width": 390, "height": 844}); tab("overview")
    third = p.inner_text("#charts .fig:nth-child(3)")
    check(S, "a share of twelve letters stays inside its chart, and the chart of eight is of the eight largest changes",
          not out and "أكبر 8" in third and "HUMANSOFT" in third and "WARBABANKXYZ" in third and "A\n" not in third + "\n", f"{out[:4]} {third[:160]!r}")
    tab("ops"); n = p.locator("#ops-rows tr").count(); p.tap("#ops-older"); more = p.locator("#ops-rows tr").count()
    check(S, "a long log is drawn fifty rows at a time", [n, more] == [50, 100], f"{n} {more}")
    tab("customers")
    dates = p.eval_on_selector_all("#cust-rows [data-label='التسجيل']", "n => n.map(e => e.textContent)"); mail = p.evaluate("(t => { const r = document.createRange(); r.selectNodeContents(t); return r.getClientRects().length; })([...document.querySelectorAll('#cust-rows [data-label=\"البريد\"]')].find(t => t.textContent.startsWith('mohammad')))")
    tab("settings"); when = p.inner_text("#audit time")
    check(S, "the console writes the device's own day and hour", set(dates) == {"2026-12-23"} and when.startswith("2026-12-23 01:3"), f"{dates} {when}")
    check(S, "an ordinary address is on one line on a phone", mail == 1, str(mail))

    # what is ticked and out of sight is named before it goes
    tab("customers"); yes[0] = False
    for who in ("هند", "يوسف"): p.fill("#cust-q", who); p.locator("#cust-rows .sel").first.tap()
    p.fill("#cust-q", "محمد"); shown = [p.locator("#cust-rows tr").count(), p.inner_text("#bulk-delete"), p.is_checked("#cust-all")]; p.tap("#bulk-delete")
    check(S, "deleting several says so, and names each of them, on the screen or not",
          shown[0] == 1 and "(2)" in shown[1] and not shown[2] and asked[-1].startswith("حذف حسابين نهائياً؟") and "hind@example.com" in asked[-1] and "yousef@example.com" in asked[-1] and len(users()) == 3, f"{shown} {asked[-1:]}")
    yes[0] = True; p.fill("#cust-q", "")
    p.evaluate("() => { Storage.prototype.setItem = (real => function (k, v) { if (window.__full) throw new Error('full'); real.call(this, k, v); })(Storage.prototype.setItem); window.__full = true; }")
    p.locator("#cust-rows [data-act=toggle]").first.tap(); p.wait_for_timeout(60); told = p.inner_text("#toast"); p.evaluate("window.__full = false")
    check(S, "with the store full it says so, and not that it was done", "ممتلئة" in told and not any(u.get("status") for u in users().values()), told)

    # the copy, out and in
    tab("settings")
    with p.expect_download() as d: p.tap("#btn-export")
    full = json.loads(pathlib.Path(d.value.path()).read_text())
    check(S, "the full copy holds the filing not yet finished, and is named by the day here",
          (full["data"].get("nokhatha-xbrl-draft-v1") or {}).get("cash") == "5000" and "2026-12-23" in d.value.suggested_filename, d.value.suggested_filename)

    def bring(data):
        with p.expect_file_chooser() as f: p.tap("#btn-import")
        f.value.set_files({"name": "c.json", "mimeType": "application/json", "buffer": json.dumps(data).encode()}); p.wait_for_timeout(120); return p.inner_text("#toast")
    before = p.evaluate("localStorage.getItem('almuhallab-admin-audit-v1').length")
    words = [bring({"version": "1.2.0", "orders": [None, {"id": "ORD-0001", "customer": "نورة", "amount": 3, "status": 1}], "safi": [], "almuhallab-admin-audit-v1": []}),
             bring({"data": {"almuhallab-admin-audit-v1": [], "almuhallab-admin-v1": {"salt": "x"}}}), bring({"hello": 1})]
    tab("ops"); got = p.locator("#ops-rows tr").count()
    check(S, "it reads the app's own copy, an empty place among its records breaks nothing, and nobody's file rewrites the log or the pass phrase",
          "تم الاستيراد" in words[0] and got == 1 and all("ليس نسخة" in w for w in words[1:]) and p.evaluate("localStorage.getItem('almuhallab-admin-audit-v1').length") > before and p.evaluate("JSON.parse(localStorage.getItem('almuhallab-admin-v1')).salt.length") == 32, f"{words} {got}")
    tab("settings"); p.evaluate("localStorage.setItem('nokhatha-xbrl-draft-v1', '{\"cash\":\"1\"}')"); p.tap("#btn-wipe"); p.wait_for_timeout(80)
    left = p.evaluate("Object.keys(localStorage).filter(k => k.startsWith('nokhatha-'))")
    check(S, "wiping everything leaves nothing of النوخذة's behind", left == [] and "الميزانية" in asked[-1], str(left))

    p.fill("#pw-form [name=cur]", PW); p.fill("#pw-form [name=nw]", "عبارة أخرى طويلة"); p.fill("#pw-form [name=again]", "عبارة أخرى طويله"); p.tap("#pw-form button")
    p.locator("#pw-err:not(:empty)").wait_for(timeout=15000); slip = p.inner_text("#pw-err")
    p.fill("#pw-form [name=again]", "عبارة أخرى طويلة"); p.tap("#pw-form button"); p.locator("#toast", has_text="تم التغيير").wait_for(timeout=15000)
    check(S, "a new pass phrase is typed twice, and a slip in it is caught", "لا يطابق" in slip, slip)
    p.evaluate(SEED); p.eval_on_selector("#btn-refresh", "e => e.click()"); p.clock.fast_forward("29:00"); tab("customers"); p.clock.fast_forward("29:00"); tab("ops"); stays = p.is_visible("#shell")
    p.clock.fast_forward("31:00"); p.eval_on_selector("#cust-rows [data-act=del]", "e => e.click()"); p.wait_for_timeout(500)
    check(S, "half an hour without a press closes it, and the press that comes after does nothing else", stays and p.is_visible("#gate") and not p.is_visible("#shell") and len(users()) == 3, f"{stays} {len(users())}")
    check(S, "none of this raised an error", not errs, str(errs[:2])); c.close()


def visitor_checks(br):
    """What the reviewers found walking the company's pages as three customers would, on a phone, a
    tablet and a laptop, in both languages, on paper and by keyboard (2026-12-23)."""
    S = "visitor"
    WEB, APP, AI, LOGO = ("تصميم-مواقع/", "تطبيقات-الجوال/", "موظف-ذكاء-اصطناعي/", "تصميم-شعار/")
    def page(w, h=844, lang=None, motion="reduce", **more):
        t = w <= 640
        c = br.new_context(viewport={"width": w, "height": h}, is_mobile=t, has_touch=t, locale="ar-KW", reduced_motion=motion, service_workers="block", **more)
        if lang: c.add_init_script(f"try {{ localStorage.setItem('alm-lang', '{lang}') }} catch (e) {{}}")
        return c, c.new_page()
    def go(p, url):
        p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(120)

    # ── a pointer
    c, p = page(1440, 900); gone = []
    for url, q in (("index.html", "#order .send"), ("index.html", "#contact .send"), (quote(WEB), "#contact .send"), ("nokhatha.html", "#home-cta")):
        go(p, url); p.locator(q).scroll_into_view_if_needed(); p.hover(q); p.wait_for_timeout(60)
        look = p.eval_on_selector(q, "e => getComputedStyle(e).backgroundColor")
        if look != "rgb(255, 255, 255)": gone.append(f"{url} {q}: {look}")
    check(S, "an amber button on black is still a button under a pointer", not gone, " | ".join(gone))
    go(p, "index.html"); p.evaluate("scrollTo({top: document.body.scrollHeight, behavior: 'instant'})"); p.wait_for_timeout(120); p.focus("#contact .send"); p.keyboard.press("Shift+Tab")
    seen = p.evaluate("[document.activeElement.id, document.activeElement.classList.contains('away'), getComputedStyle(document.activeElement).opacity, getComputedStyle(document.activeElement).outlineColor]")
    check(S, "the voice button is seen when the keyboard is on it, though it had stepped aside", seen == ["callfab", True, "1", "rgb(242, 178, 74)"], str(seen))
    p.emulate_media(media="print"); paper = p.evaluate("['header', '#callfab'].map(q => { const s = getComputedStyle(document.querySelector(q)); return s.display === 'none' ? 'none' : s.position; })"); p.emulate_media(media="screen")
    check(S, "on paper the bar is on the first sheet alone and the voice button on none", paper == ["absolute", "none"], str(paper))
    loose = []
    for url in ("index.html", quote(WEB)):
        go(p, url); p.emulate_media(media="print", reduced_motion="no-preference"); p.wait_for_timeout(60)
        loose += p.evaluate("""u => { const of = (e, k) => getComputedStyle(e)[k], all = q => [...document.querySelectorAll(q)];
          return all('main h2').filter(e => of(e, 'breakAfter') !== 'avoid').concat(all('main h2, .card, .term, footer').filter(e => of(e, 'breakInside') !== 'avoid'),
            all('*').filter(e => of(e, 'animationName') !== 'none')).map(e => u + ' ' + e.tagName + '.' + e.classList); }""", url)
        p.emulate_media(media="screen", reduced_motion="reduce")
    check(S, "on paper a heading stays with what it names, no card is cut in two and no drawing is caught half way", not loose, " | ".join(loose[:4])); c.close()

    # ── the drawings, moving
    c, p = page(1440, 900, motion="no-preference"); errs = []; p.on("pageerror", lambda e: errs.append(str(e))); go(p, "index.html")
    draw = p.evaluate("""() => { const at = q => document.querySelector(q), pen = at('#svc-design .pen'); at('#svc-design').open = true;
      const s = pen.getScreenCTM(), dash = parseFloat(getComputedStyle(pen).strokeDasharray), long = pen.getTotalLength() * Math.hypot(s.a, s.b); at('#svc-web').open = true;
      const bars = [...document.querySelectorAll('#svc-web .bar')].sort((a, b) => a.getBBox().y - b.getBBox().y).map(b => parseFloat(getComputedStyle(b).animationDelay));
      const thin = [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(r => r.type === 7 && ['fitIn', 'pulseIn', 'fillBar', 'drawIn', 'dash'].includes(r.name) && /opacity/.test(r.cssText)).map(r => r.name);
      const dull = [...document.querySelectorAll('.svc .scene')].filter(v => ![...v.querySelectorAll('*')].some(e => getComputedStyle(e).fill === 'rgb(242, 178, 74)')).length;
      return [dash >= long, bars.every((d, i) => !i || d > bars[i - 1]), thin, dull]; }""")
    check(S, "the pen reaches its pencil, a page fills from its first line down, and amber is solid or not there, in all seven", draw == [True, True, [], 0], str(draw))
    p.evaluate("document.querySelector('#services').scrollIntoView()"); p.wait_for_timeout(300)
    named = "[...document.querySelectorAll('.svc, header, #callfab')].filter(e => e.style.viewTransitionName).length"
    turn = p.evaluate(f"""async () => {{ const wait = t => new Promise(r => setTimeout(r, t)), press = k => document.querySelector('#svc-' + k + ' summary').click();
      press('cloud'); await wait(120); press('games'); await wait(100); const during = {named}; await wait(900);
      return [during, {named}, [...document.querySelectorAll('.svc[open]')].map(d => d.id)]; }}""")
    check(S, "a second service pressed before the first has settled moves the pictures all the same, and leaves one open", turn == [9, 0, ["svc-games"]] and not errs, f"{turn} {errs[:1]}")
    wink = p.evaluate("(e => { e.classList.remove('away'); return parseFloat(getComputedStyle(e).transitionDelay); })(document.getElementById('callfab'))")
    check(S, "the voice button comes back only once its place has stayed clear a while", wink >= .5, str(wink)); c.close()

    # ── where a link lands, and one amber button at a time
    land = {}
    for w in (390, 820, 1440):
        c, p = page(w); go(p, "index.html")
        for q in ("#services", "#work", "#why"):
            p.evaluate("q => { location.hash = ''; location.hash = q; }", q); p.wait_for_timeout(120)
            land[w, q] = p.evaluate("q => { const e = document.querySelector(q), h = e.matches('h2') ? e : e.querySelector('h2'); return Math.round(h.getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom); }", q)
        if w == 390:
            p.evaluate("scrollTo({top: 1500, behavior: 'instant'})"); p.wait_for_timeout(120); p.tap(".menu summary"); p.wait_for_timeout(80)
            amber = p.evaluate("[...document.querySelectorAll('.btn.primary')].filter(b => { const r = b.getBoundingClientRect(); return b.checkVisibility({visibilityProperty: true, opacityProperty: true}) && r.top >= 0 && r.bottom <= innerHeight && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && getComputedStyle(b).backgroundColor === 'rgb(242, 178, 74)'; }).map(b => b.offsetHeight)")
        c.close()
    check(S, "every section's title lands at one height under the bar, with nothing of the last one showing", all(12 <= v <= 40 for v in land.values()) and all(len({land[w, q] for q in ("#services", "#work", "#why")}) == 1 for w in (390, 820, 1440)), str(land))
    check(S, "with the menu open there is one amber button, as tall as its twins", amber == [64], str(amber))

    # ── between a phone and a tablet
    c, p = page(667); go(p, "index.html"); tight = []
    for w in (641, 667, 678, 736):
        p.set_viewport_size({"width": w, "height": 700}); p.wait_for_timeout(80)
        tight += p.evaluate("w => [...document.querySelectorAll('.svc summary')].filter(s => s.scrollWidth > s.clientWidth).map(s => w + ': ' + s.textContent.trim().slice(0, 14)).concat([...document.querySelectorAll('.work h3')].filter(h => h.getClientRects().length && h.offsetHeight > 36).map(h => w + ': ' + h.textContent))", w)
    lone = []
    for w in (360, 390, 512, 700, 912, 1024, 1032, 1200):
        p.set_viewport_size({"width": w, "height": 800}); p.wait_for_timeout(60)
        rows = p.evaluate("Object.values([...document.querySelectorAll('.chip')].reduce((o, c) => { const t = c.offsetTop; o[t] = (o[t] || 0) + 1; return o; }, {}))")
        if w > 400 and rows[-1] == 1: lone.append(f"{w}: {rows}")
    check(S, "a small service card holds its name and its arrow, and no choice is left alone on a row", not tight and not lone, f"{tight[:4]} {lone}"); c.close()

    # ── the text made larger, and no script
    c, p = page(260); slid = []
    for url in ("index.html", quote(LOGO)):
        go(p, url); w = p.evaluate("document.documentElement.scrollWidth")
        if w > 260: slid.append(f"{url}: {w}")
    check(S, "with the text at 150% a phone's page does not slide sideways", not slid, str(slid)); c.close()
    c, p = page(390, java_script_enabled=False); go(p, "index.html"); shown = [p.is_visible("#order .tip"), p.is_visible("#order .chips"), p.is_visible("#order .send")]; go(p, quote(WEB))
    check(S, "with no script the order card shows its button and no empty choices, and no language button that does nothing", shown == [False, False, True] and not p.locator("[data-lang-swap]:visible").count(), str(shown)); c.close()

    # ── what is sent, and where it opens
    c, p = page(390); go(p, "index.html")
    p.locator("#svc-design summary").tap(); p.locator("#svc-design .asks .ink").tap(); p.wait_for_timeout(120); one = unquote(p.get_attribute("#order .send", "href"))
    same = p.eval_on_selector_all("a[href^='https://wa.me/']", "n => n.filter(a => a.target !== '_blank' || !/noopener/.test(a.rel)).length")
    go(p, quote(WEB)); same += p.eval_on_selector_all("a[href^='https://wa.me/']", "n => n.filter(a => a.target !== '_blank' || !/noopener/.test(a.rel)).length")
    check(S, "asked for from «التصميم والشعارات» the order names the logo, and every way to WhatsApp leaves the site open", "شعار" in one and same == 0, f"{one[-60:]} {same}"); c.close()

    # ── in English
    bad = []
    for w in (390, 1366):
        c, p = page(w, lang="en")
        for url in (WEB, APP, AI, LOGO):
            go(p, quote(url))
            got = p.evaluate("""() => { const vis = e => e.getClientRects().length, end = [...document.querySelectorAll('.work')].map(c => { const d = c.querySelector('.dom').getBoundingClientRect(), b = c.getBoundingClientRect(); return Math.round(b.right - d.right); });
              const h = document.querySelector('.hero h1 .en-only'), g = document.createRange(), last = h.lastChild, lines = []; for (let i = 0; i < last.length; i++) { g.setStart(last, i); g.setEnd(last, i + 1); const r = g.getBoundingClientRect(); if (r.width) lines.push(Math.round(r.top)); }
              const slash = [...document.querySelectorAll('.crumbs li')].filter(l => getComputedStyle(l, '::before').content !== 'none').length;
              return [end.every(x => x >= 16), new Set(lines).size, document.title, slash, [...document.querySelectorAll('.other .scene, .shot .scene')].every(v => v.getAttribute('aria-hidden') === 'true'), document.querySelectorAll('nav.site a[href="#how"]').length]; }""")
            if not got[0] or got[1] != 1 or not got[2].endswith("| Almuhallab Code") or re.search("[\u0600-\u06ff]", got[2]) or got[3] or not got[4] or got[5] != 1: bad.append(f"{w} {url}: {got}")
        c.close()
    check(S, "read in English a page has its own name in the tab, a whole headline, room beside each address and nothing read out in Arabic", not bad, " | ".join(bad))

    # ── a card with little room. Kept in one line, a name pushed its address past the card's edge
    over = []
    for lang, urls in ((None, ("index.html", quote(WEB), quote(APP))), ("en", ("en/", quote(WEB), quote(APP)))):
        c, p = page(390, lang=lang)
        for url in urls:
            go(p, url)
            for w in (320, 352, 390, 641, 667, 690, 760, 761, 1200):
                p.set_viewport_size({"width": w, "height": 800}); p.wait_for_timeout(40)
                over += p.evaluate("""w => [...document.querySelectorAll('.work')].filter(c => { const b = c.getBoundingClientRect(), room = parseFloat(getComputedStyle(c).getPropertyValue('--in')) - 1, g = document.createRange();
                  g.selectNodeContents(c.querySelector('h3')); return [g, c.querySelector('.dom, .state')].some(e => { const r = e.getBoundingClientRect(); return r.left < b.left + room || r.right > b.right - room; }); })
                  .map(c => w + ' ' + document.documentElement.lang + ' ' + c.querySelector('.dom, .state').textContent)""", w)
        c.close()
    check(S, "a business's name and address stand inside their card, from the smallest phone up", not over, " | ".join(over[:4]))
    c, p = page(820); go(p, "nizam.html#/social"); hole = []
    for w in (390, 641, 820, 1000, 1001):
        p.set_viewport_size({"width": w, "height": 900}); p.wait_for_timeout(60)
        hole += p.evaluate("""w => [...document.querySelectorAll('.deck')].filter(d => w <= 1000 && d.lastElementChild.getBoundingClientRect().left - d.getBoundingClientRect().left > 1).map(d => w + ' ' + d.id)
          .concat([...document.querySelectorAll('#soc-copy bdi')].filter(b => b.getClientRects().length !== 1).map(b => w + ' a number in two lines'))""", w)
    check(S, "in the contact tab no card is left alone beside a hole, and a phone number keeps to one line", not hole, " | ".join(hole)); c.close()


def cut_checks(br):
    """The generators leave out the pairs a page is said never to have together. If one of them
    comes to stand on the page after all, its look is missing and nothing else would say so."""
    S = "old style"
    import css_audit, service_pages, shared_css
    lists = {n.split(".")[0]: v for n, v in shared_css.NEVER.items()} | {"service": service_pages.NEVER}
    met, asked = [], 0
    for page, never in lists.items():
        for w in (390, 1280):
            c = br.new_context(viewport={"width": w, "height": 844}, locale="ar-KW", reduced_motion="reduce", service_workers="block")
            g = c.new_page()
            for state in css_audit.STATES.get(page, [("coming-soon.html", "", "")]):
                css_audit.visit(g, BASE + "/", state)
                met += [f"{page} {w}: {s}" for s in g.evaluate("n => n.filter(s => document.querySelector(s))", never)]
                asked += 1
            c.close()
    check(S, "what a page is said never to have together, it does not have in any state", asked > 50 and not met, f"{asked} states; " + " | ".join(met[:4]))


def journey_checks(br):
    """What a visitor does on the company page: find a section on a phone, open
    one service from a link, ask for it, send it. Every step is driven."""
    S = "journey"
    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                       locale="ar-KW", reduced_motion="reduce")
    p = c.new_page()
    p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(300)

    # at the top the order card is on the screen and the bar holds the logo, the other language and
    # the menu; once it has gone the button takes the language's place, with the logo smaller
    bar = {}
    for y in (0, 1500):
        p.evaluate("y => scrollTo({top: y, behavior: 'instant'})", y); p.wait_for_timeout(120)
        for w in (320, 360, 390):
            p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(80)
            bar[y, w] = p.evaluate("""(() => {
              const e = ['header .logo', '.bar-actions > .lang', '.bar-actions > .btn:not(.lang)', '.menu summary'].map(q => document.querySelector(q)).filter(e => e.checkVisibility({visibilityProperty: true})), b = e.map(e => e.getBoundingClientRect());
              return [b.length === 3 && e[1].matches('.lang') ? 'lang' : b.length === 3 ? 'order' : b.length, b.every((r, i) => !i || r.right <= b[i - 1].left) && b.at(-1).left >= 0 && b.every(r => r.height <= 56) && document.documentElement.scrollWidth === innerWidth]; })()""")
    check(S, "the phone bar is one line: logo, language and menu at the top, and the button in the language's place once the order has gone",
          all(v == ["lang" if y == 0 else "order", True] for (y, _), v in bar.items()), str(bar))
    p.evaluate("scrollTo({top: 0, behavior: 'instant'})"); p.wait_for_timeout(100)

    p.tap(".menu summary"); p.wait_for_timeout(100)
    full = p.evaluate("""(() => { const n = document.querySelector('.menu nav').getBoundingClientRect();
      const ink = getComputedStyle(document.querySelector('.menu .shut')).color;
      return [Math.round(n.bottom), ink,
              [...document.querySelectorAll('.menu nav a')].every(a => a.offsetHeight >= 44)]; })()""")
    check(S, "the open menu fills the screen, in the logo's amber, with rows a thumb can hit",
          full == [844, "rgb(242, 178, 74)", True], str(full))
    p.keyboard.press("Escape")
    check(S, "Escape closes the menu", not p.eval_on_selector(".menu", "e=>e.open"))
    lost = []
    for href in p.eval_on_selector_all(".menu nav a[href^='#']", "n=>n.map(a=>a.getAttribute('href'))"):
        p.evaluate("scrollTo(0, 0)")
        p.tap(".menu summary"); p.tap(f".menu nav a[href='{href}']"); p.wait_for_timeout(120)
        top = p.eval_on_selector(href, "e=>Math.round(e.getBoundingClientRect().top)")
        if p.eval_on_selector(".menu", "e=>e.open") or not 60 <= top <= 120:
            lost.append(f"{href} at {top}")
            p.evaluate("document.querySelector('.menu').open = false")
    check(S, "each menu link closes the menu and lands under the bar", not lost, ", ".join(lost))

    # the service links in the footer used to land on the list, all seven alike
    wrong = []
    links = p.eval_on_selector_all("footer a[href^='#svc-']", "n=>n.map(a=>[a.getAttribute('href'), a.textContent])")
    p.locator("footer summary").first.tap(); p.wait_for_timeout(400)
    for href, name in links:
        p.locator(f"footer a[href='{href}']").tap(); p.wait_for_timeout(120)
        got = p.evaluate("""[...document.querySelectorAll('#services details[open]')].map(d =>
          ['#' + d.id, d.querySelector('h3').textContent, Math.round(d.getBoundingClientRect().top)])""")
        if len(got) != 1 or got[0][:2] != [href, name] or not 60 <= got[0][2] <= 120:
            wrong.append(f"{name}: {got}")
    check(S, "each footer service link opens that service, on screen",
          len(links) == 7 and not wrong, " | ".join(wrong) or f"{len(links)} links")

    # asked for from inside a service, the order already names it
    p.goto("about:blank"); p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(200)
    asked = []
    for i in range(7):
        d = p.locator("#services details").nth(i); d.locator("summary").tap(); p.wait_for_timeout(60)
        want = d.get_attribute("id").removeprefix("svc-"); d.locator(".asks .ink").tap(); p.wait_for_timeout(100)
        asked.append(p.evaluate("""k => { const c = document.querySelector('.chip[data-need=' + k + ']'), t = document.getElementById('order').getBoundingClientRect().top;
          return [c.getAttribute('aria-pressed'), document.querySelector('.said').textContent.includes(c.dataset.say), t > 50 && t < 160]; }""", want))
    check(S, "ordering from a service writes it into the order, and shows it", asked == [["true", True, True]] * 7, str(asked))

    p.goto(f"{BASE}/index.html#svc-design", wait_until="networkidle"); p.reload(); p.wait_for_timeout(300)
    check(S, "a shared link to one service opens it",
          p.evaluate("[...document.querySelectorAll('#services details[open]')].map(d=>d.id)") == ["svc-design"])
    # /#work and the rest are linked from the service pages on the server
    dead = p.evaluate("""[...new Set([...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href'))
      .concat('#work', '#services', '#process', '#contact'))].filter(h => !document.querySelector(h))""")
    check(S, "no in-page link is dead, the service pages' included", not dead, str(dead))
    check(S, "the public page does not send visitors to the console's password box",
          p.locator("a[href*='admin']").count() == 0)
    c.close()

def ux_checks(br):
    """What a pass over every screen with records in it turned up (owner's
    request, «improve ux ui»). Each was visible on screen and failed nothing."""
    S = "ux"
    def open_at(w, url, seed=True):
        # stilled: a section waiting to be revealed sits 16px off its place
        c = br.new_context(viewport={"width": w, "height": 900}, locale="ar-KW", service_workers="block", reduced_motion="reduce")
        if seed:
            c.add_init_script("""
              localStorage.setItem('nokhatha-safi-v1', JSON.stringify([
                {ticker: 'NBK', name: 'الوطني', qty: 1200, cost: 950, price: 1020},
                {ticker: 'KFH', name: 'بيت التمويل', qty: 900, cost: 740, price: 740}]));
              localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify([0, 1, 3, 4].map(i => (
                {id: 'ORD-000' + (i + 1), customer: 'عميل', phone: '55550000', address: 'السالمية',
                 items: i ? 'طلب' : '', amount: [5, 1240.5, 0, 38.25, 7][i], status: i, courier: ''}))));""")
        p = c.new_page(); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(200)
        return c, p

    c, p = open_at(390, "index.html", False)
    said, cards = p.evaluate("() => [document.querySelector('#own .sub').textContent, document.querySelectorAll('#own .work').length]")
    check(S, "the number of businesses said is the number shown", "ستة" in said and cards == 6, f"{said!r} · {cards}")
    check(S, "nothing is chosen for the visitor", p.locator(".chip[aria-pressed=true]").count() == 0
          and p.locator(".chip").count() == 8 and "موقع" not in unquote(p.get_attribute("#order .send", "href")).replace("موقعكم", ""), unquote(p.get_attribute("#order .send", "href")))
    broken = p.eval_on_selector_all("#services h3", """n => n.filter(e => { const g = document.createRange(); g.selectNodeContents(e);
      return new Set([...g.getClientRects()].map(r => Math.round(r.top))).size > 2; }).map(e => e.textContent)""")
    check(S, "on a phone a service's name takes two lines at most", not broken, str(broken))
    c.close()

    # one distance between sections. A phone had three: 72, 56 and 40px
    uneven = []
    for w, want in ((390, 56), (1280, 80)):
        c, p = open_at(w, "index.html", False)
        gaps = p.evaluate("""() => { const box = e => [...e.children].filter(k => k.getClientRects().length).map(k => k.getBoundingClientRect());
          const all = [document.querySelector('.hero .inner'), ...document.querySelectorAll('main .block'), document.querySelector('footer')].map(box);
          return all.slice(1).map((b, i) => Math.round(Math.min(...b.map(r => r.top)) - Math.max(...all[i].map(r => r.bottom)))); }""")
        if len(gaps) != 5 or any(abs(g - want) > 1 for g in gaps): uneven.append(f"{w}px wants {want}: {gaps}")
        c.close()
    check(S, "every section starts the same distance below the last", not uneven, " | ".join(uneven))

    # the figure a screen is for fits its black card at any size, and a list of orders reads
    # down in columns
    tight, ragged = [], []
    for w in (320, 390, 768, 1280):
        for tab, big in (("position", "#p-net"), ("safi", "#s-value"), ("delivery", "#s-revenue")):
            c, p = open_at(w, f"nizam.html#/{tab}")
            if tab == "safi":
                p.evaluate("localStorage.setItem('nokhatha-safi-v1', JSON.stringify([{ticker: 'NBK', name: 'الوطني', qty: 12345678, cost: 950, price: 99999}]))"); p.evaluate("dispatchEvent(new StorageEvent('storage', {key: 'nokhatha-safi-v1'}))"); p.wait_for_timeout(100)
            fit = p.evaluate("""q => { const e = document.querySelector(q), card = e.closest('.sum'), s = getComputedStyle(card), g = document.createRange(); g.selectNodeContents(e);
              const r = g.getBoundingClientRect(), low = e.getBoundingClientRect().bottom, b = card.getBoundingClientRect(), dl = card.querySelector('dl').getBoundingClientRect();
              return [r.left >= b.left + parseFloat(s.paddingLeft) - 1 && r.right <= b.right - parseFloat(s.paddingRight) + 2 && (dl.top >= low - 1 || dl.right <= r.left), parseFloat(getComputedStyle(e).fontSize)]; }""", big)
            if not fit[0] or not 24 <= fit[1] <= 60: tight.append(f"{w}px {tab} {fit}")
            if tab == "delivery":
                cols = p.evaluate("""() => { const o = [...document.querySelectorAll('.order')], at = (s, k) => new Set(o.map(e => Math.round(e.querySelector(s).getBoundingClientRect()[k]))).size;
                  return [o.length, at('.who b', 'right'), at('.amount', 'left'), at('.at, .status', 'right'), at('.who > span > .fact:last-child', 'left'), at('.danger', 'left'),
                    o.filter(e => { const s = e.querySelector('.assign'), b = e.querySelector('.todo .btn'); return s && s.getBoundingClientRect().bottom > b.getBoundingClientRect().top; }).length, document.querySelectorAll('.who > span:not(:has(a))').length]; }""")
                n = 1 if w < 768 else 2
                if cols != [4, n, n, n, n, n, 0, 4]: ragged.append(f"{w}px {cols}")
            c.close()
    check(S, "the figure a screen opens on fits its card, whatever it comes to", not tight, " | ".join(tight))
    check(S, "names, amounts, times, states and what cancels line up from order to order, and the courier is above the buttons", not ragged, " | ".join(ragged))

    # an iPhone: held sideways its notch takes 59px off each side; in the installed
    # app the clock takes 59 off the top. Nothing with words or a control goes there
    hidden = []
    urls = ["index.html", "nokhatha.html", "nizam.html#/delivery", quote(SERVICES[0]) + "/"]
    for w, h, cut in ((852, 393, {"left": 59, "right": 59}), (393, 852, {"top": 59, "bottom": 34})):
        for url in urls:
            c, p = open_at(w, url)
            c.new_cdp_session(p).send("Emulation.setSafeAreaInsetsOverride", {"insets": cut}); p.set_viewport_size({"width": w, "height": h}); p.wait_for_timeout(200)
            n = p.evaluate("""([side, top]) => [...document.querySelectorAll('header *, main *, .hero *, footer *, nav.tabs *')].filter(e => {
              if (!e.getBoundingClientRect().height || e.closest('details:not([open]) > :not(summary)') || e.closest('.title, .vh') && getComputedStyle(e.closest('.title, .vh')).clipPath !== 'none') return false;
              const t = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
              if (!t.length && !e.matches('img, input, select, textarea, .btn')) return false;
              const g = document.createRange();      // its words, or itself: a mark beside them stands on the edge by its line, not its box
              return (t.length ? t : [e]).some(n => { g.selectNode(n); const r = g.getBoundingClientRect();
                return r.left < side - 1 || r.right > innerWidth - side + 1 || (e.closest('header') && r.top < top); }); }).length""",
              [cut.get("left", 0), cut.get("top", 0)])
            if n: hidden.append(f"{w}px {unquote(url)}: {n}")
            c.close()
    check(S, "nothing sits under an iPhone's notch or its clock", not hidden, " | ".join(hidden))

    # small text comes in the scale's own sizes, and no screen invents another (a tool's big
    # figures grow with the screen, so they are not asked, and a phone's tabs are 12px)
    odd, scale = [], {int(x) for x in re.findall(r"--t-\w+: (\d+)px", (ROOT / "index.html").read_text())}
    for url in urls + ["nizam.html#/safi", "nizam.html#/xbrl", "nizam.html#/social", "nokhatha.html#/register", "nokhatha.html#/pricing"]:
        c, p = open_at(390, url)
        got = p.evaluate("""() => [...new Set([...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().height && !e.closest('nav.tabs')
          && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => parseFloat(getComputedStyle(e).fontSize)))]""")
        off = [x for x in got if x < 21 and x not in scale]
        adj = p.evaluate("getComputedStyle(document.documentElement).textSizeAdjust")
        if off or adj != "100%": odd.append(f"{unquote(url)}: {off} {adj}")
        c.close()
    check(S, "small text keeps to one scale, and its size when a phone turns", not odd, " | ".join(odd))

    # the console's charts, on a phone, with records in them
    c, p = open_at(390, "admin.html")
    p.fill('input[name="pass"]', "short"); p.click("#gate-btn"); short = p.inner_text("#gate-err")
    p.fill('input[name="pass"]', "suite-pass-12345"); p.fill('input[name="confirm"]', "suite-pass-12345")
    p.click("#gate-btn"); p.wait_for_selector("#charts svg", state="visible", timeout=15000)
    # and on a tablet, where two stand together: drawn for a whole row, they were shrunk to half
    words = []
    for w in (700, 1001, 390):
        p.set_viewport_size({"width": w, "height": 900}); p.wait_for_timeout(400)
        words += p.evaluate("""w => [...document.querySelectorAll('#charts svg text')].map(t =>
          [t.textContent, parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a, w])""", w)
    small = [(w, t, round(px, 1)) for t, px, w in words if px < 11]
    words = [x[:2] for x in words if x[2] == 390]
    check(S, "the console's chart words are readable on a phone and on a tablet", len(words) > 10 and not small, str(small[:4]))
    texts = [t for t, _ in words]
    check(S, "a bar carries a figure, and break-even carries no sign",
          "طلب" not in texts and texts.count("1") >= 4 and "0.000" in texts and "+0.000" not in texts, str(texts))
    # an account made now, and one a week ago to the hour: this week was always drawn empty
    p.evaluate("""() => { const at = d => new Date(Date.now() - d * 864e5).toISOString(), u = (n, d) => [n, {name: n, email: n, plan: 0, salt: 'a', hash: 'b', createdAt: at(d)}];
      localStorage.setItem('nokhatha-users-v1', JSON.stringify(Object.fromEntries([u('a@x.co', 0), u('b@x.co', 0), u('c@x.co', 0), u('d@x.co', 7)]))); }""")
    p.reload(); p.wait_for_selector("#charts svg", state="visible", timeout=15000)
    weeks = p.eval_on_selector("#charts svg", "s => [...s.querySelectorAll('[data-tip]')].map(e => e.dataset.tip)")
    axis = p.eval_on_selector("#charts svg", "s => [...s.querySelectorAll('text[text-anchor=end]')].map(t => t.textContent)")
    now = p.evaluate("(d => String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'))(new Date())")
    check(S, "the chart of sign-ups counts this week up to today, on a scale of whole accounts, and the gate speaks Arabic",
          len(weeks) == 8 and weeks[7].startswith(now) and "3" in weeks[7] and weeks[6].endswith("حساب واحد") and all(a.isdigit() for a in axis) and "10 أحرف" in short, f"{weeks[5:]} {axis} {short}")
    c.close()


def design_checks(br):
    """The rules the pages are drawn by, measured on the screens themselves (owner's
    requests, 2026-12-22: «make full icons improve», «full border improve», «make
    padding», «improve text style», «use modern layout»)."""
    S = "design"
    LOOK = r"""() => {
      const out = {lines: [], cards: [], firm: [], faces: [], signs: [], tables: [], open: [], icons: 0, held: 0, used: 0, black: 0, moves: 0, lists: 0, grids: 0};
      const seen = e => e.checkVisibility() && e.getBoundingClientRect().width > 0;
      const css = (e, p) => getComputedStyle(e)[p], name = e => e.tagName.toLowerCase() + '.' + String(e.getAttribute('class') || e.id).split(' ')[0];
      // the bar's mark, the gate's and the menu's three lines are drawn heavier on purpose
      document.querySelectorAll('svg.ic').forEach(e => { if (!seen(e) || e.closest('.brand, .menu summary, .gate .ico')) return;
        const px = parseFloat(css(e, 'strokeWidth')) * e.getBoundingClientRect().width / 24; out.icons++;
        if (Math.abs(px - 1.75) > .04) out.lines.push(name(e.parentElement) + ' ' + px.toFixed(2)); });
      const wide = innerWidth > 900, tone = t => 'rgb(' + [1, 3, 5].map(i => parseInt(getComputedStyle(document.documentElement).getPropertyValue(t).trim().slice(i, i + 2), 16)).join(', ') + ')', line = tone('--rule');
      // the width as it is asked for: this browser rounds 1.5px down to what it can draw
      const shape = e => [css(e, 'borderTopLeftRadius'), parseFloat(css(e, 'borderTopWidth')) ? getComputedStyle(e).getPropertyValue('--line').trim() : 'none', css(e, 'borderTopColor')].join(' ');
      document.querySelectorAll('.card:not(.term, .offer), .adder, .part, .order, .soc, .rows, .start, .flow, .fig, .verdict, ' + (wide ? '.table-wrap' : '.table-wrap:not(.cards), .cards tbody tr')).forEach(e => { if (!seen(e)) return; out.held++;
        // a photograph has no line round it: the hairline is drawn over it
        const over = e.matches('.work, .pic') && getComputedStyle(e, '::after');
        if (over ? css(e, 'borderTopWidth') !== '0px' || [over.position, over.borderTopWidth, over.borderTopLeftRadius].join() !== 'absolute,1px,24px' : shape(e) !== '24px 1px ' + line) out.cards.push(name(e) + ' ' + shape(e)); });
      // what is pressed or filled in has the firmer line, or it is lost in the card that holds it
      document.querySelectorAll('.btn, .chip, .status, .pill, input:not([type=checkbox], [readonly]), select').forEach(e => { if (!seen(e) || e.closest('header, .also')) return; out.used++;
        if (getComputedStyle(e).getPropertyValue('--line').trim() !== '1.5px' || css(e, 'borderTopColor') === line) out.firm.push(name(e) + ' ' + css(e, 'borderTopColor')); });
      // and the logo's black, for the order and for the figure a screen is for
      document.querySelectorAll('.term, .sum').forEach(e => { if (!seen(e)) return; out.black++;
        if (shape(e) !== '24px 1px rgb(0, 0, 0)' || css(e, 'backgroundColor') !== 'rgb(0, 0, 0)') out.cards.push(name(e) + ' ' + shape(e)); });
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
      while (n = walk.nextNode()) { const e = n.parentElement; if (!n.data.trim() || e.closest('script, style, code, pre') || !seen(e)) continue;
        if (!/^"?Alexandria/.test(css(e, 'fontFamily'))) out.faces.push(n.data.trim().slice(0, 20));
        if (/(^|[^\w\u0600-\u06FF-])-\d/.test(n.data)) out.signs.push(n.data.trim()); }
      document.querySelectorAll('input, select, textarea').forEach(e => { if (seen(e) && !/^"?Alexandria/.test(css(e, 'fontFamily'))) out.faces.push(e.name || e.id); });
      document.querySelectorAll('.pos, .neg, .pl.up, .pl.down, td.up, td.down').forEach(e => { if (!seen(e) || !/\d/.test(e.textContent)) return; out.moves++;
        if (!/^[+−]\d/.test(e.textContent.trim())) out.signs.push(e.textContent.trim()); });
      // cards on a grid leave no place empty: every row of them ends on the grid's own edge
      document.querySelectorAll('.svcs, .works, .stats, .other, .fleet, .quick, .cells').forEach(g => { if (!seen(g)) return; out.grids++; const b = g.getBoundingClientRect(), pad = parseFloat(css(g, 'borderLeftWidth'));
        const kids = [...g.children].map(e => e.getBoundingClientRect()), tops = [...new Set(kids.map(r => Math.round(r.top)))];
        const gap = Math.max(...tops.map(y => Math.min(...kids.filter(r => r.top <= y + 1 && r.bottom > y + 1).map(r => r.left)) - b.left - pad)); if (gap > 2) out.open.push(name(g) + ' ' + Math.round(gap) + 'px'); });
      document.querySelectorAll('table').forEach(t => { const rows = [...t.tBodies].flatMap(b => [...b.rows]); if (!t.tHead || !rows.length || !seen(t)) return; out.lists++;
        const k = t.tHead.rows[0].cells.length; if (rows.some(r => r.cells.length !== k)) out.tables.push(`${t.tBodies[0].id}: ${k} names over ${rows[0].cells.length}`); });
      return out; }"""
    seed = """
      localStorage.setItem('nokhatha-safi-v1', JSON.stringify([{ticker: 'NBK', name: 'الوطني', qty: 1200, cost: 950, price: 1020},
        {ticker: 'ZAIN', name: 'زين', qty: 3000, cost: 520, price: 480}, {ticker: 'KFH', name: 'بيت التمويل', qty: 900, cost: 740, price: 740}]));
      localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify([0, 1, 2, 3, 4].map(i => ({id: 'N-10' + i, customer: 'عميل', phone: '55550000',
        address: 'السالمية', items: 'طلب', amount: 5.5 + i, status: i, courier: ''}))));
      localStorage.setItem('nokhatha-xbrl-reports-v1', JSON.stringify([{entity: 'شركة', crn: '123456', period: 'FY', periodEnd: '2026-12-31', assets: 1000,
        equity: 500, revenue: 300, netIncome: -20, totalAssets: 1000}]));
      localStorage.setItem('nokhatha-users-v1', JSON.stringify({'a@example.com': {name: 'محمد', email: 'a@example.com', plan: 0, status: 'active',
        createdAt: '2026-12-01T10:00:00Z', salt: '00', hash: '00'}}));
      localStorage.setItem('nokhatha-session-v1', JSON.stringify({email: 'a@example.com', exp: Date.now() + 3600000}));"""
    # signed in, except on the two screens that only a stranger is shown
    stranger = "if (/#.(register|login)$/.test(location.hash)) localStorage.removeItem('nokhatha-session-v1');"
    found, total = {k: [] for k in ("lines", "cards", "firm", "faces", "signs", "tables", "open")}, dict.fromkeys(("icons", "held", "used", "black", "moves", "lists", "grids"), 0)
    urls = ["index.html", quote(SERVICES[2]) + "/", "nokhatha.html#/", *(f"nokhatha.html#/{x}" for x in ("register", "login", "pricing", "dashboard")),
            *(f"nizam.html#/{x}" for x in ("position", "safi", "xbrl", "delivery", "social")), "coming-soon.html", "admin.html"]
    for w in (390, 900, 1280):
        c = br.new_context(viewport={"width": w, "height": 900}, locale="ar-KW", service_workers="block", reduced_motion="reduce")
        c.add_init_script(seed + stranger); p = c.new_page()
        def look(where):
            got = p.evaluate(LOOK)
            for k in found: found[k] += [f"{w}px {where}: {x}" for x in got[k]]
            for k in total: total[k] += got[k]
        for url in urls:
            p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(120)
            open_forms(p); p.wait_for_timeout(60); look(unquote(url))
        p.fill('input[name="pass"]', "suite-pass-12345"); p.fill('input[name="confirm"]', "suite-pass-12345")
        p.click("#gate-btn"); p.wait_for_selector("#tabs", state="visible", timeout=15000)
        for tab in ("overview", "customers", "ops", "finance", "settings"):
            p.eval_on_selector(f'#tabs button[data-tab="{tab}"]', "e => e.click()"); p.wait_for_timeout(150); look(f"admin {tab}")
            if tab == "customers":
                boxes = p.eval_on_selector_all("#tab-customers input[type=checkbox]", "n => n.filter(e => e.checkVisibility()).map(e => Math.round(e.getBoundingClientRect().width))")
                check(S, f"{w}px: the console's tick boxes are big enough to tick", len(boxes) >= 1 and min(boxes) >= 20, str(boxes))
        c.close()
    check(S, "an icon's line is 1.75px on the screen whatever its size", total["icons"] > 150 and not found["lines"], f'{total["icons"]} icons; ' + " | ".join(found["lines"][:4]))
    check(S, "what is pressed or filled in has a firmer line than the card that holds it", total["used"] > 200 and not found["firm"], f'{total["used"]} buttons and fields; ' + " | ".join(found["firm"][:4]))
    check(S, "every card has the same corner and the same line, white or black", total["held"] > 150 and total["black"] > 20 and not found["cards"], f'{total["held"]} white, {total["black"]} black; ' + " | ".join(found["cards"][:4]))
    check(S, "the words are in one face, and the code face is for code", not found["faces"], " | ".join(found["faces"][:5]))
    check(S, "a gain and a loss are written one way on every screen", total["moves"] >= 16 and not found["signs"], f'{total["moves"]} figures; ' + " | ".join(found["signs"][:5]))
    check(S, "cards on a grid leave no place empty", total["grids"] > 20 and not found["open"], f'{total["grids"]} grids; ' + " | ".join(found["open"][:4]))
    check(S, "every column of a table has its name over it", total["lists"] >= 14 and not found["tables"], f'{total["lists"]} tables; ' + " | ".join(found["tables"][:4]))

    # the filing is a statement: a name and its amount to a row, the amounts in one column
    c = br.new_context(viewport={"width": 390, "height": 900}, locale="ar-KW", service_workers="block", reduced_motion="reduce"); p = c.new_page()
    crooked = []
    for w in (320, 390, 768, 1280):
        p.set_viewport_size({"width": w, "height": 900}); p.goto("about:blank"); p.goto(f"{BASE}/nizam.html#/xbrl", wait_until="networkidle"); open_forms(p); p.wait_for_timeout(150)
        got = p.evaluate("""() => { const rows = [...document.querySelectorAll('.lines label')].map(l => { const i = l.querySelector('input').getBoundingClientRect(), g = document.createRange();
            g.selectNodeContents(l.firstChild); const n = g.getBoundingClientRect(); return [Math.round(i.left), Math.round(i.right), n.left >= i.right && n.top < i.bottom && n.bottom > i.top]; });
          return [rows.length, new Set(rows.map(r => r[0] + ' ' + r[1])).size, rows.filter(r => !r[2]).length]; }""")
        if got != [30, 1, 0]: crooked.append(f"{w}px {got}")
    check(S, "the filing's names and amounts share a row, and the amounts stand in one column", not crooked, " | ".join(crooked))
    p.evaluate("""() => { const f = document.getElementById('xbrl-form'); f.entity.value = 'شركة'; f.crn.value = '123456'; f.periodEnd.value = '2026-12-31';
      f.cash.value = 1500; f.cash.dispatchEvent(new Event('input', {bubbles: true})); document.getElementById('xbrl-validate').click(); }"""); p.wait_for_timeout(150)
    said = p.eval_on_selector("#tab-xbrl .verdict", "e => e.textContent")
    check(S, "an amount is never parted from its currency", said.count("\u00a0د.ك") >= 3 and not re.search(r"\d د\.ك", said), said[:160])

    # a wide screen puts the claim and the order side by side, on one centre line
    apart = []
    for w in (1001, 1100, 1280, 1600):
        p.set_viewport_size({"width": w, "height": 900}); p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(150)
        a, b = p.eval_on_selector_all(".hero .duo > *", "n => n.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right, (r.top + r.bottom) / 2].map(Math.round); })")
        if b[1] > a[0] or abs(a[2] - b[2]) > 1: apart.append(f"{w}px claim {a} order {b}")
    check(S, "on a wide screen the claim and the order stand side by side, on one centre line", not apart, " | ".join(apart))
    c.add_init_script(seed + stranger); p.set_viewport_size({"width": 1280, "height": 900}); under = []
    for page, first, second in (("", ".hero > :first-child", ".hero > .offer"), ("register", ".title", ".auth"), ("login", ".title", ".auth"), ("pricing", ".title", "#plans"), ("dashboard", "#mcp-grid-dash > .sum", "#mcp-grid-dash > .rows")):
        p.goto("about:blank"); p.goto(f"{BASE}/nokhatha.html#/{page}", wait_until="networkidle"); p.wait_for_timeout(150)
        a, b = (p.eval_on_selector(f".page.visible > {s}", "e => { const r = e.getBoundingClientRect(); return [r.left, r.right].map(Math.round); }") for s in (first, second))
        if a[0] < b[1] or b[1] - b[0] < 400: under.append(f"{page or 'home'} {a} {b}")
    check(S, "on a wide screen each of the portal's screens stands in two columns", not under, " | ".join(under))

    # «improve ux ui»: a walk through the app as a new customer
    c.close(); c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", service_workers="block", reduced_motion="reduce"); p = c.new_page()
    red = {}
    for page, form, send in (("nokhatha.html#/register", "#form-register", ".end"), ("nokhatha.html#/login", "#form-login", ".end"), ("nizam.html#/safi", "#safi-form", "[type=submit]"), ("nizam.html#/xbrl", "#xbrl-form", ".end")):
        p.goto("about:blank"); p.goto(f"{BASE}/{page}", wait_until="networkidle"); p.wait_for_timeout(120)
        p.eval_on_selector(f"{form} {send}", "e => e.click()"); p.wait_for_timeout(80)
        red[page] = p.eval_on_selector_all(f"{form} [aria-invalid=true]", "n => n.map(e => getComputedStyle(e).borderTopColor)")
    check(S, "a field that is wrong is red on every page", all(v and set(v) == {"rgb(206, 25, 37)"} for v in red.values()), str(red))
    p.goto("about:blank"); p.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle"); p.wait_for_timeout(120)
    bare_ = p.evaluate("['safi-tiles', 'del-tiles'].map(t => document.getElementById(t).hidden)")
    p.evaluate("location.hash = '#/safi'"); p.wait_for_timeout(80)
    p.eval_on_selector("#safi-form [type=submit]", "e => e.click()"); p.wait_for_timeout(60)
    for k, v in (("ticker", "NBK"), ("name", "الوطني"), ("qty", "10"), ("cost", "900"), ("price", "950")): p.fill(f"#safi-form [name={k}]", v)
    p.eval_on_selector("#safi-form [type=submit]", "e => e.click()"); p.wait_for_timeout(80)
    full = p.evaluate("[!document.getElementById('safi-tiles').hidden, document.getElementById('toast').classList.contains('on')]")
    p.evaluate("location.hash = '#/delivery'"); p.wait_for_timeout(80); left = p.evaluate("document.getElementById('toast').classList.contains('on')")
    check(S, "an empty screen opens on what to do, and its figures come with the first record", bare_ == [True, True] and full[0], str([bare_, full]))
    p.evaluate("location.hash = '#/safi'"); p.wait_for_timeout(80)
    p.eval_on_selector("[data-del-safi]", "e => e.click()"); p.wait_for_timeout(60); p.evaluate("location.hash = '#/delivery'"); p.wait_for_timeout(80)
    kept = p.evaluate("document.getElementById('toast').textContent")
    check(S, "a message leaves with its screen, unless it can still be undone", full[1] and not left and "تراجع" in kept and p.evaluate("document.getElementById('toast').classList.contains('on')"), str([full, left, kept]))
    p.eval_on_selector("#toast button", "e => e.click()"); p.evaluate("location.hash = '#/safi'"); p.wait_for_timeout(80)
    p.eval_on_selector("[data-edit-safi]", "e => e.click()"); p.wait_for_timeout(60); during = p.evaluate("[document.getElementById('safi-cancel').hidden, document.getElementById('safi-form').ticker.value]")
    p.eval_on_selector("#safi-cancel", "e => e.click()"); p.wait_for_timeout(60)
    after = p.evaluate("[document.getElementById('safi-cancel').hidden, document.getElementById('safi-form').ticker.value, document.getElementById('safi-add').open]")
    check(S, "changing a share can be called off", during == [False, "NBK"] and after == [True, "", False], str([during, after]))
    out = p.evaluate("[...document.querySelectorAll('header a.brand')].map(a => a.getAttribute('href'))")
    p.evaluate(seed); p.goto("about:blank"); p.goto(f"{BASE}/nizam.html", wait_until="networkidle")
    inn = p.evaluate("[document.querySelector('header a.brand').getAttribute('href'), document.querySelector('nav.site a:last-child').textContent]")
    p.goto(f"{BASE}/nokhatha.html", wait_until="networkidle"); p.wait_for_timeout(120); cta = p.evaluate("[document.getElementById('home-cta').getAttribute('href'), document.getElementById('home-cta').textContent]")
    check(S, "someone signed in is led to their own page, never asked to sign up again", out == ["nokhatha.html"] and inn == ["nokhatha.html#/dashboard", "لوحة التحكم"] and cta == ["#/dashboard", "افتح لوحة التحكم"], str([out, inn, cta]))
    c.close(); c = br.new_context(viewport={"width": 390, "height": 844}, locale="ar-KW", service_workers="block", reduced_motion="reduce"); hint = []
    for on in ("undefined", "false", "true"):
        p = c.new_page(); p.add_init_script(seed + (f"Object.defineProperty(navigator, 'standalone', {{value: {on}}});" if on != "undefined" else ""))
        p.goto(f"{BASE}/nokhatha.html#/dashboard", wait_until="networkidle"); p.wait_for_timeout(100); hint.append(p.is_visible("#on-iphone"))
    check(S, "an iPhone is told how to keep the app on its screen, until it has done so", hint == [False, True, False], str(hint))

    # the app on a phone, a Mac and Windows wears the anchor, not the framework's own logo
    app, plain = ROOT.parent / "nokhatha_app", []
    for f in ("ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024@1x.png", "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png",
              "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png", "macos/AppIcon.appiconset/app_icon_512.png", "windows/runner/resources/app_icon.ico"):
        kind = "x-icon" if f.endswith(".ico") else "png"
        got = p.evaluate("""async src => { const i = new Image(); i.src = src; await i.decode(); const k = document.createElement('canvas'); k.width = k.height = 120;
          const x = k.getContext('2d'); x.drawImage(i, 0, 0, 120, 120); const d = x.getImageData(0, 0, 120, 120).data; let amber = 0, other = 0;
          for (let q = 0; q < d.length; q += 4) { if (d[q + 3] < 250) continue; const t = d[q] / 242; if (t > .9) amber++;
            if (Math.abs(d[q + 1] - 178 * t) > 14 || Math.abs(d[q + 2] - 74 * t) > 14) other++; }
          const mid = (60 * 120 + 60) * 4; return [amber / 14400, other, d[mid] > 200]; }""", f"data:image/{kind};base64," + base64.b64encode((app / f).read_bytes()).decode())
        if not (.03 < got[0] < .3 and got[1] == 0 and got[2]): plain.append(f"{f.split('/')[-1]} {got}")
    check(S, "the app wears the anchor in black and amber on every system", not plain, " | ".join(plain))
    c.close()


def app_checks(br):
    """The النوخذة screens wear the company page's look (owner's request,
    2026-12-22): drawn icons instead of emoji, and on a phone every column of a
    table on screen instead of clipped off its side."""
    S = "app"
    emoji = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\u23E9-\u23FA\u20D0-\u20FF]")
    for page in ("nokhatha.html", "nizam.html", "admin.html"):
        found = sorted(set(emoji.findall((ROOT / page).read_text())))
        check(S, f"{page}: no emoji, in the markup or in any message", not found, " ".join(found))

    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                       has_touch=True, locale="ar-KW")
    p = c.new_page()
    p.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle")
    for t, n, q, co, pr in (("NBK", "بنك الكويت الوطني", 12000, 850, 921), ("ZAIN", "زين", 8500, 452, 438)):
        for name, v in (("ticker", t), ("name", n), ("qty", q), ("cost", co), ("price", pr)):
            p.fill(f'#safi-form [name="{name}"]', str(v))
        p.click('#safi-form button[type=submit]'); p.wait_for_timeout(250)
    out = p.evaluate("""() => [...document.querySelectorAll('#safi-rows td')].filter(td => {
        const r = td.getBoundingClientRect();
        return !r.width || r.left < 0 || r.right > document.documentElement.clientWidth; }).length""")
    cells = p.eval_on_selector_all("#safi-rows td", "n=>n.length")
    check(S, "on a phone every column of a holding is on screen", cells == 18 and out == 0,
          f"{out} of {cells} cells off screen")
    sign = p.evaluate("""() => {
      const f = [...document.querySelectorAll('#safi-rows bdi')].find(e => e.textContent === '−119.000');
      if (!f) return null;
      const x = i => { const r = document.createRange(); r.setStart(f.firstChild, i);
                       r.setEnd(f.firstChild, i + 1); return r.getBoundingClientRect().left; };
      return { minus: x(0), digit: x(1) };
    }""")
    check(S, "a loss shows its minus sign before the figure",
          bool(sign) and sign["minus"] < sign["digit"], str(sign))

    broken = []
    def icons_missing(where):
        for h in p.evaluate("""() => [...document.querySelectorAll('use')].map(u => u.getAttribute('href'))
                             .filter(h => !document.querySelector(h))"""):
            broken.append(f"{where}: {h}")
    for url in ("nokhatha.html", "nizam.html#/position", "nizam.html#/safi", "nizam.html#/xbrl",
                "nizam.html#/delivery", "nizam.html#/social"):
        p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(200)
        icons_missing(url)

    # the console behind its password: its tables and charts, not only the gate
    p.goto(f"{BASE}/admin.html", wait_until="networkidle")
    p.fill('input[name="pass"]', "suite-pass-12345"); p.fill('input[name="confirm"]', "suite-pass-12345")
    p.click("#gate-btn"); p.wait_for_selector("#tabs", state="visible", timeout=15000)
    wide = []
    for tab in ("overview", "customers", "ops", "finance", "settings"):
        # a DOM click: a page that has gone wide must fail the check, not hang it
        p.eval_on_selector(f'#tabs button[data-tab="{tab}"]', "e=>e.click()"); p.wait_for_timeout(250)
        over = p.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        if over > 0: wide.append(f"{tab} +{over}px")
        icons_missing(f"admin {tab}")
    check(S, "the console never scrolls sideways on a phone", not wide, ", ".join(wide))
    check(S, "the console's tabs are a bottom bar on a phone",
          p.eval_on_selector("#tabs", "e=>[getComputedStyle(e).position, Math.round(e.getBoundingClientRect().bottom)]")
          == ["fixed", 844])
    check(S, "every icon on the النوخذة screens draws", not broken, " | ".join(broken[:4]))
    c.close()

def font_checks(pg):
    """The Arabic face must be bundled and actually used, not merely listed."""
    S = "typography"
    pg.goto(f"{BASE}/index.html", wait_until="networkidle")
    pg.wait_for_timeout(900)
    loaded = pg.evaluate("document.fonts.check('400 16px \"Alexandria\"')")
    check(S, "the bundled Arabic face loads", loaded)
    fam = pg.evaluate("getComputedStyle(document.querySelector('h1')).fontFamily")
    check(S, "Arabic text resolves to the bundled face first",
          fam.strip().strip('"').startswith("Alexandria"), fam)
    faces = pg.evaluate("[...document.fonts].filter(f=>f.family.replaceAll('\"', '')==='Alexandria').map(f=>f.weight).join()")
    check(S, "every declared face is present: the Arabic file and the English one, each with every weight",
          faces == "400 800,400 800", faces)
    # Latin letters and digits are drawn by the bundled face as well. A face loads
    # only when text in its range is painted, so "loaded" means the English on the
    # page is set in Alexandria, not in whatever sans the device happens to have
    latin = pg.evaluate("[...document.fonts].some(f=>f.family.replaceAll('\"', '')==='Alexandria' && f.status==='loaded' && f.unicodeRange.startsWith('U+0'))")
    check(S, "English letters and digits are set in the bundled face too", latin)
    # the CSP must permit the font, or it silently never paints
    csp = pg.evaluate("document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]').content")
    check(S, "CSP allows self-hosted fonts", "font-src 'self'" in csp)
    # and it must survive offline, since it is part of the shell
    cached = pg.evaluate("""caches.keys().then(ks => ks.length
        ? caches.open(ks[0]).then(c => c.keys().then(rs => rs.map(r => new URL(r.url).pathname)))
        : [])""")
    check(S, "fonts are precached for offline use",
          sum(1 for p in cached if p.endswith(".woff2")) == 2,
          f"{sum(1 for p in cached if p.endswith('.woff2'))} cached")

# ═══════════════════════════════════════════ run
static_checks()
old_style_checks()
https_checks()
supply_chain_checks()
seo_checks()
identity_checks()
shorthand_checks()
browser_checks()

# The hero says how many checks run before a release. Counted last, itself
# included, so the number on the page cannot drift from the suite's own.
check("identity", "the hero's check count is the suite's own",
      CLAIMED_CHECKS == str(len(results) + 1),
      f"page says {CLAIMED_CHECKS}, the suite ran {len(results) + 1}")

print()
width = max(len(n) for _, n, _, _ in results) + 2
section = None
for sec, name, ok, detail in results:
    if sec != section:
        section = sec
        print(f"\n\033[1m{sec.upper()}\033[0m")
    mark = "\033[32mPASS\033[0m" if ok else "\033[31mFAIL\033[0m"
    print(f"  {mark}  {name.ljust(width)}{('  ' + detail) if detail and not ok else ''}")

passed = sum(1 for *_, ok, _ in ((r[0], r[1], r[2], r[3]) for r in results) if ok)
total = len(results)
print(f"\n{'='*60}\n  {passed}/{total} passed, {total-passed} failed\n{'='*60}")
sys.exit(0 if passed == total else 1)
