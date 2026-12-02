// Wires every backend module into one request handler.
//
//   const be = createBackend({ db, catalogue, mailer });
//   if (await be.handle(req, res)) return;     // served, else fall through
//
//   const be = await startBackend();           // from env: DATABASE_URL etc.
//
// Routes are registered as /v1/...; `mount` (default "/api") is the prefix
// they are served under, so the hub answers /api/v1/garage etc. Only a path
// that one of the modules registered is taken: anything else (the hub's own
// /api/v1/status, /api/v1/lap, ...) falls through untouched.

import { createRouter, handler, parseOrigins } from "./http.mjs";
import { openDb, migrate } from "./db.mjs";
import { loadCatalogue } from "./catalogue.mjs";
import * as accounts from "./accounts.mjs";
import * as garage from "./garage.mjs";
import * as career from "./career.mjs";
import * as social from "./social.mjs";
import * as importSave from "./import-save.mjs";

export const MODULES = [accounts, garage, career, social, importSave];

export function createBackend({ db, catalogue, mailer, now, origins = parseOrigins(), mount = "/api", log = console }) {
  const router = createRouter();
  const ctx = { db, catalogue, mailer, now };
  for (const m of MODULES) m.register(router, ctx);
  const inner = handler({ router, origins, prefix: "/v1/", log });
  const base = mount.replace(/\/+$/, "");
  return {
    router,
    async handle(req, res) {
      const raw = req.url || "/";
      if (base && !(raw === base || raw.startsWith(base + "/"))) return false;
      const rest = raw.slice(base.length) || "/";
      const path = rest.split("?")[0];
      // Not a registered path (e.g. /api/v1/status): leave it to the caller.
      // match() is non-null for any registered path, whatever the method.
      if (!path.startsWith("/v1/") || router.match(req.method, path) === null) return false;
      req.url = rest;
      try {
        return await inner(req, res);
      } finally {
        req.url = raw;
      }
    },
  };
}

/**
 * Open Postgres from env, migrate, load the catalogue, build the mailer,
 * import the hub's JSON ledger once. Returns null when DATABASE_URL (and
 * BACKEND_PGLITE) are unset, so the hub runs exactly as before.
 */
export async function startBackend(env = process.env, log = console) {
  if (!env.DATABASE_URL && !env.BACKEND_PGLITE) return null;
  const catalogue = loadCatalogue();
  const db = await openDb();
  const applied = await migrate(db);
  if (applied.length) log.log?.(`[backend] migrations applied: ${applied.join(", ")}`);
  const mailer = await accounts.createMailer(env);
  if (!mailer?.enabled) log.warn?.("[backend] SMTP not configured: email linking is unavailable");
  const imported = await social.importLedger(db, env.HUB_LEDGER || "server/data/referrals.json", log);
  if (imported) log.log?.(`[backend] ledger imported: ${JSON.stringify(imported)}`);
  const be = createBackend({ db, catalogue, mailer, log });
  return { ...be, db, close: () => db.close() };
}
