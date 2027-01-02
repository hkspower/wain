# One errand, once: put-live.mjs runs this on the server and sends it the files
# it was made for, in their order. It answers only under its secret path, takes
# only the bytes whose sha256 it was given (WANT, «sha:parts» for each file), and
# leaves each one in the deployer's inbox as wain.zip.
import hashlib, http.server, os
WANT, INBOX, KEY = [w.split(":") for w in os.environ["WANT"].split()], os.environ.get("INBOX", "/inbox"), "/" + os.environ["KEY"] + "/"
MAX, got, done = 1 << 20, {}, 0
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
        if not self.path.startswith(KEY): return self.say(404, "")
        self.say(200, "all delivered" if done == len(WANT) else "ready %s %d/%s" % (WANT[done][0], len(got), WANT[done][1]))
    def do_PUT(self):
        global done
        what = self.path[len(KEY):] if self.path.startswith(KEY) else ""
        data = self.body()
        if data is None: self.close_connection = True; return self.say(413, "too big")
        if not what or done == len(WANT): return self.say(404, "")
        sha, parts, to = WANT[done][0], int(WANT[done][1]), os.path.join(INBOX, "wain.zip")
        if what.isdigit() and int(what) < parts:
            got[int(what)] = data; return self.say(200, "part %s" % what)
        if what == "deliver" and len(got) == parts:
            whole = b"".join(got[i] for i in range(parts))
            if hashlib.sha256(whole).hexdigest() != sha: got.clear(); return self.say(400, "not the file")
            if os.path.exists(to): return self.say(409, "the one before it is still there")
            tmp = os.path.join(INBOX, ".wain.part")
            with open(tmp, "wb") as f: f.write(whole)
            os.chmod(tmp, 0o644); os.rename(tmp, to); done += 1; got.clear()
            return self.say(200, "delivered")
        self.say(404, "")
    def log_message(self, f, *a): print(self.command, self.path.replace(KEY, "/key/"), a[1] if len(a) > 1 else "", flush=True)
http.server.ThreadingHTTPServer(("", int(os.environ.get("PORT", 8080))), H).serve_forever()
