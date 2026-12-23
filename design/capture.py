"""Photograph the site for the PDF sample, in the browser a visitor has.

    python3 design/capture.py        # writes design/out/shots/ (not kept in the repository)

The records in the pictures are an example. They go in through window.Nokhatha, the way any
record does, so a picture shows a working system and never an empty form. build_pdf.py sets
the pictures on paper.
"""
import functools
import http.server
import pathlib
import threading

from playwright.sync_api import sync_playwright

from _browser import find_chrome

HERE = pathlib.Path(__file__).resolve().parent
SITE = HERE.parent / "almuhallab"
OUT = HERE / "out" / "shots"

SEED = """() => {
  const N = window.Nokhatha, ago = d => new Date(Date.now() - d * 864e5).toISOString();
  [['NBK', 'بنك الكويت الوطني', 12000, 850, 921], ['ZAIN', 'زين', 8500, 452, 438], ['KFH', 'بيت التمويل الكويتي', 6200, 735, 812],
   ['AGLTY', 'أجيليتي', 15000, 268, 301], ['BOUBYAN', 'بنك بوبيان', 9400, 612, 655]]
    .forEach(([ticker, name, qty, cost, price]) => N.addHolding({ticker, name, qty, cost, price}));
  const got = N.import({orders: [['أم محمد', 'السالمية، ق 2، شارع 3', 'مجبوس دجاج ×2', 7.5, 3], ['أبو خالد', 'حولي، شارع تونس', 'مندي لحم وسلطات', 12.25, 3],
     ['نورة', 'الجابرية، ق 6', 'برياني روبيان ×3', 15.75, 2], ['فهد', 'الفنطاس، ق 1', 'مشاوي مشكل', 21, 1], ['دلال', 'بيان، ق 8، شارع 1', 'كبسة دجاج ×2', 9.5, 0]]
    .map(([customer, address, items, amount, status], i) => ({id: 'ORD-000' + (i + 1), customer, phone: '99000000', address, items, amount, status,
      courier: i % 2 ? 'يوسف' : 'سالم', createdAt: ago(.2 * (5 - i))})), couriers: [{name: 'سالم', phone: '99000001'}, {name: 'يوسف', phone: '99000002'}]}, {merge: true});
  if (!got.ok || N.holdings().length !== 5 || N.orders().length !== 5) throw Error('the example records did not go in'); }"""

# a sheet that balances; «املأ من سجلاتي» would do the investments and the revenue
SHEET = {"entity": "شركة المثال التجارية", "crn": "123456", "periodEnd": "2026-12-31", "cash": 3200.5, "receivables": 5100.25,
         "inventory": 2400, "otherCA": 299.25, "ppe": 8400, "investments": 11350, "otherNCA": 250, "payables": 3100.75, "stBorrow": 1500,
         "otherCL": 399.25, "ltBorrow": 6000, "eosb": 950, "otherNCL": 50, "capital": 12000, "statRes": 1600, "volRes": 800,
         "retained": 1465, "revenue": 9640, "cogs": 5215.375, "adminExp": 1200, "otherExp": 150, "otherInc": 60.375}

ORDER = "document.querySelectorAll('.chip[data-need=web], .chip[data-need=logo]').forEach(c => c.click())"
TO = "document.querySelector('{}').scrollIntoView({{block: 'start', behavior: 'instant'}})"

#        name           page                 what is done first
WIDE = [("company",    "index.html",         ORDER),
        ("services",   "index.html",         TO.format("#services")),
        ("work",       "index.html",         TO.format("#work")),
        ("service",    "تصميم-مواقع/",       ""),
        ("portal",     "nokhatha.html",      ""),
        ("position",   "nizam.html#/position", ""),
        ("safi",       "nizam.html#/safi",   ""),
        ("xbrl",       "nizam.html#/xbrl",   "sheet"),
        ("delivery",   "nizam.html#/delivery", "")]
PHONE = [("m-company", "index.html",         ORDER),
         ("m-services", "index.html",        TO.format("#services")),
         ("m-work",    "index.html",         TO.format("#work")),
         ("m-end",     "index.html",         "scrollTo({top: 1e6, behavior: 'instant'})"),
         ("m-position", "nizam.html#/position", ""),
         ("m-safi",    "nizam.html#/safi",   ""),
         ("m-xbrl",    "nizam.html#/xbrl",   "sheet"),
         ("m-delivery", "nizam.html#/delivery", "")]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    quiet = type("Quiet", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None})
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(quiet, directory=str(SITE)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=find_chrome())
        for shots, how in ((WIDE, dict(viewport={"width": 1440, "height": 900}, device_scale_factor=2)),
                           (PHONE, dict(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True))):
            ctx = browser.new_context(locale="ar-KW", timezone_id="Asia/Kuwait", reduced_motion="reduce", service_workers="block", **how)
            pg = ctx.new_page()
            pg.goto(f"{base}/nizam.html", wait_until="networkidle")
            pg.evaluate(SEED)
            for name, page, first in shots:
                pg.goto("about:blank")
                pg.goto(f"{base}/{page}", wait_until="networkidle")
                if first == "sheet":
                    pg.evaluate("document.querySelectorAll('#xbrl-form details').forEach(d => { d.open = true; })")
                    for k, v in SHEET.items():
                        pg.fill(f'#xbrl-form [name="{k}"]', v if isinstance(v, str) else f"{v:.3f}")
                    pg.click("#xbrl-preview")
                elif first:
                    pg.evaluate(first)
                pg.wait_for_timeout(700)
                pg.screenshot(path=OUT / f"{name}.jpg", type="jpeg", quality=90)
            ctx.close()
        browser.close()
    srv.shutdown()
    print(f"{len(WIDE)} wide and {len(PHONE)} phone pictures in {OUT.relative_to(HERE.parent)}/")


if __name__ == "__main__":
    main()
