#!/usr/bin/env python3
"""Which rules of a page never change anything, and did a clean-up change a picture?

    python3 design/css_audit.py [page …]        # what never matters, page by page
    python3 design/css_audit.py --shoot DIR     # a picture of every page, state and width
    python3 design/css_audit.py --same A B      # which pictures of two sets differ

The suite finds a rule for markup that is gone. It cannot find one that is there, is matched,
and does nothing, because something later says otherwise or the browser would have done it
anyway. This takes every declaration away in turn, in every state below, at seven widths, on
paper and with motion off, and asks the browser whether anything it draws is different.

What it lists is a question, not a verdict: it has only seen the states below. A hover, a page
without its script or a list with a sixth record may be what a rule is for. So: take the
pictures, take the rule out, take them again, and compare.
"""
import http.server
import pathlib
import socketserver
import sys
import threading
from urllib.parse import quote

from playwright.sync_api import sync_playwright

from _browser import find_chrome

SITE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab"
WIDTHS = ((320, 640), (390, 844), (700, 900), (844, 390), (1000, 800), (1280, 900), (1600, 1000))
SHOTS = ((320, 640), (390, 844), (700, 900), (1000, 800), (1280, 900))

RECORDS = """(() => { const put = (k, v) => localStorage.setItem('nokhatha-' + k + '-v1', JSON.stringify(v));
  put('safi', [['NBK', 'بنك الكويت الوطني', 1200, 950, 1020], ['ZAIN', 'زين', 3000, 520, 480], ['KFH', 'بيت التمويل', 900, 740, 740]].map(a => ({ticker: a[0], name: a[1], qty: a[2], cost: a[3], price: a[4]})));
  put('delivery-couriers', [{name: 'سالم', phone: '99990000'}]);
  put('delivery-orders', [0, 2, 3, 4, 1].map((status, i) => ({id: 'N-10' + i, customer: 'عميل ' + i, phone: '9999000' + i, items: 'طلب', address: 'السالمية', amount: 4.5 + i, status, courier: i % 2 ? 'سالم' : '', createdAt: '2026-12-20T09:00:00Z'})));
  put('xbrl-reports', [{entity: 'شركة', crn: '123456', period: 'FY', periodEnd: '2026-12-31', assets: 1000, equity: 500, revenue: 300, netIncome: 20, totalAssets: 1000}]);
  put('users', {'a@example.com': {name: 'محمد', email: 'a@example.com', plan: 0, status: 'active', createdAt: '2026-12-01T10:00:00Z', salt: '00', hash: '00'}, 'b@example.com': {name: 'سارة', email: 'b@example.com', plan: 0, status: 'suspended', createdAt: '2026-12-10T10:00:00Z', salt: '00', hash: '00'}}); })()"""
SIGNED = "localStorage.setItem('nokhatha-session-v1', JSON.stringify({email: 'a@example.com', exp: Date.now() + 36e5}));"
OPEN = "document.querySelectorAll('details').forEach(d => { d.removeAttribute('name'); d.open = true; });"
GATE = """const f = document.getElementById('gate-form'); f.querySelectorAll('input').forEach(i => { if (i.offsetParent) i.value = 'audit-pass-123'; }); f.requestSubmit();
  for (let i = 0; i < 60 && !document.querySelector('#shell.on'); i++) await new Promise(r => setTimeout(r, 100)); """
FILING = """const f = document.getElementById('xbrl-form'), put = (n, v) => { f.elements[n].value = v; f.elements[n].dispatchEvent(new Event('input', {bubbles: true})); };
  put('entity', 'شركة'); put('crn', '123456'); put('periodEnd', '2026-12-31'); put('capital', '100'); put('cash', '100');
  document.getElementById('xbrl-validate').click(); document.getElementById('xbrl-preview').click(); """ + OPEN
service = lambda name: quote(name) + "/"

