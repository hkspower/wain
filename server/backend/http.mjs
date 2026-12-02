// HTTP plumbing shared by every backend module: a tiny router, JSON
// bodies with a size cap, CORS from an allow-list, bearer-token auth,
// fixed-window rate limits and one error shape.
//
//   const r = createRouter();
//   r.get("/v1/me", auth(db), async (req) => ({ id: req.account.public_id }));
//   r.post("/v1/garage/buy-car", auth(db), limit("buy", 30, 60_000), async (req) => {...});
//   http.createServer(handler({ router: r, origins }));
//
// A handler returns a plain object (sent as 200 JSON), or { status, body },
// or throws httpError(...). Unknown errors become a bare 500 with no detail.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
/** throw httpError(400, "bad_request", "car must be a string") */
export const httpError = (status, code, message, extra) => new HttpError(status, code, message, extra);

// ------------------------------------------------------------- tokens

/** A new bearer secret: 32 random bytes, base64url (43 chars). */
export const newToken = () => randomBytes(32).toString("base64url");
/** What is stored: SHA-256 of the token. Tokens are high-entropy so no salt/KDF is needed. */
export const hashToken = (t) => createHash("sha256").update(String(t)).digest();
export const newPublicId = () => randomBytes(9).toString("base64url");
export function safeEqual(a, b) {
  return a.length === b.length && timingSafeEqual(a, b);
}

// ------------------------------------------------------------- router

export function createRouter() {
  const routes = [];
  const add = (method) => (path, ...fns) => {
    const keys = [];
    const re = new RegExp(
      "^" + path.replace(/:([a-zA-Z_]+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "/?$"
    );
    routes.push({ method, re, keys, fns });
  };
  return {
    get: add("GET"),
    post: add("POST"),
    put: add("PUT"),
    patch: add("PATCH"),
    delete: add("DELETE"),
    match(method, pathname) {
      let pathHit = false;
      for (const r of routes) {
        const m = r.re.exec(pathname);
        if (!m) continue;
        pathHit = true;
        if (r.method !== method) continue;
        const params = {};
        r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
        return { route: r, params };
      }
      return pathHit ? { methodNotAllowed: true } : null;
    },
  };
}

// --------------------------------------------------------------- body

export async function readJson(req, maxBytes = 64 * 1024) {
  if (req.method === "GET" || req.method === "HEAD") return {};
  const type = req.headers["content-type"] || "";
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > maxBytes) throw httpError(413, "too_large", "request body too large");
    chunks.push(c);
  }
  if (size === 0) return {};
  if (!type.startsWith("application/json")) throw httpError(415, "unsupported_media_type", "send application/json");
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (v === null || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v;
  } catch {
    throw httpError(400, "bad_json", "body is not a JSON object");
  }
}

// --------------------------------------------------------- validation

/** Small validators that throw 400s with the field name. */
export const v = {
  str(o, k, { min = 1, max = 200, re, optional } = {}) {
    const x = o?.[k];
    if (x === undefined && optional) return undefined;
    if (typeof x !== "string" || x.length < min || x.length > max || (re && !re.test(x)))
      throw httpError(400, "invalid", `${k} is invalid`, { field: k });
    return x;
  },
  int(o, k, { min = 0, max = Number.MAX_SAFE_INTEGER, optional } = {}) {
    const x = o?.[k];
    if (x === undefined && optional) return undefined;
    if (!Number.isInteger(x) || x < min || x > max) throw httpError(400, "invalid", `${k} is invalid`, { field: k });
    return x;
  },
  num(o, k, { min = -Infinity, max = Infinity, optional } = {}) {
    const x = o?.[k];
    if (x === undefined && optional) return undefined;
    if (typeof x !== "number" || !Number.isFinite(x) || x < min || x > max)
      throw httpError(400, "invalid", `${k} is invalid`, { field: k });
    return x;
  },
  bool(o, k, { optional } = {}) {
    const x = o?.[k];
    if (x === undefined && optional) return undefined;
    if (typeof x !== "boolean") throw httpError(400, "invalid", `${k} is invalid`, { field: k });
    return x;
  },
  id: /^[a-z0-9][a-z0-9-]{0,63}$/, // car and part ids
  email: /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/,
};

// --------------------------------------------------------- rate limit

/**
 * Fixed-window, in-memory limiter keyed by name + (account or IP).
 * Fine for one process; a multi-instance deploy swaps the store.
 */
const buckets = new Map();
export function hit(key, max, windowMs, now = Date.now()) {
  let b = buckets.get(key);
  if (!b || now >= b.reset) {
    b = { n: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.n++;
  if (b.n > max) return Math.ceil((b.reset - now) / 1000);
  return 0;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now >= b.reset) buckets.delete(k);
}, 60_000).unref();
export const resetRateLimits = () => buckets.clear();

