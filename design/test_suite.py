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
        check(S, "it says Enforce HTTPS is still the owner's click",
              "Enforce HTTPS" in t)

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
    CORE = ["bg", "panel", "panel-2", "panel-3", "border", "border-input",
            "text", "muted", "tint-strong", "sand-vivid", "good", "danger"]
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
    for tok in ("bg", "panel", "panel-2", "panel-3", "border"):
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
    BROWN = L["tint-strong"]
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
        check(S, f"{p}: declares color-scheme: light", "color-scheme: light" in t)

    # contrast, both themes
    for label, P in (("light", light["index.html"]),):
        bad = []
        for ink in ("text", "muted", "good", "danger"):
            for surf in ("panel", "bg", "panel-2", "panel-3"):
                need = 7.0 if ink == "text" else 4.5
                r = contrast(P[ink], P[surf])
                if r < need: bad.append(f"{ink}/{surf}={r:.2f}")
        check(S, f"{label}: every ink clears contrast on every surface", not bad, ", ".join(bad[:4]))
        check(S, f"{label}: white on primary button >= 4.5",
              contrast("#ffffff", P["tint-strong"]) >= 4.5,
              f"{contrast('#ffffff', P['tint-strong']):.2f}")
        # THE BINDING GROUND IS THE DARKEST SURFACE THE INK CAN LAND ON.
        # This check used to name --panel-2 and only --panel-2, where the
        # border measured 3.04:1 and passed by four hundredths — while the
        # same border sat on --panel-3 at nizam.html:149 and :177 measuring
        # 2.80:1, below the floor, for as long as the check existed. A check
        # that tests the second-darkest surface cannot see the darkest one.
        worst = min(("panel", "bg", "panel-2", "panel-3"),
                    key=lambda s: contrast(P["border-input"], P[s]))
        check(S, f"{label}: field border >= 3:1 on EVERY surface",
              contrast(P["border-input"], P[worst]) >= 3.0,
              f"worst is {worst} at {contrast(P['border-input'], P[worst]):.2f}")

        # --muted carries running copy — .sub leads, card lines, footer text —
        # so it is body, and body is 7:1. It was graded at 4.5 above with the
        # non-body inks and measured 4.67:1 on --panel-3: passing the wrong
        # floor by a sixth of a point.
        mworst = min(("panel", "bg", "panel-2", "panel-3"),
                     key=lambda s: contrast(P["muted"], P[s]))
        check(S, f"{label}: --muted is body-grade (>= 7:1) on every surface",
              contrast(P["muted"], P[mworst]) >= 7.0,
              f"worst is {mworst} at {contrast(P['muted'], P[mworst]):.2f}")

        # THE BROWN BAR IS A FOURTH GROUND with its own ink set.
        check(S, f"{label}: bar ink >= 4.5 on the bar",
              contrast(P["on-bar"], P["tint-strong"]) >= 4.5,
              f"{contrast(P['on-bar'], P['tint-strong']):.2f}")
        check(S, f"{label}: bar control boundary >= 3:1 on the bar",
              contrast(P["on-bar-bd"], P["tint-strong"]) >= 3.0,
              f"{contrast(P['on-bar-bd'], P['tint-strong']):.2f}")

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
          r'<FilesMatch "\.(png|jpe?g|webp)$">' in ht_text)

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
    names_tajawal = [str(p.relative_to(ROOT)) for p in ROOT.rglob("*")
                     if p.is_file() and p.suffix in (".html", ".css", ".js", ".json", ".webmanifest")
                     and "Tajawal" in p.read_text(encoding="utf-8", errors="ignore")]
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
        weights = set(re.findall(r'font-family:"Cairo";[^}]*?font-weight:(\d+)', src))
        # a redirect says one line in two weights; a page that says more declares more
        own = re.sub(r"@font-face \{[^}]*\}", "", src)
        used = set(re.findall(r"\bfont(?:-weight)?:\s*(\d00)\b", own))
        used |= set() if re.search(r"body \{[^}]*\bfont: \d00\b", own) else {"400"}
        used |= {"700"} if re.search(r"<(?:b|strong|h[1-6]|th)\b", own) else set()
        if not used or not used <= weights:
            unfaced.append(f"{p.relative_to(ROOT)}: {sorted(used - weights)}")
    check(S, "every Arabic page declares a Cairo face for each weight it uses", not unfaced, str(unfaced))

# ═══════════════════════════════════════════ 1c. SEO — what a crawler and a share see
def seo_checks():
    """A brochure site that no one can find, and whose links paste as bare URLs,
    is not finished. These pin the signals a crawler and a link preview read:
    they are invisible in a browser, so nothing else would catch their loss."""
    S = "seo"
    BASE = "https://www.almuhallab-code.com"
    PUBLIC = ("index.html", "nokhatha.html", "nizam.html")
    PRIVATE = ("admin.html", "404.html", "safi.html", "xbrl.html",
               "delivery.html", "nokha1.html")
    pages = {f: (ROOT / f).read_text() for f in PUBLIC + PRIVATE}

    robots = (ROOT / "robots.txt")
    check(S, "robots.txt exists", robots.is_file())
    rb = robots.read_text() if robots.is_file() else ""
    check(S, "robots.txt points at the sitemap",
          f"Sitemap: {BASE}/sitemap.xml" in rb)
    check(S, "robots.txt keeps crawlers out of the admin console",
          "Disallow: /admin.html" in rb)

    sm = (ROOT / "sitemap.xml")
    check(S, "sitemap.xml exists", sm.is_file())
    sx = sm.read_text() if sm.is_file() else ""
    locs = re.findall(r"<loc>([^<]+)</loc>", sx)
    want = [f"{BASE}/", f"{BASE}/nokhatha.html", f"{BASE}/nizam.html"] + [
        f"{BASE}/{quote(n)}/" for n in ("تصميم-مواقع", "تطبيقات-الجوال", "موظف-ذكاء-اصطناعي", "تصميم-شعار")]
    check(S, "the sitemap lists the three public pages and the four service pages",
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
        slug = "/" if f == "index.html" else f"/{f}"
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
        check(S, "it declares the Organization, the site and النوخذة",
              set(types) == {"Organization", "WebSite", "SoftwareApplication"}, str(types))
        org = next(e for e in graph if e["@type"] == "Organization")
        check(S, "the structured phone is the real one",
              org["telephone"] == "+96565894110", org["telephone"])
        check(S, "the structured email is the real one",
              org["email"] == "hello@almuhallab-code.com", org["email"])
        check(S, "the structured profile is the real Instagram",
              org["sameAs"] == ["https://www.instagram.com/almuhallab.code"], str(org["sameAs"]))
        app = next(e for e in graph if e["@type"] == "SoftwareApplication")
        check(S, "النوخذة is declared free, matching the page",
              app["offers"]["price"] == "0" and app["offers"]["priceCurrency"] == "KWD",
              str(app["offers"]))
        check(S, "no invented ratings or review counts",
              not any("aggregateRating" in json.dumps(e) or "reviewCount" in json.dumps(e)
                      for e in graph))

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
        if not f.is_file() or f.suffix in (".png", ".woff2", ".ico", ".pdf"):
            continue
        try:
            src = f.read_text()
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
          'src="logo-header.png"' in head and 'src="logo-header.png"' in foot)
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
          len(phones) == 9 and all(v == [180, 180, False] for v in phones.values()), str({k: v for k, v in phones.items() if v != [180, 180, False]} or len(phones)))
    uses = {i.get("purpose") for i in app["icons"] if i["sizes"] == "512x512"}
    check(S, "the installed app has an icon Android can cut to any shape, and each shortcut its own",
          uses == {"any", "maskable"} and len({s["icons"][0]["src"] for s in app["shortcuts"]}) == 4, str(uses))
    import app_icons
    check(S, "the app's icon is the anchor the bar carries", (ROOT / "icon.svg").read_text() == app_icons.tile())
    design = ROOT.parent / "design"
    inks = {f"{f.parent.name}/{f.name}": set(re.findall(r"#[0-9a-fA-F]{3,6}\b", f.read_text())) - {"#000000", "#000", "#f2b24a", "#ffffff"}
            for d in ("instagram", "logo-pack") for f in (design / d).rglob("*.svg")}
    check(S, "the Instagram pictures and the logo pack are black, amber and white, and nothing else",
          len(inks) == 17 and not any(inks.values()), str({k: v for k, v in inks.items() if v} or len(inks)))
    check(S, "the logo pack holds the owner's logo untouched",
          (design / "logo-pack" / "logo" / "almuhallab-logo.png").read_bytes() == (ROOT / "banner.png").read_bytes())
    for label, src in (("favicon.svg", fav), ("logo.svg", logo)):
        check(S, f"{label} is the amber >_ prompt on black",
              'fill="#000"' in src and 'stroke="#f2b24a"' in src)
    check(S, "the company is still named in Arabic",
          "المهلب كود" in foot and "شركة برمجة" in head)

    def tok(src, name, dark=False):
        import re
        pat = (r"prefers-color-scheme: dark\)\s*\{\s*:root\s*\{(.*?)\}" if dark
               else r":root\s*\{(.*?)\}")
        block = re.search(pat, src, re.S).group(1)
        return re.search(rf"--{name}:\s*(#[0-9a-fA-F]{{6}})", block).group(1)

    # the logo's black and amber, and an ink with no brown or navy in it
    # (owner's request, 2026-12-22: «fix colors»)
    PINNED = {"text": "#111317", "tint-strong": "#000000", "sand-vivid": "#f2b24a"}
    for name, want in PINNED.items():
        got = tok(home, name)
        check(S, f"--{name} is {want}", got == want, got)

    check(S, "the page and its cards stay white",
          tok(home, "bg") == "#ffffff" and tok(home, "panel") == "#ffffff")

    # the masthead is black on every page — one shell, no divergence (owner's
    # request, 2026-07-31). It is the only brown surface; the page stays white.
    for p in PAGES:
        t = (ROOT / p).read_text()
        check(S, f"{p}: the masthead bar is black",
              re.search(r"header\s*\{[^}]*background:\s*var\(--tint-strong\)", t, re.S) is not None)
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

    check(S, "the first version's components are still the layout",
          '<ol class="flow leg">' in home and 'class="channels"' in home)

# ═══════════════════════════════════════════ browser sections
XSS = '<img src=x onerror="window.__pwned=1">'
# the same attack aimed at an attribute rather than at element text
ATTR_XSS = '" onmouseover="window.__pwned=1" x="'

