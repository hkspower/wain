// Accounts: guest-first players, bearer tokens, optional email linking by
// one-time code, sign-in on a new device by email code, account deletion.
//
//   POST   /v1/auth/guest          {name?}          -> 201 {token, account}
//   POST   /v1/auth/rotate         (G)              -> {token}  (old token revoked)
//   POST   /v1/auth/logout         (G)              -> {ok}
//   POST   /v1/auth/email/start    (G) {email}      -> {ok, expiresIn}
//   POST   /v1/auth/email/verify   (G) {email,code} -> {account}
//   POST   /v1/auth/login/start    {email}          -> {ok} always (no enumeration)
//   POST   /v1/auth/login/verify   {email,code}     -> {token, account}
//   GET    /v1/me                  (G)              -> {account, kd}
//   PATCH  /v1/me                  (G) {name}       -> {account}
//   DELETE /v1/me                  (G) {confirm:"DELETE"} -> {ok}
//
// Tokens and codes are stored only as SHA-256 hashes. Nothing here logs a
// token, a code, an email address or SMTP settings.

import { randomInt } from "node:crypto";
import { auth, limit, httpError, v, newToken, hashToken, newPublicId, safeEqual } from "./http.mjs";
import { FREE_PARTS, FREE_EQUIPPED, STARTER_CAR, MAIN_CAR, slotOf } from "./catalogue.mjs";

export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MAX_ATTEMPTS = 5;
const MIN = 60_000;

// ------------------------------------------------------------- mailer

/**
 * Mailer from SMTP_* env (Hostinger mailbox). When SMTP is not configured a
 * dry-run transport is used: messages are kept in `outbox` (tests, local
 * dev) and nothing leaves the process. `enabled` is false for dry-run in
 * production (NODE_ENV=production) so email endpoints answer 503.
 */
export async function createMailer(env = process.env) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = env;
  if (SMTP_HOST && SMTP_USER && SMTP_PASS && SMTP_FROM) {
    const { default: nodemailer } = await import("nodemailer");
    const port = Number(SMTP_PORT || 465);
    const transport = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      logger: false,
      debug: false,
    });
    return {
      enabled: true,
      dryRun: false,
      async sendCode(to, code, purpose) {
        await transport.sendMail({ from: SMTP_FROM, to, ...codeMessage(code, purpose) });
      },
    };
  }
  return dryRunMailer({ enabled: env.NODE_ENV !== "production" });
}

export function dryRunMailer({ enabled = true } = {}) {
  const outbox = [];
  return {
    enabled,
    dryRun: true,
    outbox,
    async sendCode(to, code, purpose) {
      outbox.push({ to, code, purpose, ...codeMessage(code, purpose) });
    },
  };
}

function codeMessage(code, purpose) {
  const what = purpose === "login" ? "sign in to your Gulf Road Nights account" : "link this email to your Gulf Road Nights account";
  return {
    subject: `Your Gulf Road Nights code: ${code}`,
    text: `Use ${code} to ${what}. It expires in 10 minutes and works once.\nIf you did not ask for this, ignore this email.`,
  };
}

// ------------------------------------------------------------ helpers

export function accountView(a) {
  return { id: a.public_id, name: a.display_name, ...(a.email ? { email: a.email } : {}), linked: !!a.email };
}

function cleanName(o, { optional } = {}) {
  const raw = v.str(o, "name", { min: 1, max: 64, optional });
  if (raw === undefined) return undefined;
  const n = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, "").trim();
  if (n.length < 1 || n.length > 24) throw httpError(400, "invalid", "name is invalid", { field: "name" });
  return n;
}

function cleanEmail(o) {
  const e = v.str(o, "email", { min: 6, max: 254 }).trim().toLowerCase();
  if (!v.email.test(e)) throw httpError(400, "invalid", "email is invalid", { field: "email" });
  return e;
}

function cleanCode(o) {
  return v.str(o, "code", { min: 6, max: 6, re: /^\d{6}$/ });
}