# a list past its first five or six records, a Latin courier name, and positive figures
MANY = """(() => { const put = (k, v) => localStorage.setItem('nokhatha-' + k + '-v1', JSON.stringify(v));
  put('safi', [['BIG', 'كبير', 1000000000, 1, 2000], ['NBK', 'بنك الكويت الوطني', 1200, 950, 1020], ['ZAIN', 'زين', 3000, 520, 480], ['KFH', 'بيت التمويل', 900, 740, 740], ['AGLTY', 'أجيليتي', 500, 300, 410], ['BURG', 'بورجان', 700, 600, 650], ['MABANEE', 'المباني', 400, 350, 380], ['NBKK', 'بنك', 250, 240, 260]].map(a => ({ticker: a[0], name: a[1], qty: a[2], cost: a[3], price: a[4]})));
  put('delivery-couriers', [{name: 'Salem', phone: '99990000'}, {name: 'سالم', phone: '99990001'}]);
  put('delivery-orders', [0, 2, 3, 4, 1, 0, 2, 3].map((status, i) => ({id: 'N-20' + i, customer: 'عميل ' + i, phone: '9999000' + i, items: 'طلب', address: 'السالمية', amount: 4.5 + i, status, courier: i % 2 ? 'Salem' : '', createdAt: '2026-12-20T09:00:00Z'})));
  put('xbrl-reports', [{entity: 'شركة', crn: '123456', period: 'FY', periodEnd: '2026-12-31', assets: 1000, equity: 500, revenue: 300, netIncome: 20, totalAssets: 1000}]); })()"""
# the filing with a capital that does not balance, and a figure that does not
FILL = """const f = document.getElementById('xbrl-form'), put = (n, v) => { f.elements[n].value = v; f.elements[n].dispatchEvent(new Event('input', {bubbles: true})); };
  put('entity', 'شركة'); put('crn', '123456'); put('periodEnd', '2026-12-31'); """
BAD = "(() => {" + FILL + "put('capital', '200'); put('cash', '100'); document.getElementById('xbrl-validate').click(); })();"
SAFI = """(() => { const f = document.getElementById('safi-form'); f.ticker.value = 'KFH'; f.name.value = 'بيت التمويل'; f.qty.value = '10'; f.cost.value = '5'; f.price.value = '6'; f.requestSubmit(); })()"""
# the admin console's own log, as it is written by its actions
AUDIT = "localStorage.setItem('almuhallab-admin-audit-v1', JSON.stringify([{ts: '2026-12-20T09:00:00Z', action: 'تحديث', detail: 'a@example.com'}, {ts: '2026-12-21T09:00:00Z', action: 'حذف', detail: 'b@example.com'}]));"