/** Middleware: `limit("email-code", 5, 15 * 60_000)`; keyed by account if authed, else IP. */
export function limit(name, max, windowMs, keyFn) {
  return async (req) => {
    const who = keyFn ? keyFn(req) : req.account ? `a${req.account.id}` : `ip${req.ip}`;
    const retry = hit(`${name}:${who}`, max, windowMs);
    if (retry) throw httpError(429, "rate_limited", "too many requests", { retryAfter: retry });
  };
}

export function clientIp(req) {
  return forwardedClientIp(req, process.env.BACKEND_TRUST_PROXY);
}

/**
 * The client address as seen by the Nth trusted proxy. `hops` (the
 * TRUST_PROXY setting) is how many proxies we run in front of us; each
 * appends the address it saw, so the entry `hops` from the RIGHT is the
 * one our outermost proxy wrote. Everything left of it is client-supplied
 * and ignored. Unset/0/invalid = no proxy, use the socket.
 */
export function forwardedClientIp(req, hops) {
  const sock = String(req.socket?.remoteAddress || "unknown").slice(0, 64);
  const n = Number.parseInt(String(hops ?? ""), 10);
  if (!Number.isInteger(n) || n < 1 || n > 10) return sock;
  const parts = String(req.headers["x-forwarded-for"] || "").split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < n) return sock;
  const ip = parts[parts.length - n];
  return /^[0-9A-Fa-f:.]{2,45}$/.test(ip) ? ip : sock;
}

// --------------------------------------------------------------- auth

/** Middleware: requires `Authorization: Bearer <token>`; sets req.account. */
export function auth(db, { optional = false } = {}) {
  return async (req) => {
    const h = String(req.headers.authorization || "");
    const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(h);
    if (!m) {
      if (optional) return;
      throw httpError(401, "unauthorized", "missing bearer token");
    }
    const { rows } = await db.query(
      `UPDATE auth_tokens t SET last_used_at = now()
         FROM accounts a
        WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND a.id = t.account_id
        RETURNING a.id, a.public_id, a.display_name, a.email, a.email_verified_at, a.banned_at, a.imported_save_at`,
      [hashToken(m[1])]
    );
    const acct = rows[0];
    if (!acct) throw httpError(401, "unauthorized", "invalid token");
    if (acct.banned_at) throw httpError(403, "banned", "account suspended");
    req.account = acct;
    req.tokenHash = hashToken(m[1]);
  };
}

// --------------------------------------------------------------- CORS

/** BACKEND_CORS_ORIGINS="https://game.example,http://localhost:3000" */
export function parseOrigins(s = process.env.BACKEND_CORS_ORIGINS || "") {
  return new Set(s.split(",").map((x) => x.trim()).filter(Boolean));
}

function cors(req, res, origins) {
  const o = req.headers.origin;
  if (o && origins.has(o)) {
    res.setHeader("Access-Control-Allow-Origin", o);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Max-Age", "600");
  }
}

// ------------------------------------------------------------ handler

export function send(res, status, body) {
  const s = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(s);
}

/**
 * The request handler. Returns true if it handled the request, so the hub
 * can mount it in front of its own routes: `if (await api(req, res)) return;`.
 */
export function handler({ router, origins = parseOrigins(), prefix = "/v1/", log = console } = {}) {
  return async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (!url.pathname.startsWith(prefix)) return false;
    cors(req, res, origins);
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return true;
    }
    const m = router.match(req.method, url.pathname);
    try {
      if (!m) throw httpError(404, "not_found", "no such endpoint");
      if (m.methodNotAllowed) throw httpError(405, "method_not_allowed", "method not allowed");
      req.params = m.params;
      req.query = Object.fromEntries(url.searchParams);
      req.ip = clientIp(req);
      req.body = await readJson(req);
      let out;
      for (const fn of m.route.fns) {
        out = await fn(req, res);
        if (res.writableEnded) return true;
      }
      if (out && typeof out === "object" && "status" in out && "body" in out) send(res, out.status, out.body);
      else send(res, 200, out ?? { ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        if (err.status === 429 && err.extra?.retryAfter) res.setHeader("Retry-After", String(err.extra.retryAfter));
        send(res, err.status, { error: err.code, message: err.message, ...(err.extra || {}) });
      } else {
        // Never echo internals: log the code/message only, never bodies or headers.
        log.warn?.(`[backend] ${req.method} ${url.pathname} failed: ${err?.code || ""} ${err?.message || err}`);
        send(res, 500, { error: "internal", message: "internal error" });
      }
    }
    return true;
  };
}