const codeHash = (email, code) => hashToken(`code:${email}:${code}`);
const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Creates the account and its bootstrap rows inside `q` (a tx). */
export async function createAccountRows(q, catalogue, name = "Driver") {
  const { rows } = await q.query(
    "INSERT INTO accounts(public_id, display_name) VALUES ($1, $2) RETURNING *",
    [newPublicId(), name]
  );
  const a = rows[0];
  await q.query("INSERT INTO wallets(account_id, kd) VALUES ($1, $2)", [a.id, catalogue.startingKd]);
  await q.query("INSERT INTO garage(account_id, current_car) VALUES ($1, $2)", [a.id, MAIN_CAR]);
  // The main car (delivered built) and the free starter, as freshGarage() in mods.ts.
  for (const carId of [MAIN_CAR, STARTER_CAR]) {
    await q.query("INSERT INTO garage_cars(account_id, car_id) VALUES ($1, $2)", [a.id, carId]);
    const car = catalogue.cars.get(carId);
    const free = FREE_PARTS.filter((p) => catalogue.parts.has(p));
    const factory = (car?.factoryBuild || []).filter((p) => !free.includes(p));
    for (const p of free)
      await q.query("INSERT INTO car_parts(account_id, car_id, part_id, paid_kd, factory) VALUES ($1,$2,$3,0,false)", [a.id, carId, p]);
    for (const p of factory)
      await q.query("INSERT INTO car_parts(account_id, car_id, part_id, paid_kd, factory) VALUES ($1,$2,$3,0,true)", [a.id, carId, p]);
    // freshBuild: free defaults equipped, factory exclusives override their slot.
    const equipped = {};
    for (const [slot, p] of Object.entries(FREE_EQUIPPED)) if (free.includes(p) && slotOf(catalogue, p) === slot) equipped[slot] = p;
    for (const p of factory) {
      const slot = slotOf(catalogue, p);
      if (slot) equipped[slot] = p;
    }
    for (const [slot, p] of Object.entries(equipped))
      await q.query("INSERT INTO car_equipped(account_id, car_id, slot, part_id) VALUES ($1,$2,$3,$4)", [a.id, carId, slot, p]);
  }
  await q.query("INSERT INTO careers(account_id) VALUES ($1)", [a.id]);
  await q.query("INSERT INTO settings(account_id) VALUES ($1)", [a.id]);
  return a;
}

async function issueToken(q, accountId, label = "device") {
  const token = newToken();
  await q.query("INSERT INTO auth_tokens(token_hash, account_id, label) VALUES ($1, $2, $3)", [hashToken(token), accountId, label]);
  return token;
}

/** Store a fresh code (older open codes for the same email/purpose are retired) and send it. */
async function startCode(ctx, { email, purpose, accountId, defer = false }) {
  const code = newCode();
  const now = ctx.now();
  await ctx.db.tx(async (q) => {
    await q.query(
      "UPDATE email_codes SET used_at = $3 WHERE email = $1 AND purpose = $2 AND used_at IS NULL",
      [email, purpose, now]
    );
    await q.query(
      "INSERT INTO email_codes(account_id, email, purpose, code_hash, expires_at, created_at) VALUES ($1,$2,$3,$4,$5,$6)",
      [accountId, email, purpose, codeHash(email, code), new Date(now.getTime() + CODE_TTL_MS), now]
    );
  });
  if (defer) {
    // Queued: the response must not wait on SMTP, so its timing says
    // nothing about whether the address belongs to an account.
    Promise.resolve()
      .then(() => ctx.mailer.sendCode(email, code, purpose))
      .catch((err) => ctx.log?.warn?.(`[accounts] email send failed: ${err?.code || "error"}`));
    return;
  }
  try {
    await ctx.mailer.sendCode(email, code, purpose);
  } catch (err) {
    ctx.log?.warn?.(`[accounts] email send failed: ${err?.code || "error"}`);
    throw httpError(503, "email_disabled", "could not send email right now");
  }
}

/**
 * Check a code inside a tx. Returns the code row on success, otherwise
 * throws 400 invalid_code. Wrong guesses count; 5 burn the code.
 */