# page: its states, each an address, what is in storage, and what is done once it has loaded
STATES = {
    "index": [("index.html", "", ""), ("index.html", "", OPEN),
              ("index.html", "", "document.querySelector('.btn.primary').click();"),              # the press ripple
              ("index.html", "", "document.documentElement.classList.remove('js');"),             # no script: html:not(.js)
              ("index.html", "", "document.querySelectorAll('.chip').forEach((c, i) => i < 3 && c.click()); document.documentElement.classList.add('scrolled', 'ordering'); document.getElementById('callfab').classList.add('away'); document.querySelector('.menu').open = true;"),
              ("index.html#svc-ai", "", "document.querySelector('.say').classList.add('typing');")],
    "service": [(service("تصميم-مواقع"), "", OPEN), (service("تطبيقات-الجوال"), "", OPEN), (service("موظف-ذكاء-اصطناعي"), "", "document.documentElement.classList.add('scrolled');"),
                (service("تصميم-شعار"), "", "document.querySelector('[data-lang-swap]').click();" + OPEN)],
    "nokhatha": [("nokhatha.html", "", "document.getElementById('toast').classList.add('on');"),
                 ("nokhatha.html", "", "document.querySelectorAll('button.btn').forEach(b => b.disabled = true);"),
                 ("nokhatha.html", "", "document.getElementById('install').hidden = false;"), ("nokhatha.html#/register", "", "document.getElementById('form-register').requestSubmit();"),
                 ("nokhatha.html#/login", "", ""), ("nokhatha.html#/pricing", "", OPEN), ("nokhatha.html#/dashboard", RECORDS + ";" + SIGNED, "")],
    "nizam": [(f"nizam.html#/{t}", "", "") for t in ("position", "safi", "delivery")]
             + [("nizam.html#/safi", MANY, ""), ("nizam.html#/position", MANY, OPEN), ("nizam.html#/delivery", MANY, OPEN),
                ("nizam.html#/safi", RECORDS, "document.getElementById('safi-form').requestSubmit();"),
                ("nizam.html#/xbrl", RECORDS, "document.getElementById('xbrl-validate').click();"),
                ("nizam.html#/xbrl", RECORDS, "document.getElementById('xbrl-form').requestSubmit();" + OPEN),
                ("nizam.html#/xbrl", RECORDS, BAD + OPEN),                                           # a check that does not balance
                ("nizam.html#/xbrl", RECORDS, "(() => { const f = document.getElementById('xbrl-form'); f.elements.cash.value = '-5'; f.elements.cash.dispatchEvent(new Event('input', {bubbles: true})); f.requestSubmit(); })();"),  # a line's hint
                ("nizam.html#/xbrl", RECORDS, "(() => { const f = document.getElementById('xbrl-form'); f.elements.periodEnd.value = '2026-12-31'; f.elements.periodEnd.dispatchEvent(new Event('input', {bubbles: true})); document.getElementById('xbrl-derive').click(); })();" + OPEN),  # filled from the log
                ("nizam.html#/xbrl", RECORDS, "document.getElementById('xbrl-derive').disabled = true;" + OPEN),  # a button that cannot be pressed
                ("nizam.html#/nope", "", ""),                                                        # no tab is open
                ("nizam.html#/safi", RECORDS, SAFI),                                                 # a toast after a save
                ("nizam.html#/safi", MANY, ""),
                ("nizam.html#/position", RECORDS, "document.querySelectorAll('.tab.on').forEach(t => t.classList.remove('on'));")]  # no tab open
             + [(f"nizam.html#/{t}", RECORDS, OPEN) for t in ("position", "safi", "delivery", "xbrl", "social")]
             + [("nizam.html#/safi", RECORDS, "document.getElementById('safi-form').requestSubmit(); const t = document.getElementById('toast'); t.innerHTML = 'تم <button>تراجع</button>'; t.classList.add('on', 'act');"),
                ("nizam.html#/position", RECORDS, "document.getElementById('plus').open = true;"), ("nizam.html#/xbrl", RECORDS, FILING)],
    "admin": [("admin.html", "", "")] + [("admin.html", RECORDS, GATE + f"document.querySelectorAll('#tabs button')[{i}].click();") for i in range(5)]
             + [("admin.html", "", GATE + f"document.querySelectorAll('#tabs button')[{i}].click();") for i in range(5)]
             + [("admin.html", "", "document.getElementById('toast').classList.add('on');"), ("admin.html", "", GATE), ("admin.html", RECORDS + ";" + AUDIT, GATE),
                ("admin.html", RECORDS, GATE + "document.querySelector('th[data-sort=name] button').click();"),
                ("admin.html", RECORDS, GATE + "document.querySelector('[data-tip]').dispatchEvent(new MouseEvent('mousemove', {bubbles: true, clientX: 200, clientY: 200}));")],
    "coming-soon": [("coming-soon.html", "", "")],
}

ASK = r"""(known) => {
  const live = /:(hover|active|focus-visible|focus-within|focus)\b/, part = /::?(before|after|placeholder|details-content|marker|selection|-webkit-[\w-]+)$/;
  const split = (t, c) => { const out = []; let depth = 0, quote = '', word = '';
    for (const ch of t) { if (quote) { word += ch; if (ch === quote) quote = ''; continue; }
      if (ch === '"' || ch === "'") { quote = ch; word += ch; continue; }
      if ('(['.includes(ch)) depth++; if (')]'.includes(ch)) depth--;
      if (ch === c && !depth) { out.push(word); word = ''; } else word += ch; }
    return out.concat(word).map(x => x.trim()).filter(Boolean); };
  // a value on its way to another would answer with where it is, not where it is going
  const calm = new CSSStyleSheet(); calm.replaceSync('*, *::before, *::after, *::details-content { transition: none !important }'); document.adoptedStyleSheets = [calm];
  const probe = document.createElement('i').style, out = [], twice = {};
  const test = (rule, where, on) => {
    // a rule is known by what it says, not by its place: four pages share these states, each with its own cut
    const key = where + ' ' + rule.selectorText, me = key + ' ' + (twice[key] = (twice[key] || 0) + 1), text = rule.style.cssText, said = split(text, ';').map(d => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]);
    const rec = {id: me, sel: rule.selectorText, where, said, alive: [], seen: false, skip: split(rule.selectorText, ',').every(s => live.test(s) || /marker|selection/.test(s))};
    out.push(rec); if (!on || rec.skip) return;
    const had = new Set((known[me] || {}).alive || []), pairs = [];
    for (const s of split(rule.selectorText, ',')) { if (live.test(s) || /marker|selection/.test(s)) continue;
      const m = s.match(part), base = m ? s.slice(0, m.index) || '*' : s; let els = [];
      try { els = [...document.querySelectorAll(/[\s>+~]$/.test(base) ? base + '*' : base)]; } catch (e) { continue; }
      if (els.length > 80) els = els.filter((_, i) => i % Math.ceil(els.length / 80) === 0);
      els.forEach(e => pairs.push([e, m ? '::' + m[1] : null])); }
    if (!pairs.length) return; rec.seen = true;
    said.forEach(([name, value], k) => { if (had.has(k)) { rec.alive.push(k); return; }
      let each = [name]; if (!name.startsWith('--')) { probe.cssText = ''; probe.setProperty(name, value.replace(/\s*!important$/, '')); if (probe.length) each = [...probe]; }
      const read = () => pairs.map(([e, p]) => { const c = getComputedStyle(e, p); return each.map(x => c.getPropertyValue(x)).join('|'); }).join('¦');
      const before = read(); rule.style.removeProperty(name); const after = read(); rule.style.cssText = text;
      if (before !== after) rec.alive.push(k); }); };
  const walk = (rules, where, on) => { for (const r of rules) { if (r instanceof CSSStyleRule) test(r, where, on);
    else if (r instanceof CSSMediaRule) walk(r.cssRules, where + ' @media ' + r.conditionText, on && matchMedia(r.conditionText).matches); } };
  for (const s of document.styleSheets) walk(s.cssRules, '', true);
  return out; }"""

