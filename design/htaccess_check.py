#!/usr/bin/env python3
"""Ask a real Apache how it reads almuhallab/.htaccess, address by address.

    python3 design/htaccess_check.py

Reading the file is not enough: each rule below was right on its own, and together they
sent /nokhatha/ to a page without its font, refused a service page asked for without its
last slash (403), and gave the address without www a name ending in .html. All three were
live, and only a server shows them (owner's request, «check htacess», 2026-12-23).

The server behind the site speaks plain HTTP to a proxy that adds X-Forwarded-Proto, so
the requests here do the same. Exit 0: every address answers as written. 1: one does not.
2: there is no Apache on this machine, so nothing was checked.
"""
import http.client
import os
import pathlib
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from urllib.parse import quote

SITE = pathlib.Path(__file__).resolve().parent.parent / "almuhallab"
WWW, BARE = "www.almuhallab-code.com", "almuhallab-code.com"
TO = f"https://{WWW}"
PAGE = "/" + quote("تصميم-شعار")

# host, address, status, where it is sent (or what its cache header holds)
ASK = [
    (WWW, "/", 200, "no-cache"),
    (WWW, "/nokhatha", 200, "no-cache"), (WWW, "/nokhatha/", 301, f"{TO}/nokhatha"),
    (WWW, "/nizam?x=1", 200, "no-cache"), (WWW, "/nizam/?x=1", 301, f"{TO}/nizam?x=1"),
    (WWW, "/safi", 200, "no-cache"), (WWW, "/safi/", 301, f"{TO}/safi"),
    (WWW, "/admin", 401, ""), (WWW, "/admin.html", 401, ""),
    (WWW, PAGE + "/", 200, "no-cache"), (WWW, PAGE, 301, f"{TO}{PAGE.lower()}/"),
    (WWW, "/en/", 200, "no-cache"), (WWW, "/en", 301, f"{TO}/en/"),
    (WWW, "/fonts/", 404, "no-cache"), (WWW, "/fonts", 404, "no-cache"), (WWW, "/docs/", 404, "no-cache"),
    (WWW, "/docs/API.md", 403, ""), (WWW, "/.htaccess", 403, ""),
    (WWW, "/nope", 404, "no-cache"), (WWW, "/a/b/c", 404, "no-cache"),
    (WWW, "/sw.js", 200, "no-store"), (WWW, "/fonts/alexandria-arabic.woff2", 200, "immutable"),
    (WWW, "/almuhallab-code.svg", 200, "max-age=86400"), (WWW, "/favicon.ico", 200, "max-age=86400"),
    (BARE, "/", 301, f"{TO}/"), (BARE, "/nokhatha", 301, f"{TO}/nokhatha"), (BARE, PAGE + "/", 301, f"{TO}{PAGE.lower()}/"),
    ("http", "/nizam", 301, f"{TO}/nizam"),
]
TYPES = {"/sw.js": "text/javascript", "/manifest.webmanifest": "application/manifest+json", "/almuhallab-code.svg": "image/svg+xml",
         "/fonts/alexandria-arabic.woff2": "font/woff2", "/work/wain.webp": "image/webp"}
MODULES = ("mpm_event", "authz_core", "authz_user", "authn_core", "authn_file", "auth_basic", "mime", "dir", "autoindex", "headers",
           "rewrite", "filter", "deflate", "alias")


def main():
    apache = shutil.which("apache2") or shutil.which("httpd")
    home = pathlib.Path("/usr/lib/apache2/modules")
    if not apache or not home.is_dir():
        print("no Apache on this machine: nothing was checked")
        return 2
    work = pathlib.Path(tempfile.mkdtemp(prefix="htaccess-", dir="/var/tmp"))
    try:
        shutil.copytree(SITE, work / "site")
        subprocess.run(["chmod", "-R", "a+rX", str(work)], check=True)
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        # Indexes is on here on purpose: the rules must hold on a server that would list a folder
        (work / "conf").write_text("\n".join(
            [f"ServerRoot {work}", f"PidFile {work}/pid", f"Listen 127.0.0.1:{port}", "ServerName localhost", f"ErrorLog {work}/log"]
            + (["User www-data", "Group www-data"] if os.geteuid() == 0 else [])
            + [f"LoadModule {m}_module {home}/mod_{m}.so" for m in MODULES]
            # what Debian's Apache keeps for itself, the live one included: our own /icons/ was
            # never reached there, and the installed app had no icon (2026-12-30)
            + ["Alias /icons/ /usr/share/apache2/icons/", "TypesConfig /etc/mime.types", "DirectoryIndex index.html", f"DocumentRoot {work}/site", f"<Directory {work}/site>",
               "Options Indexes FollowSymLinks", "AllowOverride All", "Require all granted", "</Directory>"]) + "\n")
        server = subprocess.Popen([apache, "-f", str(work / "conf"), "-D", "FOREGROUND"], stderr=subprocess.PIPE)
        try:
            def ask(host, path):
                c = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
                c.request("GET", path, headers={"Host": WWW} if host == "http" else {"Host": host, "X-Forwarded-Proto": "https"})
                r = c.getresponse(); r.read()
                return r.status, r.getheader("Location") or "", r.getheader("Cache-Control") or "", (r.getheader("Content-Type") or "").split(";")[0]
            for _ in range(50):
                try:
                    ask(WWW, "/"); break
                except OSError:
                    time.sleep(.1)
            else:
                print("Apache did not start:", server.stderr.read(400) if server.poll() is not None else "no answer")
                return 2
            wrong = []
            for host, path, status, holds in ASK:
                got = ask(host, path)
                where = got[1] if status == 301 else got[2]
                if got[0] != status or (where != holds if status == 301 else holds not in where):
                    wrong.append(f"{host}{path}: {got[0]} {where or '-'}, wanted {status} {holds}")
            for path, kind in TYPES.items():
                if ask(WWW, path)[3] != kind:
                    wrong.append(f"{path}: {ask(WWW, path)[3]}, wanted {kind}")
            # and every file of ours that is not a document or a page comes from the address it is kept at
            files = [f for f in sorted(SITE.rglob("*")) if f.is_file() and f.suffix not in (".md", ".html", ".txt") and f.name not in (".htaccess", "CNAME")]
            for f in files:
                path = "/" + quote(str(f.relative_to(SITE)))
                if ask(WWW, path)[0] != 200:
                    wrong.append(f"{path}: {ask(WWW, path)[0]}, and the file is there")
        finally:
            server.terminate(); server.wait(10)
        print("\n".join(wrong) if wrong else f"{len(ASK)} addresses and {len(TYPES)} types answer as written, and {len(files)} files are where they are kept")
        return 1 if wrong else 0
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