async function consumeCode(q, now, { email, code, purpose, accountId }) {
  const { rows } = await q.query(
    `SELECT * FROM email_codes
      WHERE email = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > $3
        AND ($4::bigint IS NULL OR account_id = $4)
      ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`,
    [email, purpose, now, accountId ?? null]
  );
  const row = rows[0];
  const bad = () => httpError(400, "invalid_code", "code is wrong or expired");
  if (!row || row.attempts >= CODE_MAX_ATTEMPTS) return { error: bad() };
  const stored = Buffer.from(row.code_hash);
  if (!safeEqual(stored, codeHash(email, code))) {
    await q.query(
      "UPDATE email_codes SET attempts = attempts + 1, used_at = CASE WHEN attempts + 1 >= $2 THEN $3 ELSE used_at END WHERE id = $1",
      [row.id, CODE_MAX_ATTEMPTS, now]
    );
    return { error: bad() };
  }
  await q.query("UPDATE email_codes SET used_at = $2 WHERE id = $1", [row.id, now]);
  return { row };
}

/** Run consumeCode in a tx; a wrong guess must still commit its attempt count. */
async function checkCode(ctx, args, then) {
  const out = await ctx.db.tx(async (q) => {
    const r = await consumeCode(q, ctx.now(), args);
    if (r.error) return r;
    return { value: await then(q, r.row) };
  });
  if (out.error) throw out.error;
  return out.value;
}

async function kdOf(db, id) {
  return (await db.query("SELECT kd FROM wallets WHERE account_id = $1", [id])).rows[0]?.kd ?? 0;
}

const isUniqueViolation = (e) => e?.code === "23505";

// ----------------------------------------------------------- register