def open_forms(pg):
    """The tools fold a form away once its list has records in it."""
    pg.evaluate("document.querySelectorAll('details.adder').forEach(d => { d.open = true; })")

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
        colour_checks(br)
        route_checks(br)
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

    # The hero's claim, set large in black on the white page, and the first station
    # under it (design C, «المسار», chosen by the owner from three, 2026-12-22).
    check(S, "the hero states what the company builds",
          "نبني أنظمة" in pg.inner_text(".hero h1")
          and "لا مجرّد" in pg.inner_text(".hero h1")
          and "فكرتك" in pg.inner_text(".hero .lead"))
    hero = pg.evaluate("""() => {
      const h = document.querySelector('.hero'), r = h.getBoundingClientRect(), t = getComputedStyle(h.querySelector('h1'));
      return { bg: getComputedStyle(h).backgroundColor, ink: t.color, size: parseFloat(t.fontSize),
        full: Math.round(r.left) === 0 && Math.round(r.width) === document.documentElement.clientWidth }; }""")
    check(S, "the claim is black on the white page", hero["bg"] == "rgba(0, 0, 0, 0)" and hero["full"]
          and hero["ink"] == "rgb(17, 19, 23)", str(hero))
    check(S, "and it is set large", hero["size"] >= 80, f'{hero["size"]}px')
    for heading in ("خدماتنا", "كيف نعمل", "مشاريعنا الخاصة", "لماذا المهلب كود",
                    "تواصل معنا", "التقنيات"):
        check(S, f"the page still carries: {heading}", heading in pg.inner_text("main"))
    # المهلب is the company; النوخذة is the unified system it built and runs
    check(S, "the masthead names the company, not the product",
          "شركة برمجة" in pg.inner_text("header"))
    check(S, "the company page shows no النوخذة section (hidden at the owner's request)",
          pg.query_selector("#nokhatha") is None
          and "النوخذة — النظام الموحد" not in pg.inner_text("body"))
    cards = pg.eval_on_selector_all(".card", "n=>n.length")
    # seven services and four مشاريعنا الخاصة (added at the owner's request,
    # 2026-12-10); the النوخذة units went with its section. «ما نبنيه لعملك» (5)
    # and «مزايا تحصل عليها» (10) were removed at the owner's word, 2026-08-20
    check(S, "the card sections are all present", cards == 11, f"{cards} cards")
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
    # every service is a station: a ring whose middle is the middle of the line
    rings = pg.evaluate("""() => [...document.querySelectorAll('#services summary')].map(s => {
      const leg = s.closest('.leg'), L = getComputedStyle(leg, '::before'), R = getComputedStyle(s, '::before');
      const line = leg.getBoundingClientRect().right - parseFloat(L.right) - parseFloat(L.width) / 2;
      const ring = s.getBoundingClientRect().right - parseFloat(R.right) - parseFloat(R.width) / 2;
      return [Math.abs(line - ring) < .6, R.borderRadius, R.backgroundColor].join(' | '); })""")
    check(S, "every service is a station in the middle of the line, the open one filled",
          sorted(rings) == ["true | 50% | rgb(17, 19, 23)"] + ["true | 50% | rgb(255, 255, 255)"] * 6, str(sorted(set(rings))))
    rm = pg.context.browser.new_context(reduced_motion="reduce", locale="ar-KW")
    rp2 = rm.new_page()
    rp2.goto(f"{BASE}/index.html", wait_until="networkidle"); rp2.wait_for_timeout(300)
    check(S, "reduced motion stills everything that moves",
          rp2.evaluate("document.getAnimations().length") == 0)
    # the line fills as the reader comes down it; asked for less motion, it is whole
    check(S, "reduced motion shows the whole line at once",
          rp2.evaluate("""() => document.querySelectorAll('.ahead').length === 0
            && [...document.querySelectorAll('.leg')].every(e => e.style.getPropertyValue('--go') === '')"""))
    rm.close()
    # The units and the services are lists that open (design A, 2026-12-22,
    # replacing the sliders): a native <details> each, so it works by keyboard
    # and without script, and one group opens one at a time.
    for sid, n in (("services", 7),):
        cnt = pg.eval_on_selector_all(f"#{sid} details.card.row", "n=>n.length")
        check(S, f"{sid}: the list carries all its rows", cnt == n, f"{cnt} rows")
        # side by side on a wide screen one is open from the start, or its panel would
        # be an empty box; tapping the open one there must not empty it
        check(S, f"{sid}: on a wide screen the first is open, and stays open when pressed",
              pg.eval_on_selector_all(f"#{sid} details.row[open]", "n=>n.map(e=>e.id)") == ["svc-web"]
              and (pg.click("#svc-web summary") or pg.evaluate("document.querySelector('#svc-web').open")))
        heights = pg.eval_on_selector_all(f"#{sid} details.row > summary",
                  "n=>n.map(e=>Math.round(e.getBoundingClientRect().height))")
        check(S, f"{sid}: every row is a comfortable target",
              len(heights) == n and min(heights) >= 44, str(heights))
        shut = []
        for i in range(n):
            row = pg.locator(f"#{sid} details.row").nth(i)
            row.locator("summary").click()
            seen = row.evaluate("""d => ({ open: d.open,
              text: d.querySelector('.body p').getBoundingClientRect().height,
              drawing: d.querySelector('.body > svg.scene').getBoundingClientRect().height })""")
            if not (seen["open"] and seen["text"] > 0 and seen["drawing"] > 0):
                shut.append((i, seen))
        check(S, f"{sid}: each row opens onto its words and its drawing", not shut, str(shut))
        check(S, f"{sid}: opening one closes the last",
              pg.eval_on_selector_all(f"#{sid} details.row[open]", "n=>n.length") == 1)
        first = pg.locator(f"#{sid} details.row").first
        first.locator("summary").focus(); pg.keyboard.press("Enter")
        check(S, f"{sid}: a row opens from the keyboard", first.evaluate("d=>d.open"))
        # a drawing in a closed row is paused as off screen; opening it must
        # set it going again
        first.scroll_into_view_if_needed(); pg.wait_for_timeout(500)
        going = first.evaluate("""d => d.getAnimations({subtree: true})
          .filter(a => a.playState === 'running').length""")
        frozen = first.evaluate("""d => [...d.querySelectorAll('.body > svg.scene *')]
          .filter(p => getComputedStyle(p).animationName !== 'none'
                    && getComputedStyle(p).animationPlayState === 'paused').length""")
        check(S, f"{sid}: nothing in an opened drawing stays paused", frozen == 0, f"{frozen} paused, {going} running")
        first.locator("summary").click()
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
    check(S, "no-JS: the line is whole and nothing waits to be shown",
          np_.evaluate("""() => document.querySelectorAll('.ahead').length === 0
            && [...document.querySelectorAll('main h2, main p, main h3')].every(e => parseFloat(getComputedStyle(e).opacity) > 0.99)"""))
    row = np_.locator("#services details.row").first
    row.locator("summary").click()
    check(S, "no-JS: a row still opens onto its drawing",
          row.locator(".body > svg.scene").is_visible())
    check(S, "no-JS: the counters already show the true numbers",
          np_.eval_on_selector_all(".stat .num", "n=>n.map(e=>e.textContent)")
          == [CLAIMED_CHECKS, "100%", "0"])
    check(S, "no-JS: the form is not offered dead — the channels are",
          np_.evaluate("getComputedStyle(document.querySelector('.qwrap')).display") == "none"
          and np_.is_visible(".channels"))
    nj.close()
    # the first version's own components: numbered steps and the contact bar
    # One process section, not two. «أتمتة سير العمل» and «كيف نعمل» told the
    # same story in two components with different step counts, so a reader met
    # التطوير · الاختبار · الإطلاق twice on one page and had to work out
    # whether they were the same thing. The spine survives; the eight-step
    # slider does not, and neither does its component.
    check(S, "the process is told once, not twice",
          pg.eval_on_selector_all("ol.steps", "n=>n.length") == 0
          and pg.eval_on_selector_all("ol.flow", "n=>n.length") == 1)
    check(S, "it runs from the request to the aftercare",
          pg.eval_on_selector_all("#process ol.flow li b",
                                  "n=>n.map(e=>e.textContent.trim())")
          == ["طلب العميل", "التحليل والتخطيط", "التصميم", "التطوير",
              "الاختبار", "الإطلاق", "الدعم والصيانة"],
          str(pg.eval_on_selector_all("#process ol.flow li b",
                                      "n=>n.map(e=>e.textContent.trim())")))
    check(S, "the flow runs its seven stations",
          pg.eval_on_selector_all("ol.flow li", "n=>n.length") == 7)
    check(S, "all fifteen technologies are named",
          pg.eval_on_selector_all(".cloud .tech", "n=>n.length") == 15)
    # the hero counters carry only real, verifiable numbers — and they must
    # settle on those numbers once the count-up finishes
    pg.wait_for_timeout(1800)
    finals = pg.eval_on_selector_all(".stat .num", "n=>n.map(e=>e.textContent)")
    check(S, "the counters settle on the true numbers",
          finals == [CLAIMED_CHECKS, "100%", "0"], str(finals))
    # the project form validates honestly and never navigates on bad input
    pg.fill("#q-email", "not-an-email"); pg.dispatch_event("#q-email", "blur")
    check(S, "a bad email is marked invalid",
          pg.eval_on_selector("#q-email", "e=>e.getAttribute('aria-invalid')") == "true")
    url_before = pg.url
    pg.click(".qform .end")
    check(S, "an invalid form never navigates", pg.url == url_before)
    pg.fill("#q-name", "اختبار الموقع"); pg.fill("#q-email", "test@example.com")
    pg.fill("#q-msg", "مشروع تجريبي للاختبار الآلي فقط.")
    check(S, "a corrected email clears its mark",
          pg.eval_on_selector("#q-email", "e=>e.getAttribute('aria-invalid')") == "false")
    # the project select draws the site's chevron on its value's line. A native
    # arrow sat between the label and the value, in the system's own style. Where the
    # value is painted is read from the picture: a sum from the padding was 4px out
    pg.locator("#q-type").evaluate("e => e.scrollIntoView({block: 'center', behavior: 'instant'})"); pg.wait_for_timeout(150)
    box = pg.locator("#q-type").bounding_box()
    shot = "data:image/png;base64," + base64.b64encode(pg.screenshot(clip=box)).decode()
    sel = pg.evaluate("""async src => { const i = new Image(); i.src = src; await i.decode();
      const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const x = k.getContext('2d'); x.drawImage(i, 0, 0);
      const mid = (l, r, from) => { const d = x.getImageData(l, from, r - l, i.height - from - 4).data; let a = -1, b = -1;
        for (let y = 0; y < i.height - from - 4; y++) for (let c = 0; c < r - l; c++) if (d[(y * (r - l) + c) * 4] < 110) { if (a < 0) a = y; b = y; break; }
        return from + (a + b) / 2; };
      const s = document.getElementById('q-type');
      return {appearance: getComputedStyle(s).appearance, icon: s.closest('.field').querySelector('.pick-chev use').getAttribute('href'),
              value: mid(i.width >> 1, i.width - 12, 27), arrow: mid(10, 40, 10)}; }""", shot)
    check(S, "the project select draws its own chevron, level with its value",
          sel["appearance"] == "none" and sel["icon"] == "#i-chev" and abs(sel["value"] - sel["arrow"]) <= 2, str(sel))
    # the real contact channels, with the numbers the company actually publishes
    chans = pg.eval_on_selector_all(".channel", "n=>n.length")
    check(S, "all three contact channels are offered", chans == 3, f"{chans} channels")
    for want in ("+965 6589 4110", "@almuhallab.code", "hello@almuhallab-code.com"):
        check(S, f"contact shows {want}", want in pg.inner_text("main"))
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
    # each project hangs on a branch of its own, and neighbours hang at two heights
    # so a name can be wider than its column
    hung = pg.evaluate("""() => [...document.querySelectorAll('.proj')].map(p => {
      const r = p.querySelector('.drop').getBoundingClientRect(), b = p.getBoundingClientRect();
      return [Math.abs((r.left + r.right) / 2 - (b.left + b.right) / 2) < 1, Math.round(p.querySelector('h3').getBoundingClientRect().top)]; })""")
    check(S, "each project hangs on its own branch, neighbours at two heights",
          len(hung) == 4 and all(h[0] for h in hung) and hung[0][1] == hung[2][1] < hung[1][1] == hung[3][1], str(hung))
    logo = pg.evaluate("""(() => { const i = document.querySelector('header .logo');
      return {src: i.getAttribute('src'), alt: i.alt, ok: i.complete && i.naturalWidth > 0}; })()""")
    check(S, "the header carries the company logo, and it loads",
          logo["src"] == "logo-header.png" and logo["ok"], str(logo))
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
               name: getComputedStyle(document.querySelector('header .brand small')).color,
               mark: getComputedStyle(document.querySelector('header nav a')).color };
    })()""")
    check(S, "the masthead is fixed, so compacting it cannot move the page", bar["pos"] == "fixed", bar["pos"])
    check(S, "the masthead is black", bar["bg"] == "rgb(0, 0, 0)", bar["bg"])
    check(S, "the text on it is white",
          bar["name"] == "rgb(255, 255, 255)" and bar["mark"] == "rgb(255, 255, 255)",
          f'{bar["name"]} / {bar["mark"]}')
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
    faded = pg.evaluate("""[...document.querySelectorAll('main h2, main h3, main p, main li, main summary, main .stat, main form, footer *')]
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
    # the footer writes the channels out, not only as icon buttons
    ftext = pg.inner_text("footer")
    for want in ("+965 6589 4110", "hello@almuhallab-code.com"):
        check(S, f"the footer states {want}", want in ftext)
    check(S, "the footer maps the company and the services",
          pg.eval_on_selector_all(".fcols nav a", "n=>n.length") >= 10)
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
        const s = c.querySelector(':scope > .body > svg.scene');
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
          len({c["h"] for c in svc}) == 1 and 200 <= svc[0]["h"] <= 240, str([c["h"] for c in svc]))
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
      .filter(c => [...c.querySelectorAll(':scope > .body > svg.scene *')]
        .some(p => getComputedStyle(p).animationName !== 'none')).length)()""")
    check(S, "every service drawing animates", animated == 7, str(animated))

    # البحار ships gated on AGENT_URL: no URL, no button. Test the rule, not
    # today's value — the agent is live now, and a check that only passed while
    # the line was empty would have to be deleted the moment it was filled in.
    home_src = (ROOT / "index.html").read_text()
    agent_url = re.search(r'var AGENT_URL = "([^"]*)"', home_src).group(1)
    check(S, "البحار is revealed only for an https agent URL",
          'if (/^https:\\/\\//i.test(url)) { fab.href = url; fab.hidden = false; }' in home_src)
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
        document.querySelectorAll('summary, .btn, .channel, .top, nav.site a, .proj, h1, h2, h3').forEach(e => {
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
    xml = dp.inner_text("#xbrl-out")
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

    # Arabic in Cairo needs line-height >= 1.35 at display sizes or a damma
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
        check(S, f"{page}: Arabic display type clears the damma at 1.35",
              not tight, str(tight[:4]))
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

    # the company tab shows the company mark, not النوخذة's anchor
    home = (ROOT / "index.html").read_text()
    check(S, "the company favicon is the company mark, not the anchor",
          'href="favicon.svg"' in home and 'href="icon.svg"' not in home)
    fav = (ROOT / "favicon.svg").read_text()
    check(S, "the favicon file draws the >_ prompt",
          'stroke="#f2b24a"' in fav and fav.count("<path") == 2)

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
    # each tool is a stop on the portal's line, its way in under its own words
    pg.goto(f"{BASE}/nokhatha.html", wait_until="networkidle")
    pg.wait_for_timeout(300)
    edge = pg.eval_on_selector_all("#mcp-grid-home .card", """n => n.map(c => [c.querySelector('h3'), c.querySelector('p')]
        .map(e => Math.round(e.getBoundingClientRect().right)).join())""")
    check(S, "the four tools start on one edge, name and words alike",
          len(edge) == 4 and len(set(edge)) == 1 and len(set(edge[0].split(","))) == 1, str(edge))
    ends = pg.eval_on_selector_all("#mcp-grid-home .card .go", "n => n.map(e => Math.round(e.getBoundingClientRect().left))")
    check(S, "and each carries one arrow, at the far end of its row", len(ends) == 4 and len(set(ends)) == 1, str(ends))

    pg.goto(f"{BASE}/nokhatha.html#/pricing", wait_until="networkidle")
    pg.wait_for_timeout(300)
    txt = pg.inner_text("#page-pricing")
    check(S, "the subscription is stated as free", "مجاناً" in txt and "الاشتراك مجاني" in txt)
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
        pg.click('button[data-next="0"]'); pg.wait_for_timeout(150)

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
          "الأصول غير المتداولة" in pg.inner_text("#flow")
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
    xml = pg.inner_text("#xbrl-out")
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
    m = re.search(r"<startDate>([\d-]+)</startDate>", pg.inner_text("#xbrl-out"))
    start2 = m.group(1) if m else "?"
    check(S, "quarter ending 31 May starts 1 March (no month overflow)",
          start2 == "2026-03-01", f"start={start2}")

    # entity name is XML-escaped
    pg.fill('input[name="entity"]', 'A & B <script>"x"')
    pg.click("#xbrl-preview"); pg.wait_for_timeout(300)
    out = pg.inner_text("#xbrl-out")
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
        m = re.search(r"<startDate>([\d-]+)</startDate>", p.inner_text("#xbrl-out"))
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
        pg.click('button[data-next="0"]'); pg.wait_for_timeout(160)
    check(S, "status advances to delivered", "تم التسليم" in pg.inner_text("#del-orders"))
    check(S, "revenue counts only delivered orders",
          pg.inner_text("#s-revenue").replace(",", "") == "7.500",
          pg.inner_text("#s-revenue"))
    check(S, "delivered count is right", pg.inner_text("#s-done") == "1")
    check(S, "in-progress excludes delivered", pg.inner_text("#s-active") == "2",
          pg.inner_text("#s-active"))

    pg.click('button[data-cancel="1"]')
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
    """Every font weight the first screen renders must be preloaded.

    A weight that is only declared in the inline CSS cannot be discovered until
    the browser has parsed some 220 lines of it, so on a high-latency link each
    file starts a full round trip late and the text repaints in the fallback
    face first. Measured on a server delaying 150ms per request: with only
    cairo-400 preloaded the four files finished at 404ms; preloading the four
    the first screen uses brought that to 321ms. It saves no bytes — the same
    files are fetched either way."""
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
                // 600 has no file of its own: the 500 face serves that slot
                if (/[\u0600-\u06ff]/.test(n.data)) w.add(getComputedStyle(n.parentElement).fontWeight.replace('600', '500'));
                if (/[A-Za-z0-9]/.test(n.data)) w.add('latin'); }
              return [[...w], [...document.querySelectorAll('link[rel=preload][as=font]')].filter(l => !l.media || matchMedia(l.media).matches).map(l => l.href.match(/cairo-(\\w+)/)[1])]; }""")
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

    # ---- it flies the mark the company had when it was made, not a redrawn one ----
    sprite = (ROOT.parent / "design" / "old_sprite.svg").read_text()
    m = re.search(r'<symbol id="i-boum".*?</symbol>', sprite, re.S)
    check(S, "the film's mark is the company's own path from then, not a copy",
          bool(m) and m.group(0) in page)
    check(S, "the film uses the bundled Cairo, not a webfont CDN",
          "fonts/cairo-" in page and "fonts.googleapis" not in page)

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
          r["exportKeys"] == "couriers,exportedAt,orders,reports,safi,version",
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
          rt["dupInBatch"] == {"added": 1, "skipped": 1}, str(rt["dupInBatch"]))

    # and it is documented, or nobody can use it
    doc = ROOT / "docs" / "API.md"
    check(S, "the API is documented", doc.exists())
    if doc.exists():
        d = doc.read_text()
        for token in ("window.Nokhatha", "addHolding", "setOrderStatus",
                      "export", "import", "ok"):
            check(S, f"the docs cover {token}", token in d)


