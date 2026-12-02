// Database access for the backend: one small interface over either a
// real Postgres pool (pg) or an in-process PGlite (tests, local dev).
//
//   const db = await openDb();                 // DATABASE_URL -> pg Pool
//   const db = await openDb({ pglite: true }); // in-memory PGlite
//   await migrate(db);
//   const { rows } = await db.query("SELECT ... WHERE id = $1", [id]);
//   await db.tx(async (q) => { await q.query(...); ... });
//
// Always use $n placeholders; never interpolate values into SQL.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = join(HERE, "migrations");

/**
 * @param {{ url?: string, pglite?: boolean|string, max?: number }} [opts]
 *   pglite: true for in-memory, or a directory path for a persistent one.
 */
export async function openDb(opts = {}) {
  const usePglite = opts.pglite ?? (process.env.BACKEND_PGLITE || false);
  if (usePglite) return openPglite(usePglite === true || usePglite === "1" ? undefined : usePglite);
  const url = opts.url ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (or pass { pglite: true })");
  const { default: pg } = await import("pg");
  // bigint columns come back as JS numbers; KD and ids stay well below 2^53.
  pg.types.setTypeParser(20, (v) => Number(v));
  const pool = new pg.Pool({
    connectionString: url,
    max: opts.max ?? Number(process.env.DATABASE_POOL_MAX || 10),
    ssl: process.env.DATABASE_SSL === "1" ? { rejectUnauthorized: true } : undefined,
  });
  pool.on("error", (err) => console.warn(`[db] idle client error: ${err.code || err.message}`));
  return {
    kind: "pg",
    query: (text, params) => pool.query(text, params),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn({ query: (t, p) => client.query(t, p) });
        await client.query("COMMIT");
        return out;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    exec: (sql) => pool.query(sql),
    close: () => pool.end(),
  };
}

async function openPglite(dataDir) {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;
  const norm = (r) => ({
    rows: r.rows.map((row) => fixBigints(row)),
    rowCount: r.affectedRows ?? r.rows.length,
  });
  // PGlite is single-connection; serialise transactions so two requests
  // cannot interleave inside one BEGIN.
  let chain = Promise.resolve();
  return {
    kind: "pglite",
    query: async (text, params) => norm(await pg.query(text, params)),
    tx(fn) {
      const run = chain.then(() =>
        pg.transaction(async (t) => fn({ query: async (q, p) => norm(await t.query(q, p)) }))
      );
      chain = run.catch(() => {});
      return run;
    },
    exec: (sql) => pg.exec(sql),
    close: () => pg.close(),
  };
}

function fixBigints(row) {
  for (const k in row) if (typeof row[k] === "bigint") row[k] = Number(row[k]);
  return row;
}

/** Apply every migrations/NNN_*.sql not yet recorded, in order, each in its own transaction. */
export async function migrate(db, dir = MIGRATIONS_DIR) {
  await db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`
  );
  const done = new Set((await db.query("SELECT version FROM schema_migrations")).rows.map((r) => r.version));
  const files = readdirSync(dir).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
  const applied = [];
  for (const f of files) {
    const version = f.replace(/\.sql$/, "");
    if (done.has(version)) continue;
    const sql = readFileSync(join(dir, f), "utf8");
    if (db.kind === "pglite") {
      // PGlite's exec runs multi-statement text; wrap it ourselves.
      await db.exec(`BEGIN;\n${sql}\n;INSERT INTO schema_migrations(version) VALUES ('${version.replace(/'/g, "")}');\nCOMMIT;`).catch(
        async (err) => {
          await db.exec("ROLLBACK").catch(() => {});
          throw err;
        }
      );
    } else {
      await db.tx(async (q) => {
        await q.query(sql);
        await q.query("INSERT INTO schema_migrations(version) VALUES ($1)", [version]);
      });
    }
    applied.push(version);
  }
  return applied;
}