export function register(router, ctx) {
  const db = ctx.db;
  ctx = { ...ctx, now: ctx.now || (() => new Date()) };
  let mailerP = ctx.mailer ? Promise.resolve(ctx.mailer) : null;
  const mailer = async () => (mailerP ||= createMailer());
  const needMail = async () => {
    const m = await mailer();
    if (!m?.enabled) throw httpError(503, "email_disabled", "email is not available");
    return m;
  };
  const authed = auth(db);
  const emailKey = (req) => {
    const e = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    return hashToken(e).toString("hex").slice(0, 32); // keyed by hash: no addresses in memory keys
  };

  router.post("/v1/auth/guest", limit("guest", 10, 60 * MIN, (r) => `ip${r.ip}`), async (req) => {
    const name = cleanName(req.body, { optional: true }) ?? "Driver";
    const out = await db.tx(async (q) => {
      const a = await createAccountRows(q, ctx.catalogue, name);
      const token = await issueToken(q, a.id, "guest");
      return { token, account: accountView(a) };
    });
    return { status: 201, body: out };
  });

  router.post("/v1/auth/rotate", authed, limit("rotate", 30, 60 * MIN), async (req) => {
    const token = await db.tx(async (q) => {
      const r = await q.query(
        "UPDATE auth_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL RETURNING label",
        [req.tokenHash]
      );
      if (!r.rows[0]) throw httpError(401, "unauthorized", "invalid token");
      return issueToken(q, req.account.id, r.rows[0].label);
    });
    return { token };
  });

  router.post("/v1/auth/logout", authed, async (req) => {
    await db.query("UPDATE auth_tokens SET revoked_at = now() WHERE token_hash = $1", [req.tokenHash]);
    return { ok: true };
  });

  router.post(
    "/v1/auth/email/start",
    limit("code-ip", 10, 60 * MIN, (r) => `ip${r.ip}`),
    authed,
    limit("code-email", 3, 15 * MIN, emailKey),
    async (req) => {
      const email = cleanEmail(req.body);
      const m = await needMail();
      // No "already linked" answer here: that would let any free guest probe
      // which addresses have accounts. The conflict is reported only at
      // /verify, after the caller has proved they read that inbox.
      await startCode({ ...ctx, mailer: m }, { email, purpose: "link", accountId: req.account.id });
      return { ok: true, expiresIn: CODE_TTL_MS / 1000 };
    }
  );

  router.post("/v1/auth/email/verify", limit("verify", 10, 15 * MIN, (r) => `ip${r.ip}`), authed, async (req) => {
    const email = cleanEmail(req.body);
    const code = cleanCode(req.body);
    const acct = await checkCode(ctx, { email, code, purpose: "link", accountId: req.account.id }, async (q) => {
      // Checked first: a unique violation would abort the transaction.
      const taken = await q.query("SELECT 1 FROM accounts WHERE email = $1 AND id <> $2", [email, req.account.id]);
      if (taken.rows[0]) return null;
      try {
        const r = await q.query(
          "UPDATE accounts SET email = $2, email_verified_at = now() WHERE id = $1 RETURNING *",
          [req.account.id, email]
        );
        return r.rows[0];
      } catch (e) {
        if (isUniqueViolation(e)) return null;
        throw e;
      }
    });
    if (!acct) throw httpError(409, "conflict", "that email is linked to another account");
    return { account: accountView(acct) };
  });

  router.post(
    "/v1/auth/login/start",
    limit("code-ip", 10, 60 * MIN, (r) => `ip${r.ip}`),
    limit("code-email", 3, 15 * MIN, emailKey),
    async (req) => {
      const email = cleanEmail(req.body);
      const m = await needMail();
      const { rows } = await db.query("SELECT id, banned_at FROM accounts WHERE email = $1", [email]);
      if (rows[0] && !rows[0].banned_at) {
        await startCode({ ...ctx, mailer: m }, { email, purpose: "login", accountId: rows[0].id, defer: true });
      } else {
        // Equal work in the miss branch (hash + one tx round trip), and the
        // send is queued in the hit branch, so timing does not enumerate.
        codeHash(email, newCode());
        await db.tx(async (q) => { await q.query("SELECT 1 FROM email_codes WHERE email = $1 LIMIT 1", [email]); });
      }
      return { ok: true };
    }
  );

  router.post("/v1/auth/login/verify", limit("verify", 10, 15 * MIN, (r) => `ip${r.ip}`), async (req) => {
    const email = cleanEmail(req.body);
    const code = cleanCode(req.body);
    return checkCode(ctx, { email, code, purpose: "login" }, async (q, row) => {
      const r = await q.query("SELECT * FROM accounts WHERE id = $1 AND email = $2", [row.account_id, email]);
      const a = r.rows[0];
      if (!a) throw httpError(400, "invalid_code", "code is wrong or expired");
      if (a.banned_at) throw httpError(403, "banned", "account suspended");
      const token = await issueToken(q, a.id, "email-login");
      return { token, account: accountView(a) };
    });
  });

  router.get("/v1/me", authed, async (req) => {
    await db.query("UPDATE accounts SET last_seen_at = now() WHERE id = $1", [req.account.id]);
    return { account: accountView(req.account), kd: await kdOf(db, req.account.id) };
  });

  router.patch("/v1/me", authed, limit("rename", 20, 60 * MIN), async (req) => {
    const name = cleanName(req.body);
    const { rows } = await db.query("UPDATE accounts SET display_name = $2 WHERE id = $1 RETURNING *", [req.account.id, name]);
    return { account: accountView(rows[0]) };
  });

  router.delete("/v1/me", authed, limit("delete", 5, 60 * MIN), async (req) => {
    if (req.body?.confirm !== "DELETE") throw httpError(400, "invalid", 'send {"confirm":"DELETE"}', { field: "confirm" });
    await db.tx(async (q) => {
      const key = `a:${req.account.id}`;
      await q.query("DELETE FROM referral_rewards WHERE owner_key = $1", [key]);
      await q.query("DELETE FROM referral_redemptions WHERE invitee_key = $1", [key]);
      await q.query("DELETE FROM email_codes WHERE account_id = $1", [req.account.id]);
      await q.query("DELETE FROM accounts WHERE id = $1", [req.account.id]);
    });
    return { ok: true };
  });
}