def social_checks(pg):
    """The centre is a reference desk. Its whole value is that every fact on it
    is the company's real one, so the checks are about truth, not arithmetic:
    the channels are the published ones, nothing claims a metric the page
    cannot measure, and the copy still says النوخذة is free."""
    S = "social"
    pg.goto(f"{BASE}/nizam.html#/social", wait_until="networkidle")
    check(S, "the التواصل tab opens from its own hash", pg.is_visible("#tab-social"))
    check(S, "its tab button is the selected one",
          pg.get_attribute('button[data-tab="social"]', "class") == "on")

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

    # Every asset row names the generator that draws it, so a stale asset is
    # traceable to the script that must be re-run.
    rows = pg.eval_on_selector_all("#soc-assets tr", "rs => rs.map(r => r.cells[3].innerText)")
    check(S, "every asset names its generator",
          len(rows) >= 5 and all(r.startswith("design/") for r in rows), str(rows))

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

    # النوخذة is four units over one data core, and the dashboard has to agree
    # with the company page's counter and with the plan's own feature list.
    # It listed three — المركز المالي, the tab that states the whole linkage,
    # was missing from UNITS while every other surface counted it.
    dash = pg.evaluate("""(() => ({
      cards: [...document.querySelectorAll('#mcp-grid-dash .unit h3')].map(h => h.textContent.trim()),
      open: [...document.querySelectorAll('#mcp-grid-dash a.unit')].map(a => a.getAttribute('href')),
      body: document.body.innerText
    }))()""")
    check(S, "the dashboard lists all four units", len(dash["cards"]) == 4, str(dash["cards"]))
    check(S, "المركز المالي is one of them",
          any("المركز المالي" in c for c in dash["cards"]), str(dash["cards"]))
    check(S, "the unit count matches the company page's counter",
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
    ctx.set_offline(False)
    pg.close()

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
              for (let e = document.querySelector('.card, .tiles .tile, form'); e; e = e.parentElement) {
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
        ("company", "index.html", 20, (390, 800, 1000, 1280), {
            "masthead": "header > *", "hero": ".hero h1", "crossing": ".turn",
            "section": "#own", "form and channels": ".reach", "footer": ".fcols > div"}),
        ("portal", "nokhatha.html", 20, (390, 800, 1280), {
            "masthead": "header > *", "claim and list": "#page-home > *", "section": "#page-home"}),
        ("tools", "nizam.html", 20, (390, 800, 1280), {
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
            want = phone if w <= 640 else (w - min(1020, w - 48)) / 2
            for name, edge in got.items():
                if edge is None or abs(edge[0] - want) > 1 or abs(edge[1] - (w - want)) > 1:
                    bad.append(f"{w}px {name} {edge}")
        check(S, f"{label}: masthead, hero, sections and footer share one content edge",
              not bad, "; ".join(bad[:8]))
    # beside the line there is a second edge, and every word next to it keeps to it
    off = []
    for w in (390, 800, 1280):
        c = br.new_context(viewport={"width": w, "height": 844}, locale="ar-KW", reduced_motion="reduce")
        p = c.new_page(); p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(300)
        got = p.evaluate("""() => { const out = {};
          document.querySelectorAll('.hero .lead, .start .stop, #services h2, #services h3, #why h2, .stats, #tech h2, .cloud, #contact h2, .qform .field.wide').forEach(e => {
            const s = getComputedStyle(e), r = Math.round(e.getBoundingClientRect().right - parseFloat(s.paddingRight)); (out[r] ??= []).push(e.className || e.tagName); });
          return out; }""")
        if len(got) != 1: off.append(f"{w}px {got}")
        c.close()
    check(S, "the words beside the line share one edge of their own", not off, " | ".join(off)[:400])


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

    # a total line must span its fieldset's full width — nothing shares its row
    shared = p.evaluate("""(() => {
      const out = [];
      document.querySelectorAll('#xbrl-form label.total').forEach(l => {
        const r = l.getBoundingClientRect();
        const fs = l.closest('fieldset').getBoundingClientRect();
        if (r.width < fs.width - 40) out.push(l.textContent.trim().slice(0, 20));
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

    # the footer's written channels are the fallback contact surface — on a
    # phone they must be real touch targets, not 12px text
    p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(1800)
    rows = p.eval_on_selector_all(".fcontact a", "n=>n.map(e=>e.getBoundingClientRect().height)")
    check(S, "footer contact rows meet the touch-target floor",
          len(rows) == 3 and all(h >= 44 for h in rows), str([round(h) for h in rows]))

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
    h = p.evaluate("[...document.querySelectorAll('.bar-actions > .btn, #services summary, .qform .end, .channel')].map(e => e.getBoundingClientRect().height)")
    check(S, "the stations and the actions meet the touch target", len(h) == 12 and min(h) >= 44, str([round(x) for x in h]))

    check(S, "on a phone every service starts closed", p.locator("#services details[open]").count() == 0)
    row = p.locator("#services details.row").first
    row.locator("summary").tap(); p.wait_for_timeout(500)
    row.locator("summary").tap(); p.wait_for_timeout(600)
    after = row.evaluate("""d => [d.open, getComputedStyle(d.querySelector('summary'), '::before').backgroundColor,
                                  getComputedStyle(d.querySelector('h3')).textDecorationLine]""")
    check(S, "a row tapped shut does not stay lit",
          after[0] is False and after[1] == "rgb(255, 255, 255)" and after[2] == "none", str(after))

    c.close()

def old_style_checks():
    """No style left behind (owner's request, 2026-12-22, «remove old css style»):
    a rule for markup that is gone, a token nothing reads, a font that is not
    shipped, a value written only to be overridden, a stylesheet of its own."""
    S = "old style"
    pages = PAGES + ["coming-soon.html", "404.html"] + [f"{s}/index.html" for s in SERVICES]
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
                         ("small_pages.py", "the small pages wear the same colours and type as the rest")):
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
    check(S, "no page, large or small, has a colour outside the palette", len(shipped) == 20 and not foreign, f"{len(shipped)} pages; " + " | ".join(foreign[:4]))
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
            p.evaluate("document.querySelectorAll('details.row').forEach(d => { d.removeAttribute('name'); d.open = true; })")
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

def route_checks(br):
    """Design C, «المسار» (chosen by the owner, 2026-12-22): one amber line from the
    idea to the button that sends it, and three shapes: a pill, a field, a station."""
    S = "route"
    pages = PAGES + ["coming-soon.html"] + [f"{s}/index.html" for s in SERVICES]
    css, bodies = {}, {}
    for f in pages:
        css[f] = re.sub(r"/\*.*?\*/", "", "\n".join(
            re.findall(r"<style>(.*?)</style>", (ROOT / f).read_text(), re.S)), flags=re.S)
        bodies[f] = [re.sub(r"\s+", " ", b).strip(" ;") for b in re.findall(r"\{([^{}]*)\}", css[f])
                     if "border-radius: var(--round)" in b or "border: var(--line) solid var(--edge)" in b]
    check(S, "the shape recipe is the same on every page",
          all(len(b) == 2 for b in bodies.values()) and len({tuple(b) for b in bodies.values()}) == 1,
          str({f: len(b) for f, b in bodies.items()}))
    odd = [f"{f}: {v.strip()}" for f in pages for v in re.findall(r"border-radius:([^;}]*)", css[f])
           if v.strip() not in ("var(--round)", "50%", "inherit", "4px", "8px", "14px", "20px")]
    check(S, "corners come in the design's own sizes", not odd, " | ".join(odd))
    cut = [f for f in pages if "polygon(" in css[f] or "--cut" in css[f]]
    check(S, "no cut corner is left from the old design", not cut, str(cut))

    # The line is drawn in pieces: legs, corners, a crossing, four branches. Whether
    # they meet is a question for the pixels. From the middle of the first station,
    # walk over amber and ink only: every station and the last button must be reached
    WALK = """async ([src, from, to]) => {
      const i = new Image(); i.src = src; await i.decode();
      const k = document.createElement('canvas'); k.width = i.width; k.height = i.height;
      const x = k.getContext('2d', {willReadFrequently: true}); x.drawImage(i, 0, 0);
      const d = x.getImageData(0, 0, k.width, k.height).data, W = k.width, H = k.height, seen = new Uint8Array(W * H);
      const on = p => { const r = d[p * 4], g = d[p * 4 + 1], b = d[p * 4 + 2];
        return (r > 200 && g > 130 && g < 215 && b < 150) || (r < 90 && g < 90 && b < 90); };
      const q = [Math.round(from[1]) * W + Math.round(from[0])]; seen[q[0]] = 1;
      while (q.length) { const p = q.pop(), a = p % W;
        for (const n of [a ? p - 1 : -1, a < W - 1 ? p + 1 : -1, p - W, p + W])
          if (n >= 0 && n < W * H && !seen[n] && on(n)) { seen[n] = 1; q.push(n); } }
      return to.filter(([, px, py]) => !seen[Math.round(py) * W + Math.round(px)]).map(t => t[0]); }"""
    broken, stops, over = [], 0, []
    for w in (320, 390, 800, 1280):
        c = br.new_context(viewport={"width": w, "height": 900}, locale="ar-KW", reduced_motion="reduce")
        p, lab = c.new_page(), c.new_page()
        for url in ("index.html", quote(SERVICES[0]) + "/"):
            p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(150)
            if url == "index.html":
                # a row that is open stretches its own piece of the line
                p.evaluate("document.getElementById('svc-ai').open = true; document.getElementById('callfab').hidden = true")
                hit = p.evaluate("""() => { const out = [], box = e => e.getBoundingClientRect();
                  const right = box(document.querySelector('.branch')).right, lines = [[right - 26, right - 18, 0, 1e6, null],
                    ...[...document.querySelectorAll('.drop')].map(d => [box(d).left, box(d).right, box(d).top, box(d).bottom + 11, d.parentElement])];
                  document.querySelectorAll('.proj h3, .proj p, .proj .dom').forEach(e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect();
                    if (r.left < 4 || lines.some(([l, t, a, b, own]) => own !== e.parentElement && r.right > l - 1 && r.left < t + 1 && r.bottom > a && r.top < b)) out.push(e.textContent); });
                  return out; }""")
                if hit: over.append(f"{w}px {hit}")
            pts = p.evaluate("""() => {
              // where a ring's stroke is: two pixels in from its top
              const ring = (e, ps, name) => { const s = getComputedStyle(e, ps), r = e.getBoundingClientRect(), w = parseFloat(s.width);
                return [name, r.left + parseFloat(s.left) + w / 2, r.top + scrollY + parseFloat(s.top) + parseFloat(s.marginTop) + 2]; };
              const out = [...document.querySelectorAll('main summary.stop, main li.stop')].map(e => ring(e, '::before', e.textContent.trim().slice(0, 16)));
              document.querySelectorAll('.proj').forEach(e => out.push(ring(e, '::after', e.querySelector('h3').textContent)));
              const b = document.querySelector('main .leg.last .btn').getBoundingClientRect();
              out.push(['the button', b.left + 40, b.top + scrollY + 8]);
              const f = ring(document.querySelector('.start .stop'), '::before', 'start'); f[2] += 12; return [f, out]; }""")
            stops = max(stops, len(pts[1]))
            shot = "data:image/png;base64," + base64.b64encode(p.screenshot(full_page=True)).decode()
            missed = lab.evaluate(WALK, [shot, pts[0][1:], pts[1]])
            if missed: broken.append(f"{w}px {unquote(url)}: {missed}")
        c.close()
    check(S, "one unbroken line joins the idea, every station, every project and the button",
          stops == 19 and not broken, " | ".join(broken) or f"{stops} stops")

    check(S, "no project's name or address sits on a neighbour's branch", not over, " | ".join(over))

    # at an iPhone's sharpness a bend must have no step in it: down each branch the
    # line's inner edge may slide, never jump
    c = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3, locale="ar-KW", reduced_motion="reduce")
    p, lab = c.new_page(), c.new_page()
    p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(200)
    p.evaluate("document.getElementById('callfab').hidden = true")
    p.locator(".branch").evaluate("e => e.scrollIntoView({block: 'center', behavior: 'instant'})"); p.wait_for_timeout(150)
    jumps = []
    for k in p.evaluate("[...document.querySelectorAll('.proj .knee')].map(e => { const r = e.getBoundingClientRect(); return [r.left + 18, r.top + 40]; })"):
        shot = p.screenshot(clip={"x": k[0], "y": k[1], "width": 22, "height": 18})
        jumps.append(lab.evaluate("""async src => { const i = new Image(); i.src = src; await i.decode();
          const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const x = k.getContext('2d'); x.drawImage(i, 0, 0);
          const d = x.getImageData(0, 0, k.width, k.height).data; let last = null, worst = 0;
          for (let y = 0; y < k.height; y++) { let e = 0; while (e < k.width && d[(y * k.width + e) * 4 + 2] > 165) e++;
            if (last !== null) worst = Math.max(worst, Math.abs(e - last)); last = e; } return worst; }""",
          "data:image/png;base64," + base64.b64encode(shot).decode()))
    check(S, "the line bends without a step in it", len(jumps) == 4 and max(jumps) <= 2, f"{jumps} device pixels")
    c.close()

    c = br.new_context(viewport={"width": 390, "height": 844}, locale="ar-KW")
    p = c.new_page(); p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(300)
    # the line follows the reader: some of it amber at the top, all of it at the foot
    far, hues = [], []
    for frac in (0, .5, 1):
        p.evaluate("f => scrollTo({top: (document.documentElement.scrollHeight - innerHeight) * f, behavior: 'instant'})", frac); p.wait_for_timeout(150)
        far.append(p.evaluate("(L => L.reduce((s, e) => s + e.offsetHeight * parseFloat(e.style.getPropertyValue('--go')), 0) / L.reduce((s, e) => s + e.offsetHeight, 0))([...document.querySelectorAll('main .leg, .hero .leg')])"))
        p.evaluate("document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} })")
        hues.append(p.evaluate("[...new Set([...document.querySelectorAll('.branch .knee, .branch .drop, .branch .bar-line')].map(e => getComputedStyle(e).color))]"))
    check(S, "the line fills as the page is read, and is whole at its foot",
          0 < far[0] < .4 < far[1] < .9 and far[2] == 1, str([round(x, 2) for x in far]))
    # the crossing was grey and its four branches amber: the bend inside each was missed
    check(S, "a crossing not reached yet is grey in every piece, and amber once it is",
          hues[0] == ["rgb(223, 226, 230)"] and hues[2] == ["rgb(242, 178, 74)"], str(hues))
    c.close()

    c = br.new_context(viewport={"width": 1280, "height": 900}, locale="ar-KW", reduced_motion="reduce")
    p = c.new_page()
    p.goto(f"{BASE}/nokhatha.html#/register", wait_until="networkidle"); p.wait_for_timeout(250)
    cta = p.evaluate("""(() => { const a = document.querySelector('nav.site a.btn.primary');
      return [a.classList.contains('active'), getComputedStyle(a).backgroundColor, getComputedStyle(a).color]; })()""")
    # the current page's fill used to land on the call to action: black words on dark grey
    check(S, "the portal's call to action keeps its amber on its own page",
          cta == [True, "rgb(242, 178, 74)", "rgb(0, 0, 0)"], str(cta))

    # focus is proved by pixels, not by a rule that might be overridden
    p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(250)
    quiet = []
    for sel in ("#q-name", "#q-type", "#q-msg", ".channel", "a.proj", "#services summary", ".qform .end",
                "nav.site a", ".base .top"):
        el = p.locator(sel).first
        el.evaluate("e => e.scrollIntoView({block: 'center', behavior: 'instant'})"); p.wait_for_timeout(60)
        b = el.bounding_box(); box = {"x": max(0, b["x"] - 6), "y": max(0, b["y"] - 6), "width": b["width"] + 12, "height": b["height"] + 12}
        p.evaluate("document.activeElement.blur()"); before = p.screenshot(clip=box)
        el.focus(); p.keyboard.press("Shift+Tab"); p.keyboard.press("Tab"); p.wait_for_timeout(60)
        if not el.evaluate("e => e === document.activeElement") or p.screenshot(clip=box) == before:
            quiet.append(sel)
    check(S, "keyboard focus shows on every kind of shape", not quiet, ", ".join(quiet))

    # the tools draw with the same line: a share against its cost, to one scale
    p.goto(f"{BASE}/nizam.html"); p.evaluate("""() => { localStorage.setItem('nokhatha-safi-v1', JSON.stringify([
      {ticker: 'NBK', name: 'NBK', qty: 1000, cost: 500, price: 560}, {ticker: 'ZAIN', name: 'ZAIN', qty: 1000, cost: 500, price: 380},
      {ticker: 'KFH', name: 'KFH', qty: 1000, cost: 500, price: 500}]));
      localStorage.setItem('nokhatha-delivery-orders-v1', JSON.stringify([{id: 'N-1', customer: 'أ', phone: '55550000', address: 'أ', items: 'أ', amount: 8.5, status: 3, courier: ''}])); }""")
    p.goto(f"{BASE}/nizam.html#/position"); p.reload(); p.wait_for_timeout(250)
    axis = p.evaluate("""() => [...document.querySelectorAll('.held')].map(h => { const a = h.querySelector('.axis').getBoundingClientRect(),
      c = h.querySelector('circle').getBoundingClientRect(); return [h.querySelector('.pl').textContent,
        Math.round(((c.left + c.right) / 2 - a.left) / a.width * 100)]; })""")
    check(S, "a gain runs left of the cost and a loss right, to one scale, and break-even stays on it",
          axis == [["−120.000", 89], ["+60.000", 31], ["0.000", 50]], str(axis))
    total = p.evaluate("() => ['p-value', 'p-revenue', 'p-net'].map(i => Number(document.getElementById(i).textContent.replace(/,/g, '')))")
    check(S, "the two lines meet in their sum", abs(total[0] + total[1] - total[2]) < 1e-9 and total[:2] == [1440, 8.5], str(total))
    c.close()

def topbar_checks(br):
    """The bar (owner's request, 2026-12-22, «improve topbar ux ui»): one line at every
    width, it says where the reader is, and the phone's menu is the page's own line."""
    S = "top bar"
    FIT = """() => { const h = document.querySelector('header'), out = [], seen = e => e.checkVisibility() && e.getBoundingClientRect().width;
      const it = [...h.querySelectorAll('.brand, nav.site > a, nav.site > button, .bar-actions > .btn, .menu > summary')].filter(seen).map(e => [e.textContent.trim().slice(0, 12) || 'menu', e.getBoundingClientRect(), e]);
      it.forEach(([n, r, e], i) => { if (r.left < -17 || r.right > innerWidth + 17) out.push(n + ' is off the bar');
        if (!e.matches('.brand') && r.height > 50) out.push(n + ' wraps');
        it.slice(i + 1).forEach(([m, q]) => { if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 17 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2) out.push(n + ' over ' + m); }); });
      return out; }"""
    c = br.new_context(viewport={"width": 1280, "height": 700}, locale="ar-KW", reduced_motion="reduce")
    p, bad, seen = c.new_page(), [], 0
    for url, lang in [("index.html", "ar"), ("nokhatha.html", "ar"), ("nizam.html", "ar")] + [(quote(s) + "/", l) for s in SERVICES for l in ("ar", "en")]:
        p.goto(f"{BASE}/{url}", wait_until="load"); p.evaluate("l => localStorage.setItem('alm-lang', l)", lang); p.reload(wait_until="load")
        for w in (320, 360, 390, 640, 641, 680, 740, 800, 900, 1280):
            p.set_viewport_size({"width": w, "height": 700}); p.wait_for_timeout(20); seen += 1
            bad += [f"{unquote(url)} {lang} {w}px: {x}" for x in p.evaluate(FIT)]
    check(S, "the bar is one line at every width, in both languages", seen == 110 and not bad, " | ".join(bad[:4]))
    p.evaluate("localStorage.removeItem('alm-lang')")

    p.set_viewport_size({"width": 1280, "height": 800}); p.goto(f"{BASE}/index.html", wait_until="networkidle")
    HERE = """() => [...document.querySelectorAll('nav.site a')].filter(a => new DOMMatrix(getComputedStyle(a, '::after').transform).a === 1).map(a => a.textContent.trim())"""
    trail = []
    for sel in (None, "#services", "#process", "#work"):
        p.evaluate("s => scrollTo({top: s ? document.querySelector(s).getBoundingClientRect().top + scrollY - 120 : 0, behavior: 'instant'})", sel); p.wait_for_timeout(120)
        trail.append(p.evaluate(HERE))
    check(S, "a dot under its name marks the section being read", trail == [[], ["خدماتنا"], ["كيف نعمل"], ["أعمالنا"]], str(trail))
    c.close()

    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", reduced_motion="reduce")
    p = c.new_page(); p.goto(f"{BASE}/index.html", wait_until="networkidle")
    p.evaluate("scrollTo({top: document.querySelector('#process').getBoundingClientRect().top + scrollY - 100, behavior: 'instant'})"); p.wait_for_timeout(150)
    p.locator(".menu > summary").click(); p.wait_for_timeout(200)
    m = p.evaluate("""() => { const box = e => e.getBoundingClientRect(), leg = document.querySelector('.menu .leg'), l = box(leg), s = getComputedStyle(leg, '::after'), b = box(leg.querySelector('.end'));
      const stops = [...leg.querySelectorAll('.stop')], mid = e => { const r = box(e), q = getComputedStyle(e, '::before'); return r.left + parseFloat(q.left) + 11; };
      return {icon: box([...document.querySelectorAll('.menu > summary .ic')].find(e => e.checkVisibility())).left, x: l.left + parseFloat(s.left) + 4, xs: stops.map(mid), from: l.top + parseFloat(s.top), first: box(stops[0]).top + box(stops[0]).height / 2,
        to: l.bottom - parseFloat(s.bottom), end: [b.top, b.bottom], here: stops.filter(e => getComputedStyle(e, '::before').backgroundColor === 'rgb(242, 178, 74)').map(e => e.firstChild.textContent.trim()), low: b.bottom}; }""")
    check(S, "the menu is the line: every station on it, and it runs into the button",
          len(m["xs"]) == 5 and all(abs(x - m["x"]) < 1 for x in m["xs"]) and abs(m["from"] - m["first"]) < 1.5
          and m["end"][0] < m["to"] < m["end"][1] and m["low"] < 844, str(m))
    check(S, "the menu fills the station the reader is at", m["here"] == ["كيف نعمل"], str(m["here"]))
    # its lines begin 4 of its 24 units in from its box, and it is the lines that are seen
    check(S, "the menu's icon ends on the page's own edge", abs(m["icon"] + 4 * 28 / 24 - 20) <= 1.5, f'{m["icon"]}px')
    clear = {}
    for w in (320, 360, 390, 430):
        p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(120)
        clear[w] = p.evaluate("Math.round(document.querySelector('.brand .logo').getBoundingClientRect().left - document.querySelector('.bar-actions .btn').getBoundingClientRect().right)")
    check(S, "the phone's button stands clear of the logo", min(clear.values()) >= 8, str(clear))
    c.close()
    back = {f: re.findall(r'<a class="brand" href="([^"]+)"', (ROOT / f).read_text()) for f in ("nizam.html", "admin.html")}
    check(S, "the tools' and the console's mark leads back to the portal", all(v == ["nokhatha.html"] for v in back.values()), str(back))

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

    # ── the tab line
    c = br.new_context(viewport={"width": 390, "height": 844}, locale="ar-KW", reduced_motion="reduce"); p = c.new_page()
    p.goto(f"{BASE}/nizam.html"); p.evaluate(seed); p.reload(); p.wait_for_timeout(200)
    off, tight = [], []
    for w in (320, 360, 390, 1280):
        p.set_viewport_size({"width": w, "height": 844})
        for i in range(5):
            p.locator("nav.tabs button").nth(i).click(); p.wait_for_timeout(40)
            d, edge, gap = p.evaluate("""() => { const n = document.querySelector('nav.tabs'), r = n.getBoundingClientRect(), b = n.querySelector('.on').getBoundingClientRect();
              const ink = [...n.children].map(e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); });
              return [Math.abs(r.right - parseFloat(getComputedStyle(n, '::after').right) - (b.left + b.width / 2)), innerWidth - ink[0].right, Math.min(...ink.slice(1).map((q, k) => ink[k].left - q.right))]; }""")
            if d > 1: off.append(f"{w}px tab {i}: {d:.0f}px")
            if edge < 7.5 or gap < 5: tight.append(f"{w}px tab {i}: edge {edge:.0f}, gap {gap:.0f}")
    check(S, "the black station stops on the tab that was pressed", not off, " | ".join(off[:4]))
    check(S, "a tab's name is clear of the screen's edge and of its neighbour", not tight, " | ".join(tight[:4]))
    held = {}
    for name, w, h in (("phone", 390, 844), ("phone on its side", 844, 390), ("desktop", 1280, 700)):
        p.set_viewport_size({"width": w, "height": h}); p.locator("nav.tabs button").nth(0).click(); p.wait_for_timeout(80); p.evaluate("scrollTo({top: 400, behavior: 'instant'})"); p.wait_for_timeout(80)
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
    # how tall is the ink at each end of a field: a minus is a sliver, a digit is not
    ENDS = """async src => { const i = new Image(); i.src = src; await i.decode(); const k = document.createElement('canvas'), W = k.width = i.width, H = k.height = i.height, x = k.getContext('2d'); x.drawImage(i, 0, 0);
      const d = x.getImageData(0, 0, W, H).data, tall = []; let run = null;
      for (let c = 6; c < W - 6; c++) { let a = -1, b = -1; for (let r = 6; r < H - 6; r++) if (d[(r * W + c) * 4] < 170) { if (a < 0) a = r; b = r; }
        if (a < 0) { if (run) tall.push(run[1] - run[0] + 1); run = null; } else run = run ? [Math.min(run[0], a), Math.max(run[1], b)] : [a, b]; }
      return [tall[0], tall[tall.length - 1]]; }"""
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
            first, last = p.evaluate(ENDS, "data:image/png;base64," + base64.b64encode(f.screenshot()).decode())
            if first > last - 2: behind.append(f"{name}: the sign is behind the figure ({first}px, then {last}px)")
    p.evaluate("localStorage.removeItem('nokhatha-xbrl-draft-v1')")
    check(S, "a minus stands before its figure, in a field and in a sentence, and so does a phone number's plus", not behind, " | ".join(behind[:4]))
    check(S, "no line opens with a dash or a dot", not opens, " | ".join(opens[:4]))

    # ── a line drawn in pieces shows no joints at the pixel ratios of laptops (1.25, 1.5) and of many Android
    # phones (2.625): four pale hairlines crossed the tabs' line, and one the first corner of the company page
    SEAM = """async ([src, dpr]) => { const i = new Image(); i.src = src; await i.decode(); const k = document.createElement('canvas'), W = k.width = i.width, H = k.height = i.height, x = k.getContext('2d'); x.drawImage(i, 0, 0);
      const d = x.getImageData(0, 0, W, H).data, off = (a, b) => { const o = (b * W + a) * 4; return Math.abs(d[o] - 242) + Math.abs(d[o + 1] - 178) + Math.abs(d[o + 2] - 74); }; let seams = 0, amber = 0;
      for (const turn of [0, 1]) { const at = (a, b) => turn ? off(b, a) : off(a, b), A = turn ? H : W, B = turn ? W : H;
        for (let b = 2; b < B - 2; b++) { let run = 0; for (let a = 0; a <= A; a++) { if (a < A && at(a, b) < 12) amber++;
          if (a < A && at(a, b) > 16 && at(a, b - 2) < 12 && at(a, b + 2) < 12) run++; else { if (run >= 5 * dpr) seams++; run = 0; } } } }
      return [seams, amber]; }"""
    # and between two stations every row of the picture is one colour from end to end: pieces laid over
    # each other hide the gap, but paint their half-covered edge twice and leave a tick instead
    EVEN = """async ([src, mid, dpr]) => { const i = new Image(); i.src = src; await i.decode(); const k = document.createElement('canvas'), W = k.width = i.width; k.height = i.height; const x = k.getContext('2d'); x.drawImage(i, 0, 0);
      const d = new Uint32Array(x.getImageData(0, 0, W, i.height).data.buffer); mid.sort((a, b) => a - b); let odd = 0;
      for (let g = 1; g < mid.length; g++) { const a = Math.round((mid[g - 1] + 14) * dpr), b = Math.round((mid[g] - 14) * dpr);
        for (let r = Math.round(12 * dpr); r < 44 * dpr; r++) for (let c = a + 1; c < b; c++) if (d[r * W + c] !== d[r * W + a]) { odd++; break; } } return odd; }"""
    joints, least = [], []
    for dpr, w in ((1.25, 1280), (1.5, 1366), (2.625, 412)):
        d = br.new_context(viewport={"width": w, "height": 844}, device_scale_factor=dpr, reduced_motion="reduce", locale="ar-KW", service_workers="block"); q = d.new_page()
        for url, part in (("nizam.html#/xbrl", "nav.tabs"), ("index.html", "main .turn"), ("index.html", "main .branch")):
            q.goto(f"{BASE}/{url}"); q.wait_for_timeout(120); r = q.locator(part).first.evaluate("e => { const r = e.getBoundingClientRect(); return [r.top + scrollY, r.height]; }")
            shot = q.screenshot(full_page=part != "nav.tabs", clip={"x": 0, "y": max(0, r[0] - 10), "width": w, "height": r[1] + (10 if part == "nav.tabs" else 20)})
            seams, amber = q.evaluate(SEAM, ["data:image/png;base64," + base64.b64encode(shot).decode(), dpr]); least.append(amber)
            if seams: joints.append(f"{part} at {dpr}x: {seams}")
            if part == "nav.tabs":
                mid = q.locator("nav.tabs button").evaluate_all("l => l.map(e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; })")
                odd = q.evaluate(EVEN, ["data:image/png;base64," + base64.b64encode(shot).decode(), mid, dpr])
                if odd: joints.append(f"{part} at {dpr}x: {odd} uneven rows")
        d.close()
    check(S, "a line drawn in pieces shows no joints, on a laptop's screen or an Android phone's", not joints and min(least) > 900, f"{joints} {least}")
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

    # ── a service page starts where the company page does, and uses the width it has
    gap = {}
    for w in (390, 1280):
        p.set_viewport_size({"width": w, "height": 900})
        for url in ("index.html", quote(SERVICES[0]) + "/"):
            p.goto(f"{BASE}/{url}", wait_until="load"); gap[w, url[:5]] = p.evaluate("(document.querySelector('main h2').getBoundingClientRect().top - document.querySelector('.start .stop').getBoundingClientRect().bottom)")
    check(S, "the first heading stands as far below «فكرتك» on a service page as at home",
          all(abs(gap[w, "index"] - gap[w, quote(SERVICES[0])[:5]]) < 2 for w in (390, 1280)), str(gap))
    beside = []
    for s in SERVICES:
        p.goto(f"{BASE}/{quote(s)}/", wait_until="load")
        a, b = [p.locator(x).first.bounding_box() for x in (".what .stops", ".what > .scene, .what > .chat")]
        if not (b["x"] + b["width"] < a["x"] and abs(a["y"] - b["y"]) < 40): beside.append(s)
    check(S, "on a wide screen the drawing stands beside its list, not over it", not beside, str(beside))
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
      const rgb = s => { const m = (s || '').match(/^rgba?\(([^)]+)\)/); if (!m) return null;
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
    p.evaluate("document.querySelectorAll('details.row').forEach(d => { d.removeAttribute('name'); d.open = true; })")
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
              + ' ' + ((e.querySelector('.now') || e).textContent))""")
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
          sorted(looks) == ["status off 0 ملغي", "track 0 جديد", "track 1 قيد التحضير", "track 2 في الطريق", "track 3 تم التسليم"], str(looks))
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

    # an English phone: every message must still be the site's own Arabic one
    go("nokhatha.html#/register")
    p.tap("#form-register button[type=submit]")
    empty = wrong("#form-register")
    check(S, "an empty sign-up names all three fields, in Arabic, under each",
          [n for n, _ in empty] == ["name", "email", "password"] and all(t == "هذا الحقل مطلوب" for _, t in empty), str(empty))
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
    zero = p.eval_on_selector("#p-pl", "e=>[e.textContent, e.closest('b').className]")
    check(S, "an empty portfolio shows neither a gain nor a loss", zero == ["0.000", ""], str(zero))
    check(S, "an empty system says where to begin", p.is_visible("#pos-start a[href='#/safi']"))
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
    p.tap("button[data-next='0']"); p.wait_for_timeout(60); moved = store("nokhatha-delivery-orders-v1")[0]["status"]
    p.tap("#toast button"); p.wait_for_timeout(60); undone = store("nokhatha-delivery-orders-v1")[0]["status"]
    p.tap("button[data-cancel='0']"); p.wait_for_timeout(60); cancelled = store("nokhatha-delivery-orders-v1")[0]["status"]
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
    p.fill("#xbrl-form [name=entity]", "شركة المهلب"); p.fill("#xbrl-form [name=cash]", "5000")
    p.select_option("#xbrl-form [name=legal]", "kscc"); p.wait_for_timeout(450)
    go("nizam.html#/xbrl")
    kept = p.eval_on_selector("#xbrl-form", "f=>[f.entity.value, f.cash.value, f.legal.value, f.currentAssets.value]")
    check(S, "a filing left half done is there on return, totals and all",
          kept == ["شركة المهلب", "5000", "kscc", "5,000.000"], str(kept))
    p.locator("#xbrl-validate").tap(); p.locator("button[data-goto=capital]").tap(); p.wait_for_timeout(150)
    spot = p.eval_on_selector("#xbrl-form [name=capital]", "e=>[document.activeElement === e, e.getBoundingClientRect().top > 80 && e.getBoundingClientRect().bottom < 770]")
    check(S, "a finding leads to the field it is about", spot == [True, True], str(spot))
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
    check(S, "the dashboard's figures are the tools' own",
          p.is_visible("#mcp-grid-dash") and len(line) == 4 and f"{want['netWorth']:,.3f}" in line[0] and f"{want['portfolio']['value']:,.3f}" in line[1]
          and line[2].startswith("1 قيد التنفيذ") and "تقرير واحد" in line[3], str(line))
    p.evaluate("""() => { localStorage.setItem('nokhatha-safi-v1', JSON.stringify([{ticker: '<img src=x>', qty: '<b>', price: 'Infinity'}, null, 7]));
      localStorage.setItem('nokhatha-delivery-orders-v1', '{"a":1}'); localStorage.setItem('nokhatha-xbrl-reports-v1', 'not json'); }""")
    go("nokhatha.html#/dashboard")
    check(S, "tampered records neither break the dashboard nor reach it as markup",
          p.locator("#mcp-grid-dash a.unit").count() == 4 and p.locator("#mcp-grid-dash img").count() == 0
          and "NaN" not in p.inner_text("#mcp-grid-dash"))
    check(S, "none of this raised an error", not errs, str(errs[:2]))
    c.close()

def journey_checks(br):
    """What a visitor does on the company page: find a section on a phone, open
    one service from a link, ask for it, send it. Every step is driven."""
    S = "journey"
    c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                       locale="ar-KW", reduced_motion="reduce")
    p = c.new_page()
    p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(300)

    bar = {}
    for w in (320, 360, 390):
        p.set_viewport_size({"width": w, "height": 844}); p.wait_for_timeout(80)
        bar[w] = p.evaluate("""(() => {
          const b = ['header .logo', '.bar-actions .btn', '.menu summary'].map(q =>
            document.querySelector(q).getBoundingClientRect());
          return b[0].left >= b[1].right && b[1].left >= b[2].right && b[2].left >= 0
            && b[1].height <= 56 && document.documentElement.scrollWidth === innerWidth; })()""")
    check(S, "the phone bar holds logo, action and menu on one line", all(bar.values()), str(bar))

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
    for href, name in links:
        p.locator(f"footer a[href='{href}']").tap(); p.wait_for_timeout(120)
        got = p.evaluate("""[...document.querySelectorAll('#services details[open]')].map(d =>
          ['#' + d.id, d.querySelector('h3').textContent, Math.round(d.getBoundingClientRect().top)])""")
        if len(got) != 1 or got[0][:2] != [href, name] or not 60 <= got[0][2] <= 120:
            wrong.append(f"{name}: {got}")
    check(S, "each footer service link opens that service, on screen",
          len(links) == 7 and not wrong, " | ".join(wrong) or f"{len(links)} links")

    # asked for from inside a service, the form already knows which one
    p.evaluate("window.__sent = null; window.open = u => { window.__sent = u; }")
    kinds = []
    for i in range(p.locator("#services .ask").count()):
        d = p.locator("#services details").nth(i)
        d.evaluate("e => { e.open = true; }")
        want = d.locator(".ask").get_attribute("data-type")
        d.locator(".ask").tap(); p.wait_for_timeout(60)
        kinds.append((want, p.input_value("#q-type")))
    check(S, "ordering from a service fills in the project type",
          len(kinds) == 7 and len({k for k, _ in kinds}) == 7 and all(a == b for a, b in kinds), str(kinds))
    p.fill("#q-name", "اختبار الموقع"); p.fill("#q-msg", "مشروع تجريبي للاختبار الآلي فقط.")
    p.tap(".qform .end"); p.wait_for_timeout(700)
    sent = unquote(p.evaluate("window.__sent") or "")
    check(S, "the form sends without an email, and does not print an empty one",
          "نوع المشروع: لعبة" in sent and "البريد" not in sent, sent)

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
    said, cards = p.evaluate("() => [document.querySelector('#own .sub').textContent, document.querySelectorAll('#own .proj').length]")
    check(S, "the number of projects said is the number shown", "أربعة" in said and cards == 4, f"{said!r} · {cards} projects")
    check(S, "the form does not choose a project type for the visitor",
          p.input_value("#q-type") == "لم أحدد بعد", p.input_value("#q-type"))
    beside = p.evaluate("""() => [...document.querySelectorAll('#services summary')].filter(s => {
      const h = s.querySelector('h3').getBoundingClientRect(), e = s.querySelector('small').getBoundingClientRect();
      return e.top < h.bottom - 2 || Math.abs(e.right - h.right) > 1; }).length""")
    check(S, "on a phone a service's English name sits under its Arabic one", beside == 0, f"{beside} beside it")
    c.close()

    # one distance between sections. A phone had three: 72, 56 and 40px
    uneven = []
    for w, want in ((390, 56), (1280, 80)):
        c, p = open_at(w, "index.html", False)
        # each section keeps its distance inside itself, so the line runs through it unbroken
        gaps = p.evaluate("""() => [...document.querySelectorAll('main .block')].map(b =>
          Math.round(b.querySelector('h2.section').getBoundingClientRect().top - b.getBoundingClientRect().top))""")
        if len(gaps) != 5 or any(abs(g - want) > 1 for g in gaps): uneven.append(f"{w}px wants {want}: {gaps}")
        c.close()
    check(S, "every section starts the same distance below the last", not uneven, " | ".join(uneven))

    c, p = open_at(1280, "nokhatha.html", False)
    cards = p.evaluate("""() => [...document.querySelectorAll('#mcp-grid-home .card')].map(e =>
      [e.getAttribute('href'), Math.round(e.querySelector('p').getBoundingClientRect().right)])""")
    check(S, "each service on the portal opens its own tool",
          [h for h, _ in cards] == [f"nizam.html#/{t}" for t in ("position", "safi", "delivery", "xbrl")], str(cards))
    check(S, "the portal's four descriptions start on one edge",
          len(cards) == 4 and len({y for _, y in cards}) == 1, str([y for _, y in cards]))
    c.close()

    # the figures fill their row, and a list of orders reads down in columns
    gaps, ragged = [], []
    for w in (390, 768, 1280):
        for tab in ("safi", "delivery"):
            c, p = open_at(w, f"nizam.html#/{tab}")
            free = p.evaluate("""() => { const g = document.querySelector('.tab.on .tiles'), box = g.getBoundingClientRect();
              const rows = {}; [...g.children].forEach(e => { const r = e.getBoundingClientRect();
                rows[Math.round(r.top)] = Math.min(rows[Math.round(r.top)] ?? 1e9, r.left); });
              return Object.values(rows).map(l => Math.round(l - box.left)); }""")
            if not free or max(free) > 1: gaps.append(f"{w}px {tab} {free}")
            if tab == "delivery":
                cols = p.evaluate("""() => { const o = [...document.querySelectorAll('.order')];
                  const at = (s, k) => new Set(o.map(e => Math.round(e.querySelector(s).getBoundingClientRect()[k]))).size;
                  return [o.length, at('.amount', innerWidth > 900 ? 'right' : 'left'), at('.track, .status', 'right'),
                          document.querySelectorAll('.who > span:not(:has(a))').length]; }""")
                if cols != [4, 1, 1, 3]: ragged.append(f"{w}px {cols}")
            c.close()
    check(S, "a row of figures leaves no empty place", not gaps, " | ".join(gaps))
    check(S, "amounts and states line up from order to order", not ragged, " | ".join(ragged))

    # an iPhone: held sideways its notch takes 59px off each side; in the installed
    # app the clock takes 59 off the top. Nothing with words or a control goes there
    hidden = []
    urls = ["index.html", "nokhatha.html", "nizam.html#/delivery", quote(SERVICES[0]) + "/"]
    for w, h, cut in ((852, 393, {"left": 59, "right": 59}), (393, 852, {"top": 59, "bottom": 34})):
        for url in urls:
            c, p = open_at(w, url)
            c.new_cdp_session(p).send("Emulation.setSafeAreaInsetsOverride", {"insets": cut}); p.set_viewport_size({"width": w, "height": h}); p.wait_for_timeout(200)
            n = p.evaluate("""([side, top]) => [...document.querySelectorAll('header *, main *, .hero *, footer *, nav.tabs *')].filter(e => {
              if (!e.getBoundingClientRect().height || e.closest('details:not([open]) > :not(summary)')) return false;
              const t = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
              if (!t.length && !e.matches('img, input, select, textarea, .btn')) return false;
              const g = document.createRange(); t.length ? g.selectNodeContents(e) : g.selectNode(e); const r = g.getBoundingClientRect();
              return r.left < side - 1 || r.right > innerWidth - side + 1 || (e.closest('header') && r.top < top); }).length""",
              [cut.get("left", 0), cut.get("top", 0)])
            if n: hidden.append(f"{w}px {unquote(url)}: {n}")
            c.close()
    check(S, "nothing sits under an iPhone's notch or its clock", not hidden, " | ".join(hidden))

    # small text comes in four sizes, and no screen invents another (a tool's big
    # figures grow with the screen, so they are not asked, and a phone's tabs are 12px)
    odd = []
    for url in urls + ["nizam.html#/safi", "nizam.html#/xbrl", "nizam.html#/social", "nokhatha.html#/register", "nokhatha.html#/pricing"]:
        c, p = open_at(390, url)
        got = p.evaluate("""() => [...new Set([...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().height && !e.closest('nav.tabs')
          && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => parseFloat(getComputedStyle(e).fontSize)))]""")
        off = [x for x in got if x < 21 and x not in (13, 15, 17, 19)]
        adj = p.evaluate("getComputedStyle(document.documentElement).textSizeAdjust")
        if off or adj != "100%": odd.append(f"{unquote(url)}: {off} {adj}")
        c.close()
    check(S, "small text keeps to one scale, and its size when a phone turns", not odd, " | ".join(odd))

    # the console's charts, on a phone, with records in them
    c, p = open_at(390, "admin.html")
    p.fill('input[name="pass"]', "suite-pass-12345"); p.fill('input[name="confirm"]', "suite-pass-12345")
    p.click("#gate-btn"); p.wait_for_selector("#charts svg", state="visible", timeout=15000)
    words = p.evaluate("""() => [...document.querySelectorAll('#charts svg text')].map(t =>
      [t.textContent, parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a])""")
    small = [(t, round(px, 1)) for t, px in words if px < 11]
    check(S, "the console's chart words are readable on a phone", len(words) > 10 and not small, str(small[:4]))
    texts = [t for t, _ in words]
    check(S, "a bar carries a figure, and break-even carries no sign",
          "طلب" not in texts and texts.count("1") >= 4 and "0.000" in texts and "+0.000" not in texts, str(texts))
    c.close()