# one moment and one run of dice, so two sets of pictures can be the same
CLOCK = """(() => { const D = Date, now = 1798000000000; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } };
  let s = 1; crypto.getRandomValues = a => { for (let i = 0; i < a.length; i++) a[i] = (s = s * 16807 % 2147483647) & 255; return a; }; })()"""


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a):
            super().__init__(*a, directory=str(SITE))

        def log_message(self, *a):
            pass

    class Server(socketserver.ThreadingTCPServer):
        daemon_threads = allow_reuse_address = True

        def handle_error(self, *a):
            pass                    # a page that moves on in the middle of a file is not news
    s = Server(("127.0.0.1", 0), Quiet)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{s.server_address[1]}/"


def visit(g, base, state):
    at, kept, then = state
    g.goto("about:blank")
    g.goto(base + at, wait_until="load")
    g.evaluate("localStorage.clear()")
    if kept:
        g.evaluate(kept)
        g.reload(wait_until="load")
    g.wait_for_timeout(150)
    if then:
        g.evaluate("async () => {" + then + "}")
        g.wait_for_timeout(250)


def audit(pages):
    base, listed = serve(), 0
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=find_chrome())
        for page in pages:
            known = {}
            for w, h, motion, media in [(*s, "no-preference", "screen") for s in WIDTHS] + [(1280, 900, "reduce", "screen"), (794, 1100, "reduce", "print")]:
                c = b.new_context(viewport={"width": w, "height": h}, is_mobile=h < 850 and w < 900, has_touch=w < 900, locale="ar-KW", reduced_motion=motion, service_workers="block")
                g = c.new_page()
                g.emulate_media(media=media)
                for state in STATES[page]:
                    visit(g, base, state)
                    for r in g.evaluate(ASK, known):
                        k = known.setdefault(r["id"], r)
                        k["alive"], k["seen"] = sorted({*k["alive"], *r["alive"]}), k["seen"] or r["seen"]
                c.close()
            rules = [r for r in known.values() if not r["skip"]]
            # a transition is held still above, so it always looks idle
            idle = [(r, [f"{n}: {v}" for i, (n, v) in enumerate(r["said"]) if i not in r["alive"] and n != "transition"]) for r in rules if r["seen"]]
            idle = [(r, d) for r, d in idle if d]
            print(f"\n{page}: {len(known)} rules, {sum(len(r['said']) for r in known.values())} declarations")
            for r, d in idle:
                listed += len(d)
                print(f"  never matters   {r['where'].strip()} {r['sel'][:100]} {{ {'; '.join(x[:80] for x in d)} }}")
            for r in rules:
                if not r["seen"]:
                    print(f"  never matched   {r['where'].strip()} {r['sel'][:140]}")
        b.close()
    print(f"\n{listed} declarations to ask about")


