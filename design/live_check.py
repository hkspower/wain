#!/usr/bin/env python3
"""Does the live site serve the files a deploy zip carries? Run from your own machine.

    python3 design/live_check.py <deploy-zip>            # against the live site
    python3 design/live_check.py <deploy-zip> --base URL  # against another origin
    python3 design/live_check.py --self-test

Every entry in the zip is fetched from the public address and its SHA-256 is
compared with the copy inside the zip. The manifest's Content-Type is reported
too: Apache answers .webmanifest only if the .htaccess maps it.

Stdlib only. Certificate verification is never turned off. Exit codes:
  0  every file matches
  1  at least one file differs, or the manifest type is wrong
  2  could not check (no connection, or the zip is unreadable)
"""
import argparse
import hashlib
import io
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile

LIVE = "https://www.almuhallab-code.com"
MANIFEST_TYPES = ("application/manifest+json",)


def fetch(url):
    """Return (status, content_type, body) or raise OSError for a check that could not run."""
    req = urllib.request.Request(url, headers={"User-Agent": "almuhallab-live-check"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.status, r.headers.get("Content-Type", ""), r.read()


def check(zip_path, base):
    try:
        z = zipfile.ZipFile(zip_path)
    except (OSError, zipfile.BadZipFile) as e:
        print(f"could not read {zip_path}: {e}")
        return 2
    results, could_not = [], 0
    for info in z.infolist():
        expected = hashlib.sha256(z.read(info)).hexdigest()
        url = base.rstrip("/") + "/" + urllib.parse.quote(info.filename, safe="/.-_")
        try:
            status, ctype, body = fetch(url)
        except urllib.error.HTTPError as e:
            results.append((info.filename, f"HTTP {e.code}", False, ""))
            continue
        except OSError as e:
            could_not += 1
            results.append((info.filename, f"no answer ({e.__class__.__name__})", None, ""))
            continue
        got = hashlib.sha256(body).hexdigest()
        results.append((info.filename, f"HTTP {status}", got == expected, ctype))
    width = max(len(n) for n, *_ in results) if results else 10
    for name, state, ok, ctype in results:
        mark = {True: "PASS", False: "FAIL", None: "????"}[ok]
        extra = f"  [{ctype}]" if name.endswith(".webmanifest") and ctype else ""
        print(f"{mark}  {name:<{width}}  {state}{extra}")
    # The manifest's type is judged only from a real answer, never from a failed connection.
    manifest = [r for r in results if r[0].endswith(".webmanifest") and r[2] is not None]
    manifest_bad = bool(manifest) and not any(t in manifest[0][3] for t in MANIFEST_TYPES)
    if manifest_bad:
        print(f"FAIL  manifest served as {manifest[0][3] or 'no type'}, not application/manifest+json")
    # A definite mismatch is reported as one, whatever else could not be reached.
    if manifest_bad or any(r[2] is False for r in results):
        return 1
    if could_not:
        print(f"could not check {could_not} file(s): the connection failed, so nothing is said about them")
        return 2
    return 0


def self_test():
    """Prove the verdicts discriminate, over real HTTP: a match passes, a changed file
    fails, and a missing file (a 404 from the server) fails."""
    import functools
    import http.server
    import tempfile
    import threading
    with tempfile.TemporaryDirectory() as d:
        root = pathlib.Path(d)
        site = root / "site"
        site.mkdir()
        (site / "index.html").write_text("<h1>one</h1>", encoding="utf-8")
        (site / "manifest.webmanifest").write_text("{}", encoding="utf-8")
        zpath = root / "d.zip"
        with zipfile.ZipFile(zpath, "w") as z:
            for f in ("index.html", "manifest.webmanifest"):
                z.write(site / f, f)
        handler = type("H", (http.server.SimpleHTTPRequestHandler,), {
            "extensions_map": {**http.server.SimpleHTTPRequestHandler.extensions_map,
                               ".webmanifest": "application/manifest+json"},
            "log_message": lambda self, *a: None})
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0),
                                                 functools.partial(handler, directory=str(site)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_address[1]}"
        try:
            matched = check(zpath, base) == 0
            (site / "index.html").write_text("<h1>changed</h1>", encoding="utf-8")
            changed = check(zpath, base) == 1
            (site / "index.html").unlink()
            missing = check(zpath, base) == 1
        finally:
            server.shutdown()
        ok = matched and changed and missing
        print("self-test:", "ok" if ok else "FAILED", f"(match={matched} changed={changed} missing={missing})")
        return 0 if ok else 1


def main(argv):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("zip", nargs="?")
    p.add_argument("--base", default=LIVE)
    p.add_argument("--self-test", action="store_true")
    a = p.parse_args(argv)
    if a.self_test:
        return self_test()
    if not a.zip:
        p.error("a deploy zip is required")
    return check(a.zip, a.base)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