def design_checks(br):
    """The rules the pages are drawn by, measured on the screens themselves (owner's
    requests, 2026-12-22: «make full icons improve», «full border improve», «make
    padding», «improve text style», «use modern layout»)."""
    S = "design"
    LOOK = r"""() => {
      const out = {lines: [], cards: [], faces: [], signs: [], tables: [], open: [], icons: 0, held: 0, moves: 0, lists: 0};
      const seen = e => e.checkVisibility() && e.getBoundingClientRect().width > 0;
      const css = (e, p) => getComputedStyle(e)[p], name = e => e.tagName.toLowerCase() + '.' + String(e.getAttribute('class') || e.id).split(' ')[0];
      // the bar's mark, the gate's and the menu's three lines are drawn heavier on purpose
      document.querySelectorAll('svg.ic').forEach(e => { if (!seen(e) || e.closest('.brand, .menu summary, .gate .ico')) return;
        const px = parseFloat(css(e, 'strokeWidth')) * e.getBoundingClientRect().width / 24; out.icons++;
        if (Math.abs(px - 1.75) > .04) out.lines.push(name(e.parentElement) + ' ' + px.toFixed(2)); });
      const wide = innerWidth > 900, line = 'rgb(' + [1, 3, 5].map(i => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--border').trim().slice(i, i + 2), 16)).join(', ') + ')';
      document.querySelectorAll('.tiles, .adder, .order, .soc, .sheet, .start:not(.leg), .flow:not(ol), .fig, .card.box, .verdict, .merge, .scene, .stat, .channels, .other a, '
        + (wide ? '.table-wrap, ' : '.table-wrap:not(.cards), .cards tbody tr, ') + (innerWidth > 640 ? '.cloud > div' : '.cloud')).forEach(e => { if (!seen(e)) return; out.held++;
        // the width as it is asked for: this browser rounds 1.5px down to what it can draw
        const shape = [css(e, 'borderTopLeftRadius'), parseFloat(css(e, 'borderTopWidth')) ? getComputedStyle(e).getPropertyValue('--line').trim() : 'none', css(e, 'borderTopColor')].join(' ');
        if (shape !== '20px 1.5px ' + line) out.cards.push(name(e) + ' ' + shape); });
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
      while (n = walk.nextNode()) { const e = n.parentElement; if (!n.data.trim() || e.closest('script, style, code, pre') || !seen(e)) continue;
        if (!/^"?Cairo/.test(css(e, 'fontFamily'))) out.faces.push(n.data.trim().slice(0, 20));
        if (/(^|[^\w\u0600-\u06FF-])-\d/.test(n.data)) out.signs.push(n.data.trim()); }
      document.querySelectorAll('input, select, textarea').forEach(e => { if (seen(e) && !/^"?Cairo/.test(css(e, 'fontFamily'))) out.faces.push(e.name || e.id); });
      document.querySelectorAll('.pos, .neg, .pl.up, .pl.down, td.up, td.down').forEach(e => { if (!seen(e) || !/\d/.test(e.textContent)) return; out.moves++;
        if (!/^[+−]\d/.test(e.textContent.trim())) out.signs.push(e.textContent.trim()); });
      // the cells of a card of figures fill every row of it
      document.querySelectorAll('.tiles').forEach(g => { if (!seen(g)) return; const b = g.getBoundingClientRect(), ends = {};
        [...g.children].forEach(e => { const r = e.getBoundingClientRect(), k = Math.round(r.top); ends[k] = Math.min(ends[k] ?? 1e9, r.left); });
        const left = Math.max(...Object.values(ends)) - b.left; if (left > 2) out.open.push((g.id || 'figures') + ' ' + Math.round(left) + 'px'); });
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
    found, total = {k: [] for k in ("lines", "cards", "faces", "signs", "tables", "open")}, dict.fromkeys(("icons", "held", "moves", "lists"), 0)
    urls = ["index.html", quote(SERVICES[2]) + "/", "nokhatha.html", *(f"nokhatha.html#/{x}" for x in ("register", "login", "pricing", "dashboard")),
            *(f"nizam.html#/{x}" for x in ("position", "safi", "xbrl", "delivery", "social")), "coming-soon.html", "admin.html"]
    for w in (390, 900, 1280):
        c = br.new_context(viewport={"width": w, "height": 900}, locale="ar-KW", service_workers="block", reduced_motion="reduce")
        c.add_init_script(seed); p = c.new_page()
        def look(where):
            got = p.evaluate(LOOK)
            for k in found: found[k] += [f"{w}px {where}: {x}" for x in got[k]]
            for k in total: total[k] += got[k]
        for url in urls:
            p.goto("about:blank"); p.goto(f"{BASE}/{url}", wait_until="networkidle"); p.wait_for_timeout(120)
            p.evaluate("document.querySelectorAll('details.adder, details.row').forEach(d => { d.open = true; })"); look(unquote(url))
        p.fill('input[name="pass"]', "suite-pass-12345"); p.fill('input[name="confirm"]', "suite-pass-12345")
        p.click("#gate-btn"); p.wait_for_selector("#tabs", state="visible", timeout=15000)
        for tab in ("overview", "customers", "ops", "finance", "settings"):
            p.eval_on_selector(f'#tabs button[data-tab="{tab}"]', "e => e.click()"); p.wait_for_timeout(150); look(f"admin {tab}")
            if tab == "customers":
                boxes = p.eval_on_selector_all("#tab-customers input[type=checkbox]", "n => n.filter(e => e.checkVisibility()).map(e => Math.round(e.getBoundingClientRect().width))")
                check(S, f"{w}px: the console's tick boxes are big enough to tick", len(boxes) >= 1 and min(boxes) >= 20, str(boxes))
        c.close()
    check(S, "an icon's line is 1.75px on the screen whatever its size", total["icons"] > 150 and not found["lines"], f'{total["icons"]} icons; ' + " | ".join(found["lines"][:4]))
    check(S, "every card has the same corner and the same line", total["held"] > 90 and not found["cards"], f'{total["held"]} cards; ' + " | ".join(found["cards"][:4]))
    check(S, "the words are in one face, and the code face is for code", not found["faces"], " | ".join(found["faces"][:5]))
    check(S, "a gain and a loss are written one way on every screen", total["moves"] >= 16 and not found["signs"], f'{total["moves"]} figures; ' + " | ".join(found["signs"][:5]))
    check(S, "a card of figures leaves no cell open", not found["open"], " | ".join(found["open"][:4]))
    check(S, "every column of a table has its name over it", total["lists"] >= 14 and not found["tables"], f'{total["lists"]} tables; ' + " | ".join(found["tables"][:4]))

    # the filing is a statement: a name and its amount to a row, the amounts in one column
    c = br.new_context(viewport={"width": 390, "height": 900}, locale="ar-KW", service_workers="block", reduced_motion="reduce"); p = c.new_page()
    crooked = []
    for w in (320, 390, 768, 1280):
        p.set_viewport_size({"width": w, "height": 900}); p.goto("about:blank"); p.goto(f"{BASE}/nizam.html#/xbrl", wait_until="networkidle"); p.wait_for_timeout(150)
        got = p.evaluate("""() => { const rows = [...document.querySelectorAll('.lines label')].map(l => { const i = l.querySelector('input').getBoundingClientRect(), g = document.createRange();
            g.selectNodeContents(l.firstChild); const n = g.getBoundingClientRect(); return [Math.round(i.left), Math.round(i.right), n.left >= i.right && n.top < i.bottom && n.bottom > i.top]; });
          return [rows.length, new Set(rows.map(r => r[0] + ' ' + r[1])).size, rows.filter(r => !r[2]).length]; }""")
        if got != [30, 1, 0]: crooked.append(f"{w}px {got}")
    check(S, "the filing's names and amounts share a row, and the amounts stand in one column", not crooked, " | ".join(crooked))
    p.evaluate("""() => { const f = document.getElementById('xbrl-form'); f.entity.value = 'شركة'; f.crn.value = '123456'; f.periodEnd.value = '2026-12-31';
      f.cash.value = 1500; f.cash.dispatchEvent(new Event('input', {bubbles: true})); document.getElementById('xbrl-validate').click(); }"""); p.wait_for_timeout(150)
    said = p.eval_on_selector("#tab-xbrl .verdict", "e => e.textContent")
    check(S, "an amount is never parted from its currency", said.count("\u00a0د.ك") >= 3 and not re.search(r"\d د\.ك", said), said[:160])

    # a wide screen puts two things side by side, and they start and end together
    apart = []
    for w in (900, 1280, 1600):
        p.set_viewport_size({"width": w, "height": 900}); p.goto(f"{BASE}/index.html", wait_until="networkidle"); p.wait_for_timeout(150)
        f, ch = (p.eval_on_selector(s, "e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom].map(Math.round); }") for s in (".qform", ".channels"))
        if ch[1] > f[0] or abs(f[2] - ch[2]) > 1 or abs(f[3] - ch[3]) > 1: apart.append(f"{w}px form {f} channels {ch}")
    check(S, "the form and the ways to reach us start and end together", not apart, " | ".join(apart))
    c.add_init_script(seed); p.set_viewport_size({"width": 1280, "height": 900}); under = []
    for page, first, second in (("", ".hero", ".leg"), ("register", ".title", ".auth"), ("login", ".title", ".auth"), ("pricing", ".title", "#plans"), ("dashboard", ".dash-head", ".leg")):
        p.goto("about:blank"); p.goto(f"{BASE}/nokhatha.html#/{page}", wait_until="networkidle"); p.wait_for_timeout(150)
        a, b = (p.eval_on_selector(f".page.visible > {s}", "e => { const r = e.getBoundingClientRect(); return [r.left, r.right].map(Math.round); }") for s in (first, second))
        if a[0] < b[1] or b[1] - b[0] < 400: under.append(f"{page or 'home'} {a} {b}")
    check(S, "on a wide screen each of the portal's screens stands in two columns", not under, " | ".join(under))

    # «improve ux ui»: a walk through the app as a new customer
    c.close(); c = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ar-KW", service_workers="block", reduced_motion="reduce"); p = c.new_page()
    red = {}
    for page, form, send in (("nokhatha.html#/register", "#form-register", ".end"), ("nokhatha.html#/login", "#form-login", ".end"), ("nizam.html#/safi", "#safi-form", "[type=submit]"), ("index.html", "#quote", ".end")):
        p.goto("about:blank"); p.goto(f"{BASE}/{page}", wait_until="networkidle"); p.wait_for_timeout(120)
        p.eval_on_selector(f"{form} {send}", "e => e.click()"); p.wait_for_timeout(80)
        red[page] = p.eval_on_selector_all(f"{form} [aria-invalid=true]", "n => n.map(e => getComputedStyle(e).borderTopColor)")
    check(S, "a field that is wrong is red on every page", all(v and set(v) == {"rgb(206, 25, 37)"} for v in red.values()), str(red))
    p.goto("about:blank"); p.goto(f"{BASE}/nizam.html#/safi", wait_until="networkidle"); p.wait_for_timeout(120)
    bare_ = p.evaluate("['safi', 'delivery'].map(t => { location.hash = '#/' + t; return document.getElementById(t === 'safi' ? 'safi-tiles' : 'del-tiles').hidden; })")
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
    loaded = pg.evaluate("document.fonts.check('400 16px \"Cairo\"')")
    check(S, "the bundled Arabic face loads", loaded)
    fam = pg.evaluate("getComputedStyle(document.querySelector('h1')).fontFamily")
    check(S, "Arabic text resolves to the bundled face first",
          fam.strip().startswith('"Cairo"') or fam.strip().startswith("Cairo"), fam)
    faces = pg.evaluate("[...document.fonts].filter(f=>f.family==='Cairo').length")
    check(S, "every declared face is present (five Arabic weights, five Latin)",
          faces == 10, f"{faces} faces")
    # Latin letters and digits are drawn by the bundled face as well. A face loads
    # only when text in its range is painted, so "loaded" means the English on the
    # page is set in Cairo, not in whatever sans the device happens to have
    latin = pg.evaluate("[...document.fonts].some(f=>f.family==='Cairo' && f.status==='loaded' && f.unicodeRange.startsWith('U+0'))")
    check(S, "English letters and digits are set in the bundled face too", latin)
    # the CSP must permit the font, or it silently never paints
    csp = pg.evaluate("document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]').content")
    check(S, "CSP allows self-hosted fonts", "font-src 'self'" in csp)
    # and it must survive offline, since it is part of the shell
    cached = pg.evaluate("""caches.keys().then(ks => ks.length
        ? caches.open(ks[0]).then(c => c.keys().then(rs => rs.map(r => new URL(r.url).pathname)))
        : [])""")
    check(S, "fonts are precached for offline use",
          sum(1 for p in cached if p.endswith(".woff2")) == 5,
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