def shoot(out):
    base, out = serve(), pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=True)
    n = 0
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=find_chrome())
        for w, h in SHOTS:
            c = b.new_context(viewport={"width": w, "height": h}, is_mobile=w < 641, has_touch=w < 641, locale="ar-KW", reduced_motion="reduce", service_workers="block")
            c.add_init_script(CLOCK)
            g = c.new_page()
            for page, states in STATES.items():
                for i, state in enumerate(states):
                    visit(g, base, state)
                    g.evaluate("""() => { document.activeElement && document.activeElement.blur(); scrollTo(0, 0); document.querySelectorAll('img').forEach(i => { i.loading = 'eager'; });
                      return Promise.all([...document.images].map(i => i.decode().catch(() => 0))); }""")
                    g.wait_for_timeout(120)
                    g.screenshot(path=out / f"{page}_{i}_{w}.png", full_page=True)
                    n += 1
            c.close()
        b.close()
    print(f"{n} pictures in {out}")


def same(a, b):
    a, b = pathlib.Path(a), pathlib.Path(b)
    names = sorted({f.name for d in (a, b) for f in d.glob("*.png")})
    odd = [n for n in names if not (a / n).exists() or not (b / n).exists() or (a / n).read_bytes() != (b / n).read_bytes()]
    print(f"{len(names)} pictures, {len(odd)} differ")
    for n in odd:
        print("  " + n + ("" if (a / n).exists() and (b / n).exists() else "  (in one set only)"))
    return 1 if odd or not names else 0


# The hover pass. A state the audit above never reaches is one a pointer or a keyboard reaches:
# every rule that waits on :hover, :focus, :focus-visible, :focus-within or :active is checked
# with that state forced on its element, through the browser's own protocol (CSS.forcePseudoState),
# so the page never needs a real pointer. A declaration is alive if removing it changes the look
# of something while that state is on.
HOV_INSTALL = r"""(() => {
  const live = /:(hover|active|focus-visible|focus-within|focus)\b/, tail = /::?(before|after|placeholder|details-content|marker|selection|-webkit-[\w-]+)$/;
  const split = (t, c) => { const out = []; let depth = 0, quote = '', word = '';
    for (const ch of t) { if (quote) { word += ch; if (ch === quote) quote = ''; continue; }
      if (ch === '"' || ch === "'") { quote = ch; word += ch; continue; }
      if ('(['.includes(ch)) depth++; if (')]'.includes(ch)) depth--;
      if (ch === c && !depth) { out.push(word); word = ''; } else word += ch; }
    return out.concat(word).map(x => x.trim()).filter(Boolean); };
  const calm = new CSSStyleSheet(); calm.replaceSync('*, *::before, *::after, *::details-content { transition: none !important }'); document.adoptedStyleSheets = [calm];
  const probe = document.createElement('i').style, rules = [], byMark = {}, elOf = {}, marks = new Map(), twice = {};
  let next = 0;
  const take = (obj, where) => {
    const sel = obj.selectorText, key = where + ' ' + sel, me = key + ' #' + (twice[key] = (twice[key] || 0) + 1);
    const parts = [];
    for (const s of split(sel, ',')) {
      const m = s.match(live); if (!m) continue;
      const pe = s.match(tail), end = pe ? pe.index : s.length;
      const after = s.slice(m.index + m[0].length, end);
      // the state sits on the element itself, or on an ancestor whose descendants it changes
      const subject = !/[\s>+~]/.test(after);
      const prefix = s.slice(0, m.index) || '*';
      let els = [];
      try { els = [...document.querySelectorAll(prefix)].filter(e => e instanceof HTMLElement && !e.closest('head') && e.getClientRects().length); } catch (e) { continue; }
      const pi = parts.length, ri = rules.length;
      for (const e of els) {
        let n = marks.get(e);
        if (n === undefined) { n = next++; marks.set(e, n); elOf[n] = e; e.setAttribute('data-hov', String(n)); byMark[n] = []; }
        byMark[n].push([ri, pi]);
      }
      parts.push({pe: pe ? '::' + pe[1] : null, pc: m[1], subject, after});
    }
    if (!parts.length) return;
    const text = obj.style.cssText;
    const said = split(text, ';').map(d => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]).filter(x => x[0]);
    rules.push({id: me, sel, where, obj, text, said, parts, seen: false, alive: []});
  };
  const walk = (list, where, on) => { for (const r of list) { if (r instanceof CSSStyleRule) { if (on) take(r, where); }
    else if (r instanceof CSSMediaRule) walk(r.cssRules, where + ' @media ' + r.conditionText, on && matchMedia(r.conditionText).matches); } };
  for (const s of document.styleSheets) walk(s.cssRules, '', true);
  window.__hov = {
    plan() {
      const out = {};
      for (const [n, list] of Object.entries(byMark)) if (list.length) out[n] = [...new Set(list.map(([ri, pi]) => rules[ri].parts[pi].pc))];
      return out;
    },
    eval(n) {
      const e = elOf[n];
      for (const [ri, pi] of (byMark[n] || [])) {
        const rule = rules[ri], part = rule.parts[pi];
        let els = [];
        try { els = part.subject ? [e] : [...e.querySelectorAll(':scope' + part.after)].slice(0, 50); } catch (er) { continue; }
        if (!els.length) continue;
        rule.seen = true;
        const pairs = els.map(x => [x, part.pe]);
        rule.said.forEach(([name, value], k) => {
          if (name === 'transition' || rule.alive.includes(k)) return;
          let each = [name]; if (!name.startsWith('--')) { probe.cssText = ''; probe.setProperty(name, value.replace(/\s*!important$/, '')); if (probe.length) each = [...probe]; }
          const read = () => pairs.map(([x, p]) => { const c = getComputedStyle(x, p); return each.map(y => c.getPropertyValue(y)).join('|'); }).join('\u00a6');
          const before = read(); rule.obj.style.removeProperty(name); const after = read(); rule.obj.style.cssText = rule.text;
          if (before !== after) rule.alive.push(k);
        });
      }
      return true;
    },
    report() { return rules.map(r => ({id: r.id, sel: r.sel, where: r.where, said: r.said, seen: r.seen, alive: r.alive})); }
  };
  return true;
})()"""
def force(cdp, root, n, states):
    """Force the states on one element of the page, by its mark, through the protocol."""
    node = cdp.send("DOM.querySelector", {"nodeId": root, "selector": f'[data-hov="{n}"]'})["nodeId"]
    cdp.send("CSS.forcePseudoState", {"nodeId": node, "forcedPseudoClasses": states})


