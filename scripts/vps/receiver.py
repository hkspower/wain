# One file, once: put-live.mjs runs this on the server and sends it wain.zip.
# It answers only under its secret path, takes only the bytes it was made for
# (WANT, their sha256), and leaves them in the deployer's inbox.
import hashlib, http.server, os
WANT, PARTS, INBOX, KEY = os.environ["WANT"], int(os.environ["PARTS"]), os.environ.get("INBOX", "/inbox"), "/" + os.environ["KEY"] + "/"
MAX, got, done = 1 << 20, {}, False
class H(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def say(self, code, text):
        body = text.encode()
        self.send_response(code); self.send_header("Content-Length", str(len(body))); self.send_header("Cache-Control", "no-store"); self.end_headers(); self.wfile.write(body)
    def body(self):
        if "chunked" in (self.headers.get("Transfer-Encoding") or ""):
            out = b""
            while True:
                n = int(self.rfile.readline().split(b";")[0], 16)
                if n == 0: self.rfile.readline(); return out
                if len(out) + n > MAX: return None
                out += self.rfile.read(n); self.rfile.readline()
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n <= MAX else None
    def do_GET(self):
        self.say(200, "ready %d/%d%s" % (len(got), PARTS, " delivered" if done else "")) if self.path.startswith(KEY) else self.say(404, "")
    def do_PUT(self):
        global done
        what = self.path[len(KEY):] if self.path.startswith(KEY) else ""
        data = self.body()
        if data is None: self.close_connection = True; return self.say(413, "too big")
        if what.isdigit() and int(what) < PARTS and not done:
            got[int(what)] = data; return self.say(200, "part %s" % what)
        if what == "deliver" and len(got) == PARTS and not done:
            whole = b"".join(got[i] for i in range(PARTS))
            if hashlib.sha256(whole).hexdigest() != WANT: got.clear(); return self.say(400, "not the file")
            tmp = os.path.join(INBOX, ".wain.part")
            with open(tmp, "wb") as f: f.write(whole)
            os.chmod(tmp, 0o644); os.rename(tmp, os.path.join(INBOX, "wain.zip")); done = True; got.clear()
            return self.say(200, "delivered")
        self.say(404, "")
    def log_message(self, f, *a): print(self.command, self.path.replace(KEY, "/key/"), a[1] if len(a) > 1 else "", flush=True)
http.server.ThreadingHTTPServer(("", int(os.environ.get("PORT", 8080))), H).serve_forever()
