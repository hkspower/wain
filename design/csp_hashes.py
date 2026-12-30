#!/usr/bin/env python3
"""The scripts a page may run, by their hash: no page allows every inline script.

    python3 design/csp_hashes.py            # write them into each page's policy
    python3 design/csp_hashes.py --check    # exit 1 if a page's policy is out of date

Each page carries its own Content-Security-Policy. Its scripts are written inline, and each one
is listed by the sha256 of its exact text, so an injected script (which has a different text)
cannot run. A script that changes must be listed again: run this after any generator, and the
suite fails if it was not. JSON-LD blocks are data, not scripts, and are not listed.
"""
import base64
import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent / "almuhallab"
BLOCK = re.compile(r"<script((?:\s[^>]*)?)>(.*?)</script>", re.S)
POLICY = re.compile(r"(<meta http-equiv=\"Content-Security-Policy\" content=\"[^\"]*?)script-src [^;\"]*")


def hashes(text):
    out = []
    for attrs, body in BLOCK.findall(text):
        if "src=" in attrs or "application/ld+json" in attrs:
            continue
        digest = base64.b64encode(hashlib.sha256(body.encode("utf-8")).digest()).decode()
        out.append(f"'sha256-{digest}'")
    return out


def policy(text):
    found = hashes(text)
    return ("script-src " + (" ".join(found) if found else "'none'"))


def rewrite(text):
    hit = POLICY.search(text)
    if not hit:
        return text, False
    want = policy(text)
    if hit.group(0)[len(hit.group(1)):] == want:
        return text, False
    return text[:hit.start()] + hit.group(1) + want + text[hit.end():], True


def main():
    check = "--check" in sys.argv
    stale = []
    for f in sorted(ROOT.rglob("*.html")):
        text = f.read_text(encoding="utf-8")
        new, changed = rewrite(text)
        if not changed:
            continue
        stale.append(str(f.relative_to(ROOT)))
        if not check:
            f.write_text(new, encoding="utf-8")
    if check:
        print("policies out of date: " + ", ".join(stale) if stale else "the script policies are current")
        return 1 if stale else 0
    print(f"policies written for {len(stale)} page(s)" if stale else "policies current — nothing changed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