def hover(pages):
    """Every state each page has, at desktop width, with every hover and focus state forced on its element."""
    base = serve()
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=find_chrome())
        for page in pages:
            seen, failed = {}, 0
            c = b.new_context(viewport={"width": 1280, "height": 900}, locale="ar-KW", service_workers="block")
            g = c.new_page()
            g.emulate_media(media="screen")
            cdp = c.new_cdp_session(g)
            cdp.send("DOM.enable")
            cdp.send("CSS.enable")
            for state in STATES[page]:
                visit(g, base, state)
                g.evaluate(HOV_INSTALL)
                root = cdp.send("DOM.getDocument", {"depth": 0})["root"]["nodeId"]
                for n, states in g.evaluate("() => window.__hov.plan()").items():
                    try:
                        force(cdp, root, n, states)
                        g.evaluate("(n) => window.__hov.eval(n)", int(n))
                    except Exception:
                        failed += 1         # counted and reported, never silently skipped
                    try:
                        force(cdp, root, n, [])
                    except Exception:
                        pass                # the element is gone or refused: nothing is left forced on it
                for r in g.evaluate("() => window.__hov.report()"):
                    k = seen.setdefault(r["id"], {**r, "alive": set(), "seen": False})
                    k["seen"] = k["seen"] or r["seen"]
                    k["alive"] |= set(r["alive"])
            c.close()
            print(f"\n{page} (hover and focus): {len(seen)} rules, {failed} element states the page refused")
            asked = 0
            for r in seen.values():
                if not r["seen"]:
                    print(f"  hover never matched {r['where'].strip()} {r['sel'][:140]}")
                    continue
                dead = [f"{name}: {value}" for k, (name, value) in enumerate(r["said"]) if k not in r["alive"] and name != "transition"]
                if dead:
                    asked += len(dead)
                    print(f"  hover never matters {r['where'].strip()} {r['sel'][:100]} {{ {'; '.join(x[:80] for x in dead)} }}")
            print(f"  {asked} declarations to ask about")
        b.close()


def main():
    args = sys.argv[1:]
    if args[:1] == ["--shoot"] and len(args) == 2:
        return shoot(args[1])
    if args[:1] == ["--same"] and len(args) == 3:
        return same(*args[1:])
    if args[:1] == ["--hover"]:
        return hover(args[1:] or list(STATES))
    unknown = [a for a in args if a not in STATES]
    if unknown:
        print(__doc__ + f"\nno such page: {', '.join(unknown)}. There are: {', '.join(STATES)}")
        return 2
    return audit(args or list(STATES))


if __name__ == "__main__":
    sys.exit(main())
